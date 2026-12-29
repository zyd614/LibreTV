"""用公开分类接口更新本站索引。仅保留片目与来源编号，播放时再请求详情。

需要 Python 3 和 requests。运行 python scripts/crawl-catalog.py --daily 增量更新片目，
再运行 node scripts/build-assets.mjs --versions-only 更新页面中的索引版本。
手动补录可用 --sites "wsy maotai" 限定来源，--pages 设定每类每站最多读取的页数。
--movies 专门补充常规电影和动画电影，错开各站已收录的首页，不影响每日更新。
"""
import argparse
import json
import re
import time
from datetime import datetime, timezone, timedelta
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode, urlsplit

import requests

ROOT = Path(__file__).resolve().parent.parent
CONFIG = (ROOT / 'js/config.js').read_text(encoding='utf8')
SITES = dict(re.findall(r"^    (\w+): \{\s+api: '(https://[^']+)'", CONFIG, re.M))
DEFAULTS = 'bfzy iqiyi mdzy zy360 zuid wujin jisu xigua yzzy ruyi muji ikun wsy maotai huya yinghua hongniu jinying changzhang dazhong lzi lovedan yaya diyi shandian kuaiche suoni'
CATEGORIES = {
    '电影': '动作 喜剧 爱情 科幻 剧情 奇幻 悬疑 惊悚 恐怖 战争 冒险 犯罪 武侠 家庭 古装 历史 灾难 西部 动画电影 动漫电影 邵氏电影 Netflix电影 短片 4K电影',
    '剧集': '国产剧 大陆剧 内地剧 香港剧 港剧 台湾剧 台剧 港台剧 欧美剧 美国剧 日本剧 日剧 韩剧 韩国剧 海外剧 泰国剧 泰剧 马泰剧 日韩剧 Netflix自制剧',
    '动漫': '国产动漫 日韩动漫 欧美动漫 海外动漫 日本动漫 中国动漫 港台动漫 动画片 动画 漫剧 AI漫剧',
    '纪录': '纪录片 记录片',
    '综艺': '大陆综艺 内地综艺 日韩综艺 港台综艺 欧美综艺 海外综艺',
    '短剧': '短剧 短剧大全 爽文短剧 女频恋爱 反转爽剧 古装仙侠 年代穿越 脑洞悬疑 现代都市 成长逆袭 重生民国 穿越年代 现代言情 反转爽文 女恋总裁 闪婚离婚 都市脑洞 穿越现代 言情总裁 悬疑烧脑',
}
TYPES = {t: kind for kind, words in CATEGORIES.items() for t in words.split()}
TYPES.update({t+'片': '电影' for t in CATEGORIES['电影'].split() if not t.endswith(('电影', '片'))})
SKIP = re.compile(r'成人|色情|情色|伦理|倫理|解说|预告|花絮|三级片|写真|无码|有码|福利|网红|AV女优|原声音乐|抢先版|枪版|TC版|解禁版|https?:|www\.|\.m3u8|[<>]', re.I)
CHINA = timezone(timedelta(hours=8))
LIMIT = 3200


def clean(value, limit):
    return ' '.join(re.sub(r'[\u0000-\u001f\u200b-\u200d\ufeff]', '', str(value or '')).split())[:limit]


def classify(site, category, remarks):
    kind = TYPES[category]
    # 优质把无“片”后缀的题材放在短剧目录下，例如“剧情”与电影“剧情片”分属不同父类。
    if site == 'yzzy' and category in CATEGORIES['电影'].split() and not category.endswith(('电影', '片')):
        return '短剧'
    serial = re.search(r'\d+\s*集|全集完结', remarks)
    if category in ('动漫电影', '动画电影', '动画片', '动画'):
        if serial:
            return '动漫'
        if category.endswith('电影') or re.search(r'正片|HD|BD|高清|超清', remarks, re.I):
            return '电影'
    if kind == '电影' and serial:
        return '剧集'
    return kind


def movie_listing(title, remarks):
    # 个别电影栏目混有整季剧集、抢先版和非电影内容。
    return not re.search(r'\d+\s*集|全集完结|(?:\s|更新)TC|演唱会|音乐会|巡演|纪录片|写真|AV女优', title + ' ' + remarks, re.I)


def listing_type(item, site):
    # 和 js/config.js 中的 listingType 使用相同条件，保留缺少标签的原始分类。
    category = clean(item.get('type_name'), 16)
    remarks = clean(item.get('vod_remarks'), 30)
    tags = {tag.strip() for tag in re.split(r'[,，、/]', str(item.get('vod_class') or ''))}
    if site == 'yinghua' and category == '国产剧' and remarks == '全集' and tags & {'短剧', '女频恋爱'}:
        return '短剧'
    if (site == 'lzi' and category in ('海外动漫', '欧美动漫') and remarks == 'HD'
            and str(item.get('vod_total')) in ('0', '1') and '动画' in tags and '短片' not in tags
            and not re.search(r'第.+季|特别集|试播集', str(item.get('vod_name') or ''))):
        return '动画电影'
    return category


