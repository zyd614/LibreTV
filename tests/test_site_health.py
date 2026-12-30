import copy
import os
from tempfile import TemporaryDirectory
from datetime import datetime, timezone
from pathlib import Path
import runpy
import unittest
from unittest.mock import Mock, patch

health = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'scripts/check_site.py'))
inspect_index = health['inspect_index']
check_page = health['check_page']
now = datetime(2026, 1, 5, 6, tzinfo=timezone.utc)
fresh = '2026-01-05T09:00:00+08:00'
old = '2026-01-01T00:00:00Z'


def feed(n=4, updated=fresh):
    return {'updated': updated, 'items': [{'key': str(i)} for i in range(n)]}


class SiteHealthTests(unittest.TestCase):
    def test_one_stale_source_keeps_other_sources_available(self):
        data = {'a': feed(), 'b': feed(2, old)}
        result = inspect_index('shares', data, now)
        self.assertIn('去重后 4 组', result)
        self.assertIn('1 个来源超过', result)
        self.assertIn('5.0 小时前', result)

    def test_missing_or_stale_snapshot(self):
        for data in [{}, {'a': feed(0)}, {'a': feed(2, old)}]:
            with self.assertRaises(ValueError):
                inspect_index('shares', data, now)

    def test_stop_before_missing_or_truncated_publish(self):
        previous = {'a': feed(10), 'b': feed(5)}
        for data in [{'a': feed(18)}, {'a': feed(2), 'b': feed(3)}]:
            with self.assertRaisesRegex(ValueError, '停止发布'):
                inspect_index('shares', data, now, previous)
        self.assertIn('15 条', inspect_index('shares', previous, now, previous))

    def test_catalog_has_a_matching_source_update(self):
        catalog = {'_meta': {'updated': fresh, 'sources': {'s': fresh}},
                   's': [['1', '影片', '2026', '电影']]}
        self.assertIn('1 条', inspect_index('catalog', catalog, now, copy.deepcopy(catalog)))
        catalog['_meta']['sources']['s'] = old
        with self.assertRaisesRegex(ValueError, '本次更新'):
            inspect_index('catalog', catalog, now)

    def test_page_checks_gate_markers_and_versions(self):
        html = ' '.join(health['PAGES']['/']) + ' "js/app.js?v=abcd"'
        gate = ' window.__ENV__.PASSWORD = "'+'a'*64+'";'
        check_page('/', html + gate, html)
        for actual in [html, html + ' window.__ENV__.PASSWORD = "";',
                       html.replace('searchInput', 'missing') + gate,
                       html.replace('abcd', 'abce') + gate]:
            with self.assertRaises(ValueError):
                check_page('/', actual, html)

    def test_only_opted_in_domain_denial_uses_pages_with_warning(self):
        denied = health['DomainDenied']
        calls = []

        def probe(site):
            calls.append(site)
            if site == health['SITE']:
                raise denied('HTTP 403')
            return 'Pages 通过'

        messages = []
        with patch.dict(health['deployment'].__globals__, check_online=probe, report=messages.append), patch('builtins.print'):
            with self.assertRaises(denied):
                health['deployment'](0)
            self.assertEqual(health['deployment'](0, True), 'Pages 通过')
        self.assertEqual(calls, [health['SITE'], health['SITE'], health['PAGES_SITE']])
        self.assertIn('HTTP 403', messages[0])

    def test_wrong_version_never_uses_pages(self):
        def probe(site):
            self.assertEqual(site, health['SITE'])
            raise ValueError('错版')
        with patch.dict(health['deployment'].__globals__, check_online=probe):
            with self.assertRaisesRegex(ValueError, '错版'):
                health['deployment'](0, True)

    def test_source_id_is_readable_and_cannot_inject_summary_lines(self):
        self.assertEqual(health['source_id']('lovedan'), '艾旦影视（lovedan）')
        self.assertEqual(health['source_id']('unknown\n#feed'), 'unknown__feed')

    def test_single_skipped_update_visible_before_48_hours(self):
        last = '2026-01-04T03:00:00Z'
        data = {'_meta': {'updated': fresh, 'sources': {'a': fresh, 'b': last}},
                'a': [['1', '甲', '2026', '电影']], 'b': [['2', '乙', '2026', '电影']]}
        result = inspect_index('catalog', data, now, data)
        self.assertIn('b · 沿用旧数据 · 上次更新 2026-01-04T03:00:00+00:00', result)
        self.assertNotIn('超过 48 小时', result)
        data['_meta']['sources'] = {'gone': fresh, 'b': last}
        with self.assertRaisesRegex(ValueError, '本次更新'):
            inspect_index('catalog', data, now)

    def test_missing_time_and_exact_drop_threshold(self):
        data = {'a': feed(6), 'b': feed(1)}
        del data['b']['updated']
        result = inspect_index('shares', data, now, {'a': feed(9), 'b': feed(1)})
        self.assertIn('b · 沿用旧数据 · 上次更新 无时间戳', result)
        with self.assertRaisesRegex(ValueError, '从 11 降至 7'):
            inspect_index('shares', data, now, {'a': feed(10), 'b': feed(1)})
        with self.assertRaisesRegex(ValueError, '缺少原有来源 c'):
            inspect_index('shares', data, now, {'c': feed(1)})

    def test_success_history_is_scoped_and_never_marks_denied_domain_green(self):
        deploy = health['deployment']
        with TemporaryDirectory() as folder, patch.dict(os.environ, HEALTH_HISTORY=folder):
            log = []
            with patch.dict(deploy.__globals__, check_online=lambda site: site, report=log.append):
                self.assertEqual(deploy(0, True), health['PAGES_SITE'])
            self.assertIn(health['SITE'], log[0])
            self.assertTrue((Path(folder) / 'pages.txt').is_file())
            last = Path(folder) / 'domain.txt'
            last.write_text(old, encoding='utf8')
            denied = health['DomainDenied']('HTTP 403')
            check = Mock(side_effect=[denied, ValueError('缺少配置')])
            with patch.dict(deploy.__globals__, check_online=check, report=log.append), patch('builtins.print'):
                with self.assertRaisesRegex(ValueError, 'Pages 生产部署.*缺少配置'):
                    deploy(0, True)
            self.assertIn('2026-01-01T00:00:00+00:00', log[-1])
            self.assertEqual(last.read_text(encoding='utf8'), old)

    def test_403_after_version_failure_does_not_mask_error(self):
        check = Mock(side_effect=[ValueError('错版'), health['DomainDenied']('HTTP 403')])
        with patch('time.sleep'), patch('builtins.print'):
            with self.assertRaisesRegex(ValueError, '错版'):
                health['wait_for_deploy'](30, check)

    def test_external_403_cannot_trigger_domain_exception(self):
        response = Mock(status_code=403, url='https://elsewhere.example/', headers={})
        with patch('requests.get', return_value=response), patch('builtins.print'):
            with self.assertRaisesRegex(ValueError, '其他域名'):
                health['request'](health['SITE'], '/')

    def test_playback_timeout_uses_same_environment_only(self):
        history = [
            {'time': old, 'scope': 'actions', 'samples': {'a': [{'code': 'ok'}]}},
            {'time': '2026-01-04T04:00:00Z', 'scope': 'local', 'samples': {'b': [{'code': 'ok'}]}},
            {'time': fresh, 'scope': 'actions', 'samples': {
                'a': [{'code': 'timeout'}], 'b': [{'code': 'timeout'}], 'c': [{'code': 'ok'}]}}
        ]
        summary = health['playback_summary']
        labels = {'timeout': '超时'}
        result = summary(history, now, labels)
        self.assertIn('3 次试播中 1 次起播', result)
        self.assertIn('a · 超时 · 同环境最近起播 2026-01-01', result)
        self.assertIn('b · 超时 · 同环境最近起播 暂无记录', result)
        self.assertIn('需重新抽测', summary(history[:1], now, labels))

    def test_search_link_requires_real_search_controls(self):
        path = health['SEARCH_PATH']
        html = ' '.join(health['PAGES'][path]) + ' window.__ENV__.PASSWORD = "' + 'b'*64 + '";'
        check_page(path, html, html)
        with self.assertRaisesRegex(ValueError, 'refreshSearch'):
            check_page(path, html.replace('refreshSearch', 'missing'), html)

    def test_retry_propagates_persistent_errors(self):
        attempts = []
        def check():
            attempts.append(1)
            if len(attempts) == 1:
                raise ValueError('旧版本')
            return '通过'

        with patch('time.sleep'), patch('builtins.print'):
            self.assertEqual(health['wait_for_deploy'](2, check), '通过')
            attempts.clear()
            with self.assertRaisesRegex(ValueError, '旧版本'):
                health['wait_for_deploy'](0, check)


if __name__ == '__main__':
    unittest.main()
