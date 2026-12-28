"""Run catalog spot checks outside visitor sessions. Never persist media URLs or credentials."""
import argparse
import asyncio
import json
import re
import runpy
from datetime import datetime, timedelta
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
collector = runpy.run_path(str(ROOT / 'scripts/crawl-catalog.py'))
SITES, CHINA = collector['SITES'], collector['CHINA']
MIRRORS = dict(re.findall(r"^    (\w+): \{\s+api: 'https://[^']+',\s+mirror: '(https://[^']+)'",
                          collector['CONFIG'], re.M))
LABELS = {
    'ok': '起播通过', 'timeout': '超时', 'network': '媒体请求失败', 'detail': '详情请求失败',
    'denied': '访问被拒', 'region': '地区或法律限制', 'missing': '地址失效',
    'decode': '解码失败', 'media': '浏览器播放失败', 'mismatch': '片名、年份或类型不符',
    'episode': '集号或版本待核对', 'short': '时长异常', 'empty': '无可验证详情',
    'unsupported': '无兼容线路', 'invalid': '返回格式异常'
}


def detail(site, **params):
    items, reason = request_list(SITES[site], params)
    if reason != 'empty' and site in MIRRORS:
        return request_list(MIRRORS[site], params)
    return items, reason


def request_list(endpoint, params):
    """Only visit a built-in catalog API. Do not follow redirects to arbitrary hosts."""
    try:
        with requests.get(endpoint, params={'ac': 'videolist', **params}, stream=True,
                          allow_redirects=False, timeout=(4, 8)) as response:
            if response.status_code != 200:
                reason = {403: 'denied', 451: 'region', 404: 'missing', 410: 'missing'}.get(response.status_code)
                return [], reason or 'detail'
            raw = bytearray()
            for chunk in response.iter_content(65536):
                raw.extend(chunk)
                if len(raw) > 4 * 1024 * 1024:
                    return [], 'invalid'
            data = json.loads(raw)
            if not isinstance(data, dict) or not isinstance(data.get('list'), list):
                return [], 'invalid'
            return [x for x in data['list'] if isinstance(x, dict)], 'empty'
    except requests.Timeout:
        return [], 'timeout'
    except requests.RequestException:
        return [], 'detail'
    except (ValueError, UnicodeError):
        return [], 'invalid'


# Reuse the site's exact title matcher, episode parser and HLS decoder in a clean browser.
TRIAL = r"""async ({hit, film, seconds}) => {
    if (!SourceQuality.matches(film, hit) || hit.vod_year!==film.year ||
        mediaKind(hit)!==film.kind || /预告|解说|花絮|抢先版|枪版/.test(hit.vod_remarks)) return {code:'mismatch'};
    const line=pickBestPlaySource(hit);
    let code='unsupported';
    for (const item of [line, ...line.extraLines].slice(0,2)) {
        const nums=item.episodeNumbers || [];
        const n=film.number ? nums.indexOf(film.number) : 0;
        if (film.number ? n<0 || nums.lastIndexOf(film.number)!==n :
            item.episodes.length!==1 || nums[0]>1) { code='episode'; continue; }
        const url=Library.web(item.episodes[n]);
        if (!url || detectMediaType(url)!=='m3u8') continue;
        code='timeout';
        const actual=await probeDecodedResolution(url,seconds>1 ? (seconds+45)*1000 : 10000,null,{
            directOnly:true, verify:true, sample:true, sampleSeconds:seconds, crossOrigin:true,
            prefer4K:true, onFailure:reason=>{code=reason;}
        });
        if (!actual.playing || !actual.decoded) continue;
        const {duration,ms,width,height,stalls}=actual;
        if (!Number.isFinite(duration) || duration<60) {code='short';continue;}
        return {code:'ok',width,height,ms,stalls,duration:Math.round(duration)};
    }
    return {code};
}"""