def extract(item, site):
    if not isinstance(item, dict):
        return
    category = listing_type(item, site)
    title = clean(item.get('vod_name'), 96)
    match = re.fullmatch(r'((?:19|20)\d\d)(?:年|[-/.]\d{1,2}[-/.]\d{1,2})?', clean(item.get('vod_year'), 16))
    year = match[1] if match else ''
    key = str(item.get('vod_id', ''))
    remarks = clean(item.get('vod_remarks'), 30)
    if not title or category not in TYPES or SKIP.search(title + remarks):
        return
    if category == '4K电影' and not movie_listing(title, remarks):
        return
    if not re.fullmatch(r'[\w-]{1,45}', key, re.ASCII) or not re.fullmatch(r'(?:19|20)\d\d', year):
        return
    if int(year) > datetime.now(CHINA).year:
        return
    stream = item.get('vod_play_url') or ''
    if not isinstance(stream, str) or not re.search(r'\$https://[^#\s$]+?\.m3u8(?:[?#$]|$)', stream, re.I):
        return
    area = clean(item.get('vod_area'), 28).split('/')[0].split(',')[0].strip()
    if SKIP.search(area):
        return
    row = [key, title, year, classify(site, category, remarks), category, area, remarks]
    aliases = []
    for field in ('vod_sub', 'vod_alias'):
        value = item.get(field)
        if not isinstance(value, str) or SKIP.search(value):
            continue
        for name in re.split(r'[/,，、;；|]', value):
            name = clean(name, 80)
            if (2 <= len(name) < 80 and name not in aliases and name.casefold() != title.casefold()
                    and not re.search(r'@|提取码|加群|微信|[\\$#]|^\d+$|^(?:暂无|无别名|全集|国语|中字|未知|null|none)$', name, re.I)
                    and len('/'.join(aliases + [name])) <= 120 and len(aliases) < 4):
                aliases.append(name)
    return row + ['/'.join(aliases)] if aliases else row


# 片库首屏只加载紧凑索引。海报、演职员与排序数据单独生成，进入资源库才读取。
def card_key(row):
    return '\t'.join(row[1:4])


def card_details(entry):
    raw = str(entry.get('vod_pic') or '').strip()
    poster = ''
    try:
        url = urlsplit(raw)
        host = (url.hostname or '').rstrip('.').lower()
        if (url.scheme in ('https', 'http') and '.' in host and not url.username and not url.password
                and not url.query and not url.fragment and len(raw) < 420
                and not re.search(r'[\s<>\\"]', raw) and not host.endswith(('.internal', '.local', '.lan'))
                and not re.fullmatch(r'[\d.]+', host) and re.search(r'\.(jpe?g|png|webp|avif)$', url.path, re.I)):
            poster = url._replace(scheme='https').geturl()
    except ValueError:
        pass
    cast = []
    for value in re.split(r'[,，/、|;；]', str(entry.get('vod_actor') or '')):
        name = clean(value, 32)
        if (name and name not in cast and not SKIP.search(name)
                and not re.search(r'内详|不详|未知|暂无|待定|[<>@]|null|none|https?:|www\.|微信|加群', name, re.I)):
            cast.append(name)
        if len(cast) == 3:
            break
    raw_score = str(entry.get('vod_douban_score') or '')
    score = float(raw_score) if re.fullmatch(r'\d{1,2}(\.\d{1,2})?', raw_score) else 0
    raw_hits = str(entry.get('vod_hits') or '')
    hits = int(raw_hits) if re.fullmatch(r'\d{1,10}', raw_hits) else 0
    return [poster, ' '.join(cast)[:54], round(score, 1) if 0 < score <= 10 else 0, hits]


def save_cards(path, catalog, updates):
    known = {card_key(row) for site, rows in catalog.items() if site != '_meta' for row in rows}
    previous = json.loads(path.read_text('utf8')) if path.exists() else {}
    cards = {k: v for k, v in previous.items() if k in known}
    for key, value in updates.items():
        if key not in known:
            continue
        old = cards.get(key, ['', '', 0, 0])
        cards[key] = [v or old[i] for i, v in enumerate(value)]
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(cards, ensure_ascii=False, separators=(',', ':'), sort_keys=True), encoding='utf8')
    tmp.replace(path)
    print('海报资料', len(cards), '条', flush=True)


