// 馆方元数据中的公开下载节点。部分地区自动分配的镜像带宽不足以连续播放蓝光。
const mirrors = new Map([
    ['Night.Of.The.Living.Dead_1080p', 'dn801208'],
    ['detour.-1945.1080p.-blu-ray.-remux.-avc.-lpcm.-1.0-fgt', 'dn800305'],
    ['the-bat-1959-bd-mkv', 'dn801203'],
    ['a.-star.is.-born.-1937.-bluray.-1080p.-dts-hd-2.0.x-264-grym', 'dn800202'],
    ['his.-girl.-friday.-1940.1080p.i-nternal.-blu-ray.x-264-moovee-no-criterion-splash', 'dn600202']
]);

// 只供已鉴权的代理使用。原片不经过文本解析、KV 缓存或整文件缓冲。
export function isArchiveStream(target) {
    try {
        const url = new URL(target);
        return url.origin === 'https://archive.org' && !url.username && !url.password && !url.search &&
            !url.hash && !/%2f|%5c/i.test(url.pathname) &&
            /^\/download\/[\w.-]+\/[^/]+\.(?:m2ts|mkv)$/i.test(url.pathname);
    } catch { return false; }
}

export async function archiveRange(target, range, signal, request = fetch) {
    if (!isArchiveStream(target)) return new Response(null, { status: 400 });
    const match = /^bytes=(\d+)-(\d*)$/i.exec(range || '');
    const start = Number(match?.[1]);
    const end = Math.min(match?.[2] ? Number(match[2]) : Infinity, start + 32 * 1024 * 1024 - 1);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end) {
        return new Response(null, { status: 416 });
    }
    const canonical = new URL(target);
    const mirror = mirrors.get(canonical.pathname.split('/')[2]);
    if (mirror) {
        const preferred = new URL('https://' + mirror + '.us.archive.org/0/items/' + canonical.pathname.slice('/download/'.length));
        try {
            const response = await readRange(preferred, start, end, signal, request);
            if (response.status === 206) return response;
        } catch (error) {
            if (signal?.aborted) throw error;
        }
    }
    return readRange(canonical, start, end, signal, request);
}

async function readRange(url, start, end, signal, request) {
    for (let hop = 0; hop < 4; hop++) {
        const upstream = await request(url.href, {
            headers: { Range: 'bytes=' + start + '-' + end, 'Accept-Encoding': 'identity' },
            redirect: 'manual', signal
        });
        if ([301,302,303,307,308].includes(upstream.status) && upstream.headers.has('location')) {
            await upstream.body?.cancel();
            url = new URL(upstream.headers.get('location'), url);
            if (url.protocol !== 'https:' || !url.hostname.endsWith('.archive.org') || url.port ||
                url.username || url.password) break;
            continue;
        }
        const contentRange = upstream.headers.get('content-range') || '';
        const values = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(contentRange);
        if (upstream.status !== 206 || !values || Number(values[1]) !== start ||
            Number(values[2]) > end || Number(values[2]) < start || Number(values[2]) >= Number(values[3])) {
            await upstream.body?.cancel();
            return new Response(null, { status: upstream.status === 416 ? 416 : 502 });
        }
        return new Response(upstream.body, { status: 206, headers: {
            'Content-Range': contentRange, 'Accept-Ranges': 'bytes',
            'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, no-store'
        } });
    }
    return new Response(null, { status: 502 });
}
