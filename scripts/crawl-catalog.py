"""用公开分类接口更新本站索引。仅保留片目与来源编号，播放时再请求详情。

需要 Python 3 和 requests。运行 python scripts/crawl-catalog.py 更新片目，
再运行 node scripts/build-assets.mjs --versions-only 更新页面中的索引版本。
可用 --sites "wsy maotai" 限定来源，--pages 设定每类每站最多读取的页数。
"""
import argparse
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode

import requests

ROOT = Path(__file__).resolve().parent.parent
CONFIG = (ROOT / 'js/config.js').read_text(encoding='utf8')
SITES = dict(re.findall(r"^    (\w+): \{\s+api: '(https://[^']+)'", CONFIG, re.M))
DEFAULTS = 'bfzy iqiyi mdzy zy360 zuid wujin jisu xigua yzzy ruyi muji ikun wsy maotai huya yinghua hongniu jinying changzhang dazhong lzi lovedan yaya diyi shandian kuaiche suoni'
CATEGORIES = {
    '电影': '动作 喜剧 爱情 科幻 剧情 奇幻 悬疑 惊悚 恐怖 战争 冒险 犯罪 武侠 动画电影 动漫电影',
    '剧集': '国产剧 大陆剧 内地剧 香港剧 台湾剧 港台剧 欧美剧 美国剧 日本剧 日剧 韩剧 韩国剧 海外剧 泰国剧 泰剧 日韩剧',
    '动漫': '国产动漫 日韩动漫 欧美动漫 海外动漫 日本动漫 中国动漫 港台动漫 动画片',
    '纪录': '纪录片 记录片',
    '短剧': '短剧 短剧大全',
}
TYPES = {t: kind for kind, words in CATEGORIES.items() for t in words.split()}
TYPES.update({t+'片': '电影' for t in CATEGORIES['电影'].split() if not t.endswith('电影')})
SKIP = re.compile(r'成人|色情|情色|伦理|解说|预告|花絮|三级片|写真|无码|有码|福利|网红|AV女优|原声音乐|抢先版|枪版|TC版|解禁版|https?://|[<>]', re.I)


def clean(value, limit):
    return ' '.join(str(value or '').split())[:limit]


def classify(site, category, remarks):
    kind = TYPES[category]
    # 优质把无“片”后缀的题材放在短剧目录下，例如“剧情”与电影“剧情片”分属不同父类。
    if site == 'yzzy' and category in CATEGORIES['电影'].split() and not category.endswith('电影'):
        return '短剧'
    if kind == '电影' and re.search(r'(?:第|全|更新至)?\s*\d+\s*集|全集完结', remarks):
        return '动漫' if category in ('动漫电影', '动画电影') else '剧集'
    return kind


def extract(item, site):
    category = clean(item.get('type_name'), 16)
    title = clean(item.get('vod_name'), 96)
    year = clean(item.get('vod_year'), 8)
    key = str(item.get('vod_id', ''))
    remarks = clean(item.get('vod_remarks'), 30)
    if not title or category not in TYPES or SKIP.search(title + remarks):
        return
    if not re.fullmatch(r'[\w-]{1,45}', key, re.ASCII) or not re.fullmatch(r'(?:19|20)\d\d', year):
        return
    if int(year) > time.gmtime().tm_year:
        return
    stream = item.get('vod_play_url') or ''
    if not re.search(r'\$https://[^#\s$]+?\.m3u8(?:[?#$]|$)', stream, re.I):
        return
    area = clean(item.get('vod_area'), 28).split('/')[0].split(',')[0].strip()
    if SKIP.search(area):
        return
    return [key, title, year, classify(site, category, remarks), category, area, remarks]


def collect(job):
    number, key, pages = job
    result = {}
    with requests.Session() as client:
        def get(**params):
            time.sleep(0.5)
            with client.get(SITES[key]+'?'+urlencode(params), timeout=(4, 9), stream=True) as r:
                r.raise_for_status()
                raw = bytearray()
                for block in r.iter_content(65536):
                    raw.extend(block)
                    if len(raw) > 6*1024*1024:
                        raise ValueError('清单过大')
                return json.loads(raw.decode('utf-8-sig'))
        try:
            types = get(ac='list', pg=1)['class']
        except (ValueError, KeyError, TypeError, requests.RequestException):
            print(key, '未取得分类', flush=True)
            return key, []
        failure = 0
        for c in types:
            if c.get('type_name') not in TYPES or not str(c.get('type_id')).isdigit():
                continue
            # 每个站均取最新页，再错开历史页，降低多站重复率。
            for page in [1] + [2+number*(pages-1)+j for j in range(pages-1)]:
                try:
                    data = get(ac='videolist', t=c['type_id'], pg=page)
                    for item in data['list']:
                        row = extract(item, key)
                        if row:
                            result[row[0]] = row
                    failure = 0
                    if int(data.get('pagecount') or 0) < 2+number*(pages-1):
                        break
                except (ValueError, KeyError, TypeError, requests.RequestException):
                    failure += 1
                    break
            if failure >= 3:
                break
        print(key, len(result), flush=True)
        return key, list(result.values())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--sites', default=DEFAULTS)
    parser.add_argument('--pages', type=int, choices=range(1, 7), default=3)
    parser.add_argument('--output', type=Path, default=ROOT/'js/catalog.json')
    args = parser.parse_args()
    sites = list(dict.fromkeys(args.sites.split()))
    if not sites or any(key not in SITES for key in sites):
        parser.error('请使用已配置的公开 HTTPS 采集站编号')
    with ThreadPoolExecutor(max_workers=6) as executor:
        data = dict(executor.map(collect, [(i, k, args.pages) for i, k in enumerate(sites)]))
    old = json.loads(args.output.read_text('utf8')) if args.output.exists() else {}
    for site, rows in data.items():
        if rows:
            by_id = {row[0]: row for row in old.get(site, [])}
            by_id.update({row[0]: row for row in rows})
            old[site] = list(by_id.values())
    if not any(data.values()):
        raise SystemExit('没有可更新的片目，保留原有索引')
    for site, rows in old.items():
        for row in rows:
            if row[4] in TYPES:
                row[3] = classify(site, row[4], row[6])
    temp = args.output.with_suffix('.tmp')
    temp.write_text(json.dumps(old, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
    temp.replace(args.output)
    print('来源', len(old), '线路', sum(map(len, old.values())), '去重片目', len({
        (row[1].casefold(), row[2], row[3]) for items in old.values() for row in items
    }))


if __name__ == '__main__':
    main()
