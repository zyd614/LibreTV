import json
from pathlib import Path
import runpy
import sys
import tempfile
import unittest
from unittest.mock import patch


catalog = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'scripts/crawl-catalog.py'))
extract, plan, merge = (catalog[name] for name in ('extract', 'plan', 'merge'))
movie = dict(vod_id=11, vod_name='海边', type_name='剧情片', vod_year='2001-01-02',
             vod_area='内地/美国', vod_remarks='HD', vod_play_url='正片$https://example.org/test.m3u8?x=1')


class CatalogTests(unittest.TestCase):
    def test_cards_are_plain_metadata_and_expire_with_catalog(self):
        details = catalog['card_details']
        card = details(dict(movie, vod_pic='http://img.example.org/film.webp', vod_actor='甲/乙,甲,未知,丙,丁',
                            vod_hits='183', vod_douban_score='8.3'))
        self.assertEqual(card, ['https://img.example.org/film.webp', '甲 乙 丙', 8.3, 183])
        for url in ('http://10.0.0.1/a.jpg', 'https://user:pass@img.example.org/a.jpg',
                    'https://img.example.org/a.png?token=test', 'https://example.org/abc.m3u8'):
            self.assertEqual(details(dict(movie, vod_pic=url, vod_douban_score=12, vod_hits=-1)), ['', '', 0, 0])
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'cards.json'
            row = extract(movie, 'wsy')
            key = catalog['card_key'](row)
            self.assertEqual(key, '海边\t2001\t电影')
            catalog['save_cards'](path, {'wsy': [row]}, {key: card, 'old': card})
            self.assertEqual(json.loads(path.read_text('utf8')), {key: card})
            catalog['save_cards'](path, {'wsy': []}, {})
            self.assertEqual(json.loads(path.read_text('utf8')), {})

    def test_provider_labels_need_supporting_metadata(self):
        short = dict(movie, type_name='国产剧', vod_class='短剧,女频恋爱,国产', vod_remarks='全集')
        self.assertEqual(extract(short, 'yinghua')[3:5], ['短剧', '短剧'])
        self.assertEqual(extract(short, 'bfzy')[3], '剧集')
        for changes in [dict(vod_class='国产'), dict(vod_remarks='全30集')]:
            self.assertEqual(extract(dict(short, **changes), 'yinghua')[3], '剧集')
        film = dict(movie, type_name='海外动漫', vod_class='喜剧,动画', vod_total=0)
        self.assertEqual(extract(film, 'lzi')[3:5], ['电影', '动画电影'])
        for changes in [dict(vod_total=10), dict(vod_class='动画,短片'), dict(vod_remarks='全12集'),
                        dict(vod_name='海边第二季'), dict(vod_total=None)]:
            self.assertEqual(extract(dict(film, **changes), 'lzi')[3], '动漫')

    def test_classification(self):
        for category, remarks, kind in [
            ('香港剧', '完结', '剧集'), ('台剧', '更新', '剧集'),
            ('古装片', '正片', '电影'), ('动画片', 'HD', '电影'),
            ('动画片', '更新第12集', '动漫'), ('动漫电影', '全12集', '动漫'),
            ('剧情片', '全3集', '剧集'), ('港台综艺', '第8集', '综艺'),
            ('记录片', '更新至12集', '纪录'), ('女频恋爱', '全40集', '短剧')
        ]:
            row = extract(dict(movie, type_name=category, vod_remarks=remarks), 'bfzy')
            self.assertEqual(row[3], kind, category)
        self.assertEqual(extract(dict(movie, type_name='剧情'), 'yzzy')[3], '短剧')

    def test_distributor_quality_is_not_a_separate_kind(self):
        entry = dict(movie, type_name='4K电影', vod_name='海边24K', vod_remarks='更新4K')
        self.assertEqual(extract(entry, 'zuid')[1:5], ['海边24K', '2001', '电影', '4K电影'])
        for hint in ('更新第35集', '更新TC1080p', '演唱会'):
            self.assertIsNone(extract(dict(entry, vod_remarks=hint), 'zuid'))
        types = [{'type_name': '4K电影', 'type_id': '62'}]
        self.assertIn(('62', 1), list(plan(types, 0, 1, 10)))

    def test_only_metadata_and_clean_aliases(self):
        row = extract(dict(movie, vod_sub='岸边/岸边/海边，提取码 abc/   The Shore ',
                           vod_alias='https://example.org/'), 'bfzy')
        self.assertEqual(row, ['11', '海边', '2001', '电影', '剧情片', '内地', 'HD', '岸边/The Shore'])
        for bad in [dict(vod_id='../11'), dict(vod_name='电影解说'), dict(vod_year='2999'),
                    dict(type_name='预告'), dict(vod_area='<i>'), dict(vod_play_url='')]:
            self.assertIsNone(extract(dict(movie, **bad), 'bfzy'))

    def test_rotate_categories_and_history(self):
        types = [dict(type_id=i, type_name=t) for i, t in enumerate(
            ['国产剧', '台剧', '日剧', '动画片', '大陆综艺', '动作片', '电影解说'], 1)]
        days = [list(plan(types, 0, 1, i)) for i in range(4)]
        for day in days:
            self.assertEqual(day[:3], [(None, 1), (None, 2), (None, 3)])
            self.assertEqual(len(day), 11)
        self.assertEqual({t for day in days for t, page in day if t}, set(range(1, 7)))
        self.assertGreater(len({p for day in days for t, p in day if t == 1 and p > 1}), 1)
        self.assertEqual(list(plan(types[:1], 1, 2, None)), [(1, 1), (1, 3)])

    def test_daily_refresh_without_categories_uses_only_recent_pages(self):
        with patch('requests.Session') as session, patch('time.sleep'):
            get = session.return_value.__enter__.return_value.get
            response = get.return_value.__enter__.return_value
            page = json.dumps({'list': [movie, dict(movie, type_name='预告', vod_id=12)]}).encode()
            response.iter_content.side_effect = [[b'{}'], [page], [page], [page]]
            _, rows, cards = catalog['collect']((0, 'lovedan', 3, 7, False))
            self.assertEqual(rows, [extract(movie, 'lovedan')])
            self.assertEqual(len(cards), 1)
            self.assertEqual([call.args[0].split('?')[1] for call in get.call_args_list],
                             ['ac=list&pg=1', 'ac=videolist&pg=1', 'ac=videolist&pg=2', 'ac=videolist&pg=3'])

    def test_daily_outage_keeps_previous_source_timestamp(self):
        with patch('requests.Session') as session, patch('time.sleep'):
            session.return_value.__enter__.return_value.get.side_effect = catalog['requests'].Timeout()
            site, rows, cards = catalog['collect']((0, 'lovedan', 3, 7, False))
            self.assertEqual((rows, cards), ([], {}))
            old = {site: [extract(movie, site)], '_meta': {'sources': {site: 'yesterday'}}}
            saved = merge(old, {site: rows, 'wsy': [extract(movie, 'wsy')]}, 'today')
            self.assertEqual(saved[site], old[site])
            self.assertEqual(saved['_meta']['sources'][site], 'yesterday')

    def test_movie_pages_stagger_sources_and_skip_non_movies(self):
        names = ['动作片', '国产剧', '短片', '4K电影', '动画片', '动作', '电影解说']
        types = [dict(type_id=i, type_name=t) for i, t in enumerate(names, 1)]
        types.extend([None, dict(type_name='喜剧片', type_id='bad')])
        pages = catalog['movie_pages']
        self.assertEqual(list(pages(types, 0, 2, 'yzzy')), [(1, 2), (1, 3), (5, 2), (5, 3)])
        self.assertEqual(list(pages(types, 1, 2, 'wsy')),
                         [(1, 4), (1, 5), (5, 4), (5, 5), (6, 4), (6, 5)])

    def test_merge_and_partial_outage(self):
        row = extract(movie, 'wsy')
        old = {'wsy': [row+['岸边']], 'maotai': [row], '_meta': {'sources': {'maotai': 'yesterday'}}}
        fresh = extract(dict(movie, vod_remarks='正片'), 'wsy')
        result = merge(old, {'wsy': [fresh, fresh], 'maotai': [], 'bfzy': []}, 'today')
        self.assertEqual(result['wsy'], [fresh+['岸边']])
        self.assertEqual(result['maotai'], old['maotai'])
        self.assertNotIn('bfzy', result)
        self.assertEqual(result['_meta']['sources'], {'wsy': 'today', 'maotai': 'yesterday'})
        changed = extract(dict(movie, vod_name='换了新片'), 'wsy')
        self.assertEqual(merge(old, {'wsy': [changed]}, 'today')['wsy'], [changed])

    def test_cap_keeps_fresh_rows(self):
        limit = catalog['LIMIT']
        rows = [[str(i), *extract(movie, 'wsy')[1:]] for i in range(limit)]
        added = ['new', *rows[0][1:]]
        merged = merge({'wsy': rows}, {'wsy': [added]}, 'today')['wsy']
        self.assertEqual(len(merged), limit)
        self.assertEqual(merged, [added, *rows[:-1]])

    def test_total_outage_does_not_overwrite(self):
        main = catalog['main']
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'catalog.json'
            original = json.dumps({'wsy': [extract(movie, 'wsy')]})
            path.write_text(original, encoding='utf8')
            with patch.object(sys, 'argv', ['crawl', '--daily', '--sites', 'wsy', '--output', str(path)]), \
                    patch.dict(main.__globals__, collect=lambda job: ('wsy', [], {})):
                with self.assertRaises(SystemExit):
                    main()
            self.assertEqual(path.read_text('utf8'), original)


if __name__ == '__main__':
    unittest.main()
