"""更新公开社区的片名目录。网盘地址和提取码只在用户查看原帖时获取。"""
import argparse
import hashlib
import html
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

FEEDS = ('Quark_Movies', 'Aliyun_4K_Movies', 'bdwpzhpd', 'yunpanuc', 'ucwpzy')
DRIVES = {'pan.quark.cn': '夸克', 'pan.baidu.com': '百度网盘', 'www.alipan.com': '阿里云盘',
          'www.aliyundrive.com': '阿里云盘', 'drive.uc.cn': 'UC 网盘'}
EXCLUDE = re.compile(r'https?[:/]|www\.|t\.me/|@|[<>]|提取|密码|口令|链接|微信|加群|广告|音乐|原声|OST\b|演唱会|专辑|写真|成人|情色|福利|色情|无码|网赚|短剧更新目录|软件|教程|小说|电子书|解说|预告片', re.I)
INCLUDE = re.compile(r'(?:19|20)\d\d|4K|1080|2160|蓝光|电影|剧集|动画|全\d+集|S\d{2}', re.I)
LIMIT = 400


def parse(page, feed):
    blocks = re.split(r'<div class="tgme_widget_message [^>]*data-post="([^"]+)"[^>]*>', page)
    rows, ids = [], []
    for post, block in zip(blocks[1::2], blocks[2::2]):
        channel, _, num = post.partition('/')
        if channel.lower() != feed.lower() or not re.fullmatch(r'[1-9][0-9]{0,12}', num):
            continue
        ids.append(int(num))
        body = re.search(r'<div class="tgme_widget_message_text[^>]*>(.*?)</div>', block, re.S)
        stamp = re.search(r'<time [^>]*datetime="(\d{4}-\d\d-\d\d)T', block)
        if not body or not stamp:
            continue
        line = re.split(r'<br\b|\n', body[1].strip(), maxsplit=1)[0]
        name = html.unescape(re.sub(r'<[^>]*>', '', line)).strip()
        name = re.sub(r'^(?:名称|片名)\s*[:：]\s*', '', ' '.join(name.split()))
        if len(name) > 130 or EXCLUDE.search(name) or not INCLUDE.search(name):
            continue
        for link in re.findall(r'<a [^>]*href="([^"]+)"', body[1]):
            try:
                url = urlsplit(html.unescape(link))
            except ValueError:
                continue
            drive = DRIVES.get(url.netloc)
            if not drive or url.scheme != 'https' or not re.fullmatch(r'/s/[a-zA-Z0-9_-]{5,96}/?', url.path):
                continue
            # 只存用于跨页去重的摘要，查询参数不参与计算。
            key = hashlib.sha256((url.netloc + url.path.rstrip('/')).encode()).hexdigest()[:24]
            rows.append(dict(id=num, name=name, date=stamp[1], drive=drive, key=key))
    return rows, min(ids, default=0)


def fetch(feed, before):
    url = 'https://t.me/s/' + feed + ('?before=' + str(before) if before else '')
    for attempt in range(2):
        try:
            with urlopen(Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=10) as response:
                raw = response.read(2 * 1024 * 1024 + 1)
                if len(raw) > 2 * 1024 * 1024:
                    raise ValueError('页面过大')
                return raw.decode('utf8')
        except (OSError, ValueError):
            if attempt:
                raise
            time.sleep(2)


def collect(feed, old, get=fetch):
    newest = max((int(r['id']) for r in old), default=0)
    rows, cursor = [], 0
    for _ in range(8 if newest else 3):
        try:
            page, before = parse(get(feed, cursor), feed)
        except (OSError, ValueError):
            if not rows:
                raise
            break
        if not before or (cursor and before >= cursor):
            break
        rows.extend(page)
        if before <= max(1, newest):
            break
        cursor = before
        time.sleep(0.6)
    return rows


def refresh(previous, collect_feed=collect):
    now = datetime.now(timezone.utc).isoformat(timespec='seconds')
    data = {}
    successes = 0
    for feed in FEEDS:
        old = previous.get(feed, {})
        rows = old.get('items', [])
        try:
            fresh = collect_feed(feed, rows)
        except (OSError, ValueError):
            fresh = []
        if not fresh:
            print(feed, '未取得有效分享，沿用上次结果')
            if rows:
                data[feed] = old
            continue
        successes += 1
        unique = {}
        for row in sorted(fresh + rows, key=lambda r: int(r['id']), reverse=True):
            unique.setdefault(row['key'], row)
        data[feed] = {'updated': now, 'items': list(unique.values())[:LIMIT]}
        print(feed, '收录', len(data[feed]['items']))
    if not successes:
        raise SystemExit('所有社区均不可用，保留现有目录')
    return data


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, default=Path(__file__).resolve().parent.parent/'js/shares.json')
    path = parser.parse_args().output
    data = refresh(json.loads(path.read_text('utf8')) if path.exists() else {})
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf8')
    temp.replace(path)
