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