async def browser_page(browser):
    page = await browser.new_page(service_workers='block')
    origin = 'http://127.0.0.1:18091/'
    await page.route(origin, lambda route: route.fulfill(content_type='text/html', body=
                     '<meta name="referrer" content="no-referrer"><title>Playback check</title>'))
    await page.goto(origin)
    # Disallow navigation, cross-origin scripts, local media and non-HTTPS subrequests.
    async def media_only(route):
        req = route.request
        permitted = req.resource_type in ('xhr', 'fetch', 'media') and await page.evaluate(
            'url => Boolean(Library.web(url))', req.url)
        if permitted:
            await route.continue_()
        else:
            await route.abort()

    await page.evaluate("localStorage.setItem('viewingHistory','[]')")
    for path in ['js/config.js', 'js/library.js', 'js/search.js', 'js/api.js', 'js/quality.js',
                 'js/source-quality.js', 'libs/hls.min.js']:
        await page.add_script_tag(path=str(ROOT / path))
    if not await page.evaluate('Hls.isSupported() && !!document.createElement("video").canPlayType(\'video/mp4; codecs="avc1.42E01E"\')'):
        raise RuntimeError('当前浏览器无法测试 HLS/H.264')
    await page.unroute(origin)
    await page.route('**/*', media_only)
    return page


async def check(page, site, film, item_id, seconds=0.8):
    items, reason = await asyncio.to_thread(detail, site, ids=item_id)
    for item in items:
        if str(item.get('vod_id')) != item_id:
            continue
        row = collector['extract'](item, site)
        if not row:
            return {'code': 'unsupported'}
        hit = {k: str(item.get(k) or '') for k in ('vod_play_url', 'vod_play_from', 'vod_play_note')}
        hit.update(source_code=site, vod_id=row[0], vod_name=row[1], vod_year=row[2],
                   type_name=row[4], vod_remarks=row[6])
        return await page.evaluate(TRIAL, dict(hit=hit, film=film, seconds=seconds))
    return {'code': 'mismatch' if items else reason}


HISTORY = ROOT / 'js/source-health.json'


def catalog():
    data = json.loads((ROOT / 'js/catalog.json').read_text(encoding='utf8'))
    sources = {key: rows for key, rows in data.items() if key != '_meta'}
    if not sources or not sources.keys() <= SITES.keys():
        raise ValueError('目录中的来源缺少 HTTPS 接口')
    return sources


def day_of(run):
    return datetime.fromisoformat(run['time']).astimezone(CHINA).date()


def plan(index, history, day):
    """One rotating sample and at most one previous failure per source."""
    jobs = []
    for i, (key, rows) in enumerate(sorted(index.items())):
        recent = [run['samples'][key] for run in history
                  if 0 < (day - day_of(run)).days <= 7 and key in run['samples']]
        seen = {r['id'] for batch in recent for r in batch}
        choices = [r for r in rows if r[3] in ('电影', '剧集') and not re.search('预告|解说|花絮|抢先|枪版', r[6])]
        if not choices:
            continue
        fresh = [r for r in choices if r[0] not in seen] or choices
        kind = ('电影', '剧集')[(day.toordinal() + i) % 2]
        pool = [r for r in fresh if r[3] == kind] or fresh
        chosen = pool[(day.toordinal() + 37 * i) % len(pool)]
        jobs.append((key, chosen))
        if recent and recent[-1][0]['code'] != 'ok':
            prior = next((r for r in choices if r[0] == recent[-1][0]['id']), None)
            if prior and prior[0] != chosen[0]:
                jobs.append((key, prior))
    return jobs


def target(row):
    title = row[1]
    if row[4] == '4K电影':
        title = re.sub(r'\s*(?:【4K】|\[4K\]|（4K）|\(4K\)|4K)\s*$', '', title, flags=re.I) or title
    return dict(title=title, year=row[2], kind=row[3], number=2 if row[3] == '剧集' else 0)


async def run_checks(jobs):
    from playwright.async_api import async_playwright
    batches = {}
    for key, row in jobs:
        batches.setdefault(key, []).append(row)
    results = {}
    async with async_playwright() as client:
        browser = await client.chromium.launch(channel='chrome', headless=True)
        try:
            queue = iter(batches.items())

            async def worker():
                page = await browser_page(browser)
                for key, rows in queue:
                    results[key] = []
                    for row in rows:
                        if results[key]:
                            await asyncio.sleep(1)
                        result = await check(page, key, target(row), row[0])
                        results[key].append(dict(id=row[0], **result))
                        print(key, len(results[key]), LABELS[result['code']], result.get('ms', ''), flush=True)

            await asyncio.gather(worker(), worker())
        finally:
            await browser.close()
    return results


