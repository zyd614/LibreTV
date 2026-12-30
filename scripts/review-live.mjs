// 只检查内置频道的 HLS 清单。执行器不跟随重定向，也不下载媒体分片。
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const { channels, parseLiveManifest, currentWindow, advances } = vm.runInNewContext(
    readFileSync(new URL('../js/live.js', import.meta.url), 'utf8')
);
export const samples = [
    ['浙江卫视', 'ali-xwl.cztv.com'],
    ['深圳卫视', 'livepull-tcyzb.sztv.com.cn'],
    ['France 24 英语', 'live.france24.com']
];

const wait = ms => new Promise(done => setTimeout(done, ms));

async function read(url, host, request) {
    if (url.origin !== 'https://' + host || url.username || url.password || !/\.m3u8$/i.test(url.pathname)) {
        throw new Error('非指定清单地址');
    }
    const response = await request(url, {
        redirect: 'manual', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(6000)
    });
    if (response.status !== 200) {
        await response.body?.cancel();
        throw new Error('HTTP ' + response.status);
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
        size += chunk.length;
        if (size > 256 * 1024) throw new Error('清单过大');
        chunks.push(chunk);
    }
    const text = Buffer.concat(chunks).toString('utf8').trim();
    if (!/^#EXTM3U\s/.test(text)) throw new Error('清单格式异常');
    const info = parseLiveManifest(text);
    if (info.endList || info.vod) throw new Error('清单已结束或为点播');
    if (!info.isMaster && (!info.lastSegment || !text.includes('#EXTINF:'))) throw new Error('缺少分片信息');
    return info;
}

export async function probe([name, host], request = fetch, pause = wait) {
    const channel = channels.find(c => c.name === name);
    if (!channel?.url) throw new Error('内置线路已变更');
    let url = new URL(channel.url);
    let first = await read(url, host, request);
    if (first.isMaster && first.variant) {
        url = new URL(first.variant, url);
        first = await read(url, host, request);
    }
    if (first.isMaster) throw new Error('缺少媒体清单');
    if (!currentWindow(first, channel)) throw new Error('节目时间过期或无法确认');
    await pause(Math.min(15000, Math.max(4000, first.targetDuration * 1600)));
    const next = await read(url, host, request);
    if (next.isMaster || !advances(first, next, channel)) throw new Error('未观察到清单推进');
}

export async function review(history, request, pause) {
    return Promise.all(samples.map(async sample => {
        const [name] = sample;
        const last = history[name];
        const previous = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(last) ? last : '暂无记录';
        try {
            await probe(sample, request, pause);
            history[name] = new Date().toISOString();
            return `- ✅ ${name} · 清单推进 · ${history[name]}`;
        } catch (error) {
            // 网络异常可能包含带签名的地址。只输出由本脚本生成的检查说明。
            const reason = error.name === 'TimeoutError' ? '请求超时' :
                /^(HTTP \d{3}|[\u4e00-\u9fa5]+)$/.test(error.message) ? error.message : '请求失败';
            return `- ⚠️ ${name} · 待复查 · ${reason} · 上次清单推进 ${previous}`;
        }
    }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const path = process.env.HEALTH_HISTORY && resolve(process.env.HEALTH_HISTORY, 'live.json');
    let history = {};
    if (path) {
        try {
            const saved = JSON.parse(readFileSync(path, 'utf8'));
            if (saved && typeof saved === 'object' && !Array.isArray(saved)) history = saved;
        } catch { /* 首次执行或缓存失效 */ }
    }
    const rows = await review(history);
    const report = ['### 直播复查', ...rows, '',
        '仅核对清单，未验证画面或节目内容。异常时在直播页复测该频道并试用其他线路。', ''].join('\n');
    console.log(report);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
    if (path) {
        try { writeFileSync(path, JSON.stringify(history)); }
        catch { console.warn('直播复查时间未写入缓存。'); }
    }
}