def plan(types, number, pages, day):
    # 每天读取最近更新的混合列表，再轮换分类的首页和历史页。
    categories = [c for c in types if isinstance(c, dict) and c.get('type_name') in TYPES
                  and str(c.get('type_id')).isdigit()]
    if day is not None:
        for page in (1, 2, 3):
            yield None, page
        if not categories:
            return
        offset = day * 4 + number
        for i in range(min(4, len(categories))):
            c = categories[(offset + i) % len(categories)]
            yield c['type_id'], 1
            yield c['type_id'], 2 + ((offset + i) // len(categories) + number * 7) % 120
    else:
        for c in categories:
            yield c['type_id'], 1
            for j in range(pages - 1):
                yield c['type_id'], 2 + number * (pages - 1) + j


def movie_pages(types, number, pages, site):
    # 同源镜像往往共享顺序。错开页码，避免各站都在反复收录同一批片名。
    for category in types:
        if not isinstance(category, dict) or not str(category.get('type_id')).isdigit():
            continue
        name = category.get('type_name')
        if name not in TYPES or name in ('短片', '邵氏电影', '4K电影'):
            continue
        if classify(site, name, 'HD') == '电影':
            for page in range(2 + number * pages, 2 + (number + 1) * pages):
                yield category['type_id'], page


def collect(job):
    number, key, pages, day, movies = job
    result, cards = {}, {}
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
            if not isinstance(types, list):
                raise ValueError('分类数据异常')
        except (ValueError, KeyError, TypeError, requests.RequestException):
            if day is None or movies:
                print(key, '未取得分类', flush=True)
                return key, [], {}
            # 每日最新列表不需要分类编号，仍可按每条记录自己的类型校验。
            print(key, '未取得分类，仅更新最新列表', flush=True)
            types = []
        failure = 0
        counts = {}
        targets = movie_pages(types, number, pages, key) if movies else plan(types, number, pages, day)
        for category, page in targets:
            if page > counts.get(category, page):
                continue
            try:
                query = {'t': category} if category else {}
                data = get(ac='videolist', **query, pg=page)
                if not isinstance(data, dict) or not isinstance(data.get('list'), list):
                    raise ValueError('目录数据异常')
                for item in data['list']:
                    row = extract(item, key)
                    if row and (not movies or (row[3] == '电影' and movie_listing(row[1], row[6]))):
                        result.setdefault(row[0], row)
                        cards.setdefault(card_key(row), card_details(item))
                if data.get('pagecount'):
                    counts[category] = int(data['pagecount'])
                failure = 0
            except (ValueError, KeyError, TypeError, requests.RequestException):
                failure += 1
            if failure >= 3:
                break
        print(key, '取得', len(result), '条线路', flush=True)
        return key, list(result.values()), cards


def merge(old, data, now):
    if not any(data.values()):
        raise SystemExit('没有可更新的片目，保留原有索引')
    meta = old.get('_meta', {})
    updated = dict(meta.get('sources', {}))
    result = {}
    for site in dict.fromkeys([*old, *data]):
        if site == '_meta':
            continue
        rows = data.get(site, [])
        if not rows:
            if old.get(site):
                result[site] = old[site]
            continue
        updated[site] = now
        previous = {r[0]: r for r in old.get(site, [])}
        fresh = {}
        for row in rows:
            prior = previous.get(row[0])
            if len(row) == 7 and prior and len(prior) == 8 and row[1:3] == prior[1:3]:
                row = row + [prior[7]]
            fresh[row[0]] = row
        combined = [*fresh.values(), *(v for k, v in previous.items() if k not in fresh)]
        if combined:
            for row in combined:
                if row[4] in TYPES:
                    row[3] = classify(site, row[4], row[6])
            result[site] = combined[:LIMIT]
    result['_meta'] = {'updated': now, 'sources': updated}
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--sites', default=DEFAULTS)
    parser.add_argument('--cards', type=Path, help='同步更新片库展示资料')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--daily', action='store_true', help='读取近期更新并轮换补录历史分类')
    mode.add_argument('--movies', action='store_true', help='仅补录常规电影目录，按站错开页码')
    parser.add_argument('--pages', type=int, choices=range(1, 7), default=3)
    parser.add_argument('--output', type=Path, default=ROOT/'js/catalog.json')
    args = parser.parse_args()
    sites = list(dict.fromkeys(args.sites.split()))
    if not sites or any(key not in SITES for key in sites):
        parser.error('请使用已配置的公开 HTTPS 采集站编号')
    day = datetime.now(CHINA).date().toordinal() if args.daily else None
    with ThreadPoolExecutor(max_workers=6) as executor:
        jobs = [(i, k, args.pages, day, args.movies) for i, k in enumerate(sites)]
        data, cards = {}, {}
        for site, rows, details in executor.map(collect, jobs):
            data[site] = rows
            for key, entry in details.items():
                if key not in cards:
                    cards[key] = entry
                else:
                    current = cards[key]
                    current[:3] = [v or entry[i] for i, v in enumerate(current[:3])]
                    current[3] = max(current[3], entry[3])
    old = json.loads(args.output.read_text('utf8')) if args.output.exists() else {}
    result = merge(old, data, datetime.now(CHINA).isoformat(timespec='seconds'))
    temp = args.output.with_suffix('.tmp')
    temp.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
    temp.replace(args.output)
    if args.cards:
        save_cards(args.cards, result, cards)
    result.pop('_meta')
    print('本次更新', sum(bool(rows) for rows in data.values()), '来源', len(result), '线路', sum(map(len, result.values())), '去重片目', len({
        (row[1].casefold(), row[2], row[3]) for items in result.values() for row in items
    }))


if __name__ == '__main__':
    main()
