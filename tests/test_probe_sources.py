from copy import deepcopy
from datetime import datetime, timedelta
from pathlib import Path
import runpy
import unittest
from unittest.mock import patch


probe = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'scripts/probe_sources.py'))
now = datetime(2026, 12, 28, 15, 17, tzinfo=probe['CHINA'])
index = {'mdzy': [[str(i), '影片', '2024', '电影' if i % 2 else '剧集', '剧情片', '', ''] for i in range(20)]}


def run(day, rows):
    return dict(scope='actions', time=(now+timedelta(days=day)).isoformat(), samples={'mdzy': rows})


def sample(k='1'):
    return dict(id=k, code='ok', width=1920, height=1080, stalls=0, duration=2500, ms=1700)


class PlaybackChecks(unittest.TestCase):
    def test_rotation(self):
        history, ids, kinds = [], set(), []
        for i in range(8):
            [(_, item)] = probe['plan'](index, history, now.date()+timedelta(days=i))
            self.assertNotIn(item[0], ids)
            ids.add(item[0])
            kinds.append(item[3])
            history = probe['merge'](history, run(i, [sample(item[0])]))
        self.assertEqual(len(history), 7)
        self.assertEqual(kinds.count('剧集'), 4)
        self.assertEqual([probe['day_of'](r) for r in history],
                         [now.date()+timedelta(days=i) for i in range(1, 8)])
        self.assertEqual(len(probe['merge'](history, run(7, [sample()]))), 7)

    def test_retry_previous_failure_without_duplicates(self):
        failed = run(-1, [dict(id='4', code='network'), sample('5')])
        fresh, previous = probe['plan'](index, [failed], now.date())
        self.assertNotIn(fresh[1][0], ('4', '5'))
        self.assertEqual(previous[1][0], '4')
        self.assertEqual(len(probe['plan']({'mdzy': [index['mdzy'][4]]}, [failed], now.date())), 1)
        self.assertEqual(len(probe['plan'](index, [failed], now.date()+timedelta(days=8))), 1)
        fixed = run(0, [sample('1'), sample('4')])
        self.assertEqual(len(probe['plan'](index, [failed, fixed], now.date()+timedelta(days=1))), 1)

    def test_validate_before_publication(self):
        valid = run(0, [sample(), {'id': '2', 'code': 'episode'}])
        probe['validate'](valid, index, now)
        for change in [dict(id='3000'), dict(url='temporary'), dict(code='new_code'),
                       dict(height=0), dict(ms=True), dict(width=20000), dict(ms=-1)]:
            bad = deepcopy(valid)
            bad['samples']['mdzy'][0].update(change)
            with self.assertRaises(ValueError):
                probe['validate'](bad, index, now)
        for invalid in [run(0, []), run(0, [sample(), sample()]), run(-1, [sample()]),
                        dict(valid, samples={}), dict(valid, scope='untrusted')]:
            with self.assertRaises(ValueError):
                probe['validate'](invalid, index, now)
        self.assertIn('1920×1080', probe['report'](valid))
        self.assertIn('集号或版本待核对', probe['report'](valid))

    def test_target_exact_episode_and_title(self):
        self.assertEqual(probe['target'](index['mdzy'][0])['number'], 2)
        film = probe['target'](['3','续集24K','2024','电影','4K电影'])
        self.assertEqual(film['number'], 0)
        self.assertEqual(film['title'], '续集2')

    def test_declared_mirror_only_on_api_error(self):
        fetch = probe['detail']
        with patch.dict(fetch.__globals__, request_list=lambda url, params: (
                ([params], 'empty') if url==probe['MIRRORS']['muji'] else ([], 'detail'))):
            self.assertEqual(fetch('muji', ids='323')[0], [{'ids': '323'}])
        with patch.dict(fetch.__globals__, request_list=lambda url, params: (
                ([], 'empty') if url==probe['SITES']['muji'] else ([params], 'empty'))):
            self.assertEqual(fetch('muji', ids='323')[0], [])

    def test_catalog_coverage(self):
        sites = probe['catalog']()
        self.assertGreater(len(sites), 0)
        jobs = probe['plan'](sites, [], now.date())
        self.assertEqual({site for site, _ in jobs}, sites.keys())
        self.assertEqual(len(jobs), len(sites))
        for _, row in jobs:
            self.assertIn(row[3], ('电影', '剧集'))


if __name__ == '__main__':
    unittest.main()