def validate(run, index, now):
    """The publishing job accepts only catalog IDs, enumerated statuses and bounded integers."""
    if set(run) != {'time', 'scope', 'samples'} or run['scope'] not in ('local', 'actions'):
        raise ValueError('抽查来源异常')
    ts = datetime.fromisoformat(run['time'])
    if (ts.tzinfo != CHINA or ts.isoformat(timespec='seconds') != run['time']
            or abs(now-ts) > timedelta(hours=3)):
        raise ValueError('抽查时间异常')
    samples = run['samples']
    if set(samples) != set(index):
        raise ValueError('抽查缺少片库来源')
    limits = dict(ms=60000, width=16384, height=16384, duration=86400, stalls=1000)
    for key, rows in samples.items():
        ids = {row[0] for row in index[key]}
        if not 1 <= len(rows) <= 2 or len({r['id'] for r in rows}) != len(rows):
            raise ValueError('抽查条数异常')
        for row in rows:
            if row['id'] not in ids or row['code'] not in LABELS:
                raise ValueError('样本编号或结果异常')
            fields = limits if row['code'] == 'ok' else {}
            if set(row) != {'id', 'code', *fields}:
                raise ValueError('抽查字段异常')
            for field, maximum in fields.items():
                minimum = 0 if field in ('ms', 'stalls') else 1
                if type(row[field]) is not int or not minimum <= row[field] <= maximum:
                    raise ValueError('实测数据异常')


def merge(history, run):
    day = day_of(run)
    return [r for r in history if 0 < (day - day_of(r)).days < 7] + [run]


def report(run):
    import math
    import statistics
    samples = run['samples']
    rows = [v for batch in samples.values() for v in batch]
    ms = sorted(r['ms'] for r in rows if r['code'] == 'ok')
    lines = ['## 每日点播抽查 · '+run['time'][:10],
             f'{len(samples)} 个来源，{len(rows)} 次试播，{len(ms)} 次成功。网络环境仅代表本次抽查。']
    if ms:
        lines.append(f'媒体首帧中位数 {statistics.median(ms):.0f} ms，P95 {ms[math.ceil(.95*len(ms))-1]} ms。')
    lines.extend(['', '| 来源 | 轮换样本 | 上次失败复查 |', '| --- | --- | --- |'])
    for key, batch in sorted(samples.items()):
        values = [f"{v['width']}×{v['height']} · {v['ms']} ms" if v['code'] == 'ok' else LABELS[v['code']] for v in batch]
        lines.append(f"| {key} | {values[0]} | {values[1] if len(values)>1 else '—'} |")
    return '\n'.join(lines)+'\n'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--probe', type=Path, help='Run Chrome and write a single report outside the site')
    group.add_argument('--publish', type=Path, help='Validate a report and update the seven-day history')
    parser.add_argument('--actions', action='store_true')
    parser.add_argument('--summary', type=Path)
    args = parser.parse_args()
    now = datetime.now(CHINA)
    index = catalog()
    history = json.loads(HISTORY.read_text(encoding='utf8')) if HISTORY.exists() else []
    scope = 'actions' if args.actions else 'local'
    if args.probe:
        jobs = plan(index, history, now.date())
        samples = asyncio.run(run_checks(jobs))
        run = dict(time=now.isoformat(timespec='seconds'), scope=scope, samples=samples)
        validate(run, index, now)
        args.probe.write_text(json.dumps(run, sort_keys=True), encoding='utf8')
        if args.summary:
            with args.summary.open('a', encoding='utf8') as out:
                out.write(report(run))
    else:
        run = json.loads(args.publish.read_text(encoding='utf8'))
        validate(run, index, now)
        if scope != run['scope'] or history and run['time'] <= history[-1]['time']:
            raise ValueError('报告环境或时间与本次发布不符')
        if not any(v['code']=='ok' for batch in run['samples'].values() for v in batch):
            print('没有起播成功的样本，保留上次报告')
            return
        HISTORY.write_text(json.dumps(merge(history, run), sort_keys=True, separators=(',', ':'))+'\n',
                           encoding='utf8', newline='\n')


if __name__ == '__main__':
    main()
