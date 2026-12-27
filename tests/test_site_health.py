import copy
from datetime import datetime, timezone
from pathlib import Path
import runpy
import unittest
from unittest.mock import patch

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
