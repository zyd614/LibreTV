"""只读巡检。只请求公开页面及静态资源，不提交密码，不请求第三方视频。"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
SITE = 'https://tv.tangmu.ccwu.cc'
PAGES_SITE = 'https://libretv1-68l.pages.dev'


class DomainDenied(Exception):
    pass

SEARCH_PATH = '/s=%E4%B8%89%E4%BD%93'
PAGES = {
    '/': ('id="searchInput"', 'id="openLive"', 'id="tvMode"', 'id="results"', 'id="passwordForm"'),
    SEARCH_PATH: ('id="searchInput"', 'id="searchProgress"', 'id="refreshSearch"', 'id="passwordForm"'),
    '/player.html': ('id="playerContainer"', 'id="openQuality"', 'id="openTracks"', 'id="passwordForm"'),
    '/watch.html': ('js/watch.js',),
    '/about.html': ('LibreTV',),
    '/install.html': ('id="android"', 'id="iphone"', '添加到主屏幕'),
}
ASSET = re.compile(r'"((?:js|css|libs)/[\w.-]+\.(?:js|json|css))(\?v=[\w.]+)?"')
INDEX = {'catalog': 'js/catalog.json', 'shares': 'js/shares.json'}
UTC = timezone.utc
# 让巡检摘要里的来源可直接对应站内设置。配置格式变化时仍可按编号排查。
SOURCE_NAMES = dict(re.findall(r"^    (\w+): \{[^{}]*?\bname: '([\w ·（）.-]+)'",
                               (ROOT / 'js/config.js').read_text(encoding='utf-8'), re.M))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def stamp(value):
    dt = datetime.fromisoformat(value.replace('Z', '+00:00'))
    require(dt.tzinfo is not None, '索引时间缺少时区')
    return dt.astimezone(UTC)


def source_id(value):
    key = re.sub(r'[^\w.-]', '_', value)[:64]
    return f'{SOURCE_NAMES[key]}（{key}）' if key in SOURCE_NAMES else key


def inspect_index(kind, data, now, previous=None):
    """单源沿用旧数据时保留条目并报告，全部停止更新时告警。"""
    catalog = kind == 'catalog'
    title = '影视片库' if catalog else '网盘索引'
    require(isinstance(data, dict) and data, title + '为空')
    feeds = {k: v for k, v in data.items() if k != '_meta'}
    require(feeds, title + '没有可用来源')
    if catalog:
        times = data['_meta']['sources']
        latest = stamp(data['_meta']['updated'])
        require(any(times.get(k) and stamp(times[k]) == latest for k in feeds), '没有片源在本次更新成功')
    else:
        times = {k: v.get('updated') for k, v in feeds.items()}
        require(any(times.values()), '网盘索引没有更新时间')
        latest = max(stamp(t) for t in times.values() if t)
    age = (now-latest).total_seconds()/3600
    require(-1 <= age <= 48, f'{title}更新时间异常，距今 {age:.1f} 小时，上次更新 {latest.isoformat()}')
    stamps = {k: stamp(times[k]) if times.get(k) else None for k in feeds}
    stale = [k for k, t in stamps.items() if not t or (now-t).total_seconds() > 48*3600]
    delayed = [k for k, t in stamps.items() if not t or t < latest]
    total, unique = 0, set()
    for key, feed in feeds.items():
        rows = feed if catalog else feed['items']
        require(isinstance(rows, list) and rows, f'{title}存在空来源 {key}')
        total += len(rows)
        if catalog:
            unique.update((r[1].casefold(), r[2], r[3]) for r in rows)
        else:
            unique.update(r['key'] for r in rows)
    if previous is not None:
        old = {k: v for k, v in previous.items() if k != '_meta'}
        before = sum(len(v if catalog else v['items']) for v in old.values())
        missing = ', '.join(map(source_id, sorted(old.keys() - feeds.keys())))
        require(not missing, f'{title}缺少原有来源 {missing}，停止发布')
        require(total >= before * .7, f'{title}条数从 {before} 降至 {total}，停止发布')
    message = (f'{title} · {len(feeds)} 个来源 · {total} 条 · 去重后 {len(unique)} 组 · '
               f'{latest.isoformat()} · {age:.1f} 小时前')
    if stale:
        message += f' · {len(stale)} 个来源超过 48 小时未更新或无时间戳'
    if delayed:
        message += ' · 请检查采集日志，确认后重跑对应更新任务。'
        for key in delayed:
            last = stamps[key].isoformat() if stamps[key] else '无时间戳'
            message += f'\n  - ⚠️ {source_id(key)} · 沿用旧数据 · 上次更新 {last}'
    return message


def normalize(data):
    return data.replace(b'\r\n', b'\n')


def references(html):
    return dict(ASSET.findall(html))


def check_page(path, html, expected):
    for marker in PAGES[path]:
        require(marker in html, f'{path} 页面缺少 {marker}')
    if 'id="passwordForm"' in PAGES[path]:
        require(re.search(r'window\.__ENV__\.PASSWORD\s*=\s*"[a-f0-9]{64}"', html),
                f'{path} 没有加载站点访问配置')
    require(references(html) == references(expected), f'{path} 引用的文件版本与本次提交不一致')


def request(site, path):
    import requests
    started = time.monotonic()
    res = requests.get(site + path, timeout=(5, 15))
    if path in PAGES:
        trace = res.headers.get('CF-Ray', '')
        ray = trace if re.fullmatch(r'[a-fA-F0-9]{8,32}-[A-Z]{3}', trace) else '未提供'
        label = '搜索入口' if path == SEARCH_PATH else path
        note = ' · 触发访问验证' if res.headers.get('cf-mitigated') == 'challenge' else ''
        print(f'{site} · {label} · HTTP {res.status_code} · {(time.monotonic()-started)*1000:.0f} ms · Ray ID {ray}{note}', flush=True)
    require(res.url.startswith(site + '/'), f'{path} 跳转到其他域名')
    if site == SITE and path == '/' and res.status_code == 403:
        raise DomainDenied('正式域名首页 HTTP 403，当前执行环境无法核验访客入口')
    require(res.status_code == 200, f'{path} HTTP {res.status_code}')
    return res.content


def check_asset(site, entry):
    name, version = entry
    data = request(site, '/' + name + version)
    source = (ROOT / name).read_bytes()
    if not name.endswith(('.png', '.apk')):
        data, source = normalize(data), normalize(source)
    require(data == source, f'{name} 线上文件与提交不一致')
    if name.startswith(('css/', 'js/')) and version:
        digest = hashlib.sha256(source).hexdigest()[:10]
        require(version == '?v=' + digest, f'{name} 版本号未更新')


def check_online(site=SITE):
    assets = dict.fromkeys(('js/shares.json', 'service-worker.js', 'manifest.json', 'image/brand.svg',
                            'image/logo.png', 'image/apple-touch-icon.png', 'image/app-192.png',
                            'image/favicon.png', 'image/install-qr.svg'), '')
    for path in PAGES:
        file = 'index.html' if path in ('/', SEARCH_PATH) else path[1:]
        expected = (ROOT / file).read_text(encoding='utf-8')
        actual = request(site, path).decode('utf-8')
        check_page(path, actual, expected)
        if path == '/install.html':
            package = re.search(r'href="/(downloads/LibreTV-[0-9.]+[.]apk)"', expected)
            require(package and package[0] in actual, '安卓下载链接未更新')
            digest = hashlib.sha256((ROOT / package[1]).read_bytes()).hexdigest()
            require(digest in actual, '安装包校验值未更新')
            assets[package[1]] = ''
        assets.update(references(expected))
    require({'js/catalog.json', 'js/navigation.js', 'js/player.js'} <= assets.keys(), '页面缺少必要资源')
    with ThreadPoolExecutor(max_workers=5) as pool:
        list(pool.map(lambda entry: check_asset(site, entry), assets.items()))
    return f'{site} · {len(PAGES)} 个入口、访问配置和 {len(assets)} 个资源文件检查通过'


def wait_for_deploy(wait, check=check_online):
    deadline = time.monotonic() + wait
    previous_error = None
    while True:
        try:
            return check()
        except DomainDenied:
            if previous_error:
                raise previous_error
            raise
        except Exception as exc:
            previous_error = exc
            if time.monotonic() >= deadline:
                raise
            print(f'等待部署或缓存刷新 · {exc}', flush=True)
            time.sleep(min(15, max(0, deadline-time.monotonic())))


def report(message):
    print(message, flush=True)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as summary:
            summary.write('- ' + message + '\n')


def previous_success(key, update=False):
    """只缓存本执行环境亲自核验过的时间，绝不用上一次绿色任务推断域名健康。"""
    folder = os.environ.get('HEALTH_HISTORY')
    if not folder:
        return '暂无记录'
    file = Path(folder) / (key + '.txt')
    if update:
        try:
            file.write_text(datetime.now(UTC).isoformat(timespec='seconds'), encoding='utf-8')
        except OSError:
            print('无法保存本次核验时间', flush=True)
        return
    try:
        return stamp(file.read_text(encoding='utf-8')).isoformat()
    except (OSError, ValueError):
        return '暂无记录'


def deployment(wait, allow_pages=False):
    try:
        result = wait_for_deploy(wait, lambda: check_online(SITE))
    except DomainDenied as exc:
        if not allow_pages:
            raise
        print(f'::warning title=正式域名受限::{exc}', flush=True)
        report(f'⚠️ **正式域名待复查** · {exc} · 上次核验通过 {previous_success("domain")}。'
               '请在访客网络运行 python scripts/check_site.py，并按日志中的 Ray ID 排查。')
    except Exception as exc:
        raise ValueError(f'正式域名 · {exc} · 上次核验通过 {previous_success("domain")}。'
                         '请核对部署提交和域名缓存。') from exc
    else:
        previous_success('domain', update=True)
        if not allow_pages:
            return result
        report('✅ 正式域名 · ' + result)
    # 两个域名分别核验，只有首页拒绝执行器的 403 可以作为警告继续。
    try:
        result = wait_for_deploy(wait, lambda: check_online(PAGES_SITE))
    except Exception as exc:
        raise ValueError(f'Pages 生产部署 · {exc} · 上次核验通过 {previous_success("pages")}。'
                         '请核对 Pages 构建日志和 main 提交。') from exc
    previous_success('pages', update=True)
    return result


def playback_summary(history, now, labels):
    """读取现有每日抽测，只在同一网络环境内比较起播结果。"""
    runs = sorted(history, key=lambda r: stamp(r['time']), reverse=True)
    latest = runs[0]
    samples = latest['samples']
    require(samples and all(samples.values()), '缺少点播样本')
    scope = {'actions': 'GitHub', 'local': '本机'}[latest['scope']]
    checked = stamp(latest['time'])
    fresh = -1 <= (now - checked).total_seconds() / 3600 <= 48
    ok = sum(row['code'] == 'ok' for batch in samples.values() for row in batch)
    count = sum(map(len, samples.values()))
    details = []
    for key, batch in sorted(samples.items()):
        reasons = sorted({labels[row['code']] for row in batch if row['code'] != 'ok'})
        if reasons:
            last = next((stamp(r['time']).isoformat() for r in runs if r['scope'] == latest['scope']
                         and any(v['code'] == 'ok' for v in r['samples'].get(key, []))), '暂无记录')
            details.append(f'  - {source_id(key)} · {"、".join(reasons)} · 同环境最近起播 {last}')
    state = '抽测时间异常，需重新抽测' if not fresh else (f'{len(details)} 个来源待复查' if details else '通过')
    return (f'**点播抽测** · {state} · {scope} · {checked.isoformat()} · {len(samples)} 个来源，'
            f'{count} 次试播中 {ok} 次起播。异常时请在「点播检测」复测或重跑 Playback samples。'
            + ('\n\n<details><summary>展开复查明细</summary>\n\n' + '\n'.join(details) + '\n\n</details>\n' if details else ''))


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--before-publish', choices=INDEX, help='发布前与 HEAD 中同类索引比较')
    mode.add_argument('--local', action='store_true', help='仅检查两个索引')
    parser.add_argument('--wait', default=0, type=int, help='发布后允许的重试时间（秒）')
    parser.add_argument('--allow-pages', action='store_true', help='另查 Pages，正式域名首页 403 时警告')
    parser.add_argument('--samples', action='store_true', help='汇总仓库已有的每日点播抽测')
    args = parser.parse_args()
    now = datetime.now(UTC)
    report(f'检查时间 {now.isoformat(timespec="seconds")}')
    failures = 0
    for kind, path in INDEX.items():
        if args.before_publish and kind != args.before_publish:
            continue
        try:
            previous = None
            if args.before_publish:
                previous = json.loads(subprocess.check_output(['git', 'show', 'HEAD:' + path], cwd=ROOT))
            report(inspect_index(kind, json.loads((ROOT / path).read_bytes()), now, previous))
        except Exception as exc:
            report(f'❌ {path} · {exc}。请对照上次正常索引和采集日志，修复后重跑更新。')
            failures += 1
    if not (args.before_publish or args.local):
        try:
            summary = deployment(args.wait, args.allow_pages)
            label = 'Pages 生产部署' if args.allow_pages else '正式域名'
            report(f'✅ {label} · {summary}')
        except Exception as exc:
            report(f'❌ 线上检查 · {exc}')
            failures += 1
    if args.samples:
        try:
            history = json.loads((ROOT / 'js/source-health.json').read_bytes())
            labels = runpy.run_path(str(ROOT / 'scripts/probe_sources.py'))['LABELS']
            report(playback_summary(history, now, labels))
        except (OSError, ValueError, KeyError, TypeError, IndexError, AttributeError):
            report('⚠️ 点播抽测报告不可用，请复查 js/source-health.json 并重跑 Playback samples。')
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(main())
