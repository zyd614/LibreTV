import json
import runpy
import unittest
from pathlib import Path

module = runpy.run_path(str(Path(__file__).resolve().parents[1]/'scripts/update-shares.py'))
feed = module['FEEDS'][0]


def message(num, name='示例电影 2024', link='https://pan.baidu.com/s/demo123?pwd=9abc'):
    return (f'<div class="tgme_widget_message foo" data-post="{feed}/{num}">'
            f'<div class="tgme_widget_message_text js-message_text"><b>名称：{name}</b><br/>'
            f'<a href="{link}">链接</a></div><time datetime="2026-04-01T00:00:00Z"></time></div>')


class SharesTest(unittest.TestCase):
    def test_only_public_metadata(self):
        page = (message(10) + message(12, '示例电影 提取码 1234') +
                message(13, link='https://pan.baidu.com.example/s/demo123') +
                message(14, '示例电影 2024 https://example.org') + message(15, '教程 2026'))
        rows, cursor = module['parse'](page, feed)
        self.assertEqual(cursor, 10)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['name'], '示例电影 2024')
        self.assertEqual(rows[0]['drive'], '百度网盘')
        self.assertNotRegex(json.dumps(rows), 'http|demo123|9abc|pwd')
        self.assertFalse(module['parse'](page, 'wrong')[0])

    def test_incremental_and_duplicates(self):
        old, _ = module['parse'](message(10), feed)
        posts = message(10) + message(14, link='https://pan.baidu.com/s/demo123/?pwd=4321')
        fresh = module['collect'](feed, old, lambda _, before: posts if before == 0 else self.fail())
        previous = {k: {'updated': 'previous', 'items': old} for k in module['FEEDS']}
        def fetch(k, rows):
            if k != feed:
                raise TimeoutError()
            return fresh
        data = module['refresh'](previous, fetch)
        self.assertEqual([v['id'] for v in data[feed]['items']], ['14'])
        for other in module['FEEDS'][1:]:
            self.assertEqual(data[other], previous[other])
        with self.assertRaises(SystemExit):
            module['refresh'](previous, lambda *_: [])


if __name__ == '__main__':
    unittest.main()
