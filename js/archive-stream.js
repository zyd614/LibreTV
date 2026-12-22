// 馆方元数据中的公开下载节点。部分地区自动分配的镜像带宽不足以连续播放蓝光。
const mirrors = new Map([
    ['Night.Of.The.Living.Dead_1080p', 'dn801208/0'],
    ['detour.-1945.1080p.-blu-ray.-remux.-avc.-lpcm.-1.0-fgt', 'dn800305/0'],
    ['the-bat-1959-bd-mkv', 'dn801203/0'],
    ['a.-star.is.-born.-1937.-bluray.-1080p.-dts-hd-2.0.x-264-grym', 'dn800202/0'],
    ['his.-girl.-friday.-1940.1080p.i-nternal.-blu-ray.x-264-moovee-no-criterion-splash', 'dn600202/0'],
    ['charade-1963-4k-uhd-rip', 'ia801009/25'],
    ['the-general-1926-remux-2160p-dts-hd-ma-51-hevc', 'ia801005/34'],
    ['submarine-1928-remux-2160-p-flac-2.0-hevc-vhs', 'dn800308/0'],
    ['the-cabinet-of-dr-caligari-1920-bluray-2160p-dts-hd-ma-2.0-x265-gazprom', 'dn600308/0'],
    ['scarlet-street-1945-4-k-uhd-rip', 'ia800709/2'],
    ['notld-4k-uhd-remux', 'ia800407/6'],
    ['his-girl-friday-1940-4-k-uhd-rip', 'ia803208/23'],
    ['the-scarlet-lady-1928-bluray-2160p-dts-hd-ma-2.0-h265-gazprom', 'dn800300/0'],
    ['the-general-1926-remux-1080p-dts-hd-ma-51-x264', 'ia800608/20'],
    ['the-bat-1926-remux-1080p-flac-2.0-avc', 'dn801208/0'],
    ['faust-1926-remux-1080p-flac-2.0-x264', 'ia600109/35'],
    ['dr-mabuse-the-gambler-1922-remux-1080p-pcm-2.0-x264', 'dn801202/0'],
    ['the-big-combo-pnm', 'dn600301/0'],
    ['one-eyed.-jacks.-1961.-remastered.-1080p.-blu-ray.x-264-depth', 'dn801209/0'],
    ['the.-outlaw.-1943.1080p.-blu-ray.x-264-sadpanda', 'dn600301/0'],
    ['carnival-of-souls-pnm', 'dn800301/0'],
    ['the-last-man-on-earth-hd-bluray-remux', 'dn601200/0'],
    ['the-circus-1928-remastered-bluray-1080p-flac-1.0-x264-sinners', 'ia800805/4'],
    ['the-last-laugh-1924-bluray-1080p-flac-2.0-x264-usury', 'ia800900/23'],
    ['l-argent-1928-remux-1080-p-flac-2.0-avc-ptp', 'dn800207/0']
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
        const [host, volume] = mirror.split('/');
        const preferred = new URL('https://' + host + '.us.archive.org/' + volume + '/items/' + canonical.pathname.slice('/download/'.length));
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
