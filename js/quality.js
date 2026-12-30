// 首页测画质和直播共用按需加载的解码器，播放页已通过 script 加载。
async function loadHlsLibrary() {
    if (!window.Hls) await Library.loadScript('libs/hls.min.js?v=1.7.5');
    return window.Hls;
}

// 点播和直播共用。菜单来自 HLS 清单，当前分辨率只读取视频解码尺寸。
function formatVideoResolution(width, height) {
    if (!width || !height) return '';
    const label = width >= 7680 && height >= 4320 ? '8K' :
        width >= 3840 && height >= 2160 ? '4K' : '';
    return (label ? label + ' · ' : '') + width + '×' + height;
}

// 部分 WebKit 在 playing 时返回渲染区域大小。只用媒体元数据和视频自身
// 的 resize 事件刷新已知尺寸，避免全屏、暂停或恢复播放改写画质。
const intrinsicSizes=new WeakMap();
function decodedVideoSize(video,event) {
    if (!video) return {};
    if (event?.type==='emptied') {
        intrinsicSizes.delete(video);
        return {};
    }
    if (event?.type==='loadedmetadata' || event?.type==='resize') {
        if (video.videoWidth && video.videoHeight) {
            intrinsicSizes.set(video,{width:video.videoWidth,height:video.videoHeight});
        } else intrinsicSizes.delete(video);
    }
    return intrinsicSizes.get(video) || {width:video.videoWidth,height:video.videoHeight};
}

function isUHD(level) {
    return level?.width>=3840 && level.height>=2160;
}

// 手动锁定的画质始终优先。省流量模式下不额外下载高码率分片。
function prefer4K() {
    if (globalThis.navigator?.connection?.saveData) return false;
    try {
        const height=Number(localStorage.getItem('preferredQualityHeight'));
        return !(height>0 && height<2160) && localStorage.getItem('prefer4K')!=='false';
    } catch { return true; }
}

// 只显示轨道或清单实际给出的格式，不从影片标题推断 HDR。
function videoFormat(level,codec='') {
    const raw=String(level?.videoCodec || level?.attrs?.CODECS || codec);
    const encoding=/\b(?:hvc1|hev1|dvhe|dvh1|hevc)\b/i.test(raw)?'HEVC':
        /\b(?:avc1|avc3|avc)\b/i.test(raw)?'H.264':/\bav01\b/i.test(raw)?'AV1':
        /\bvp0?9\b/i.test(raw)?'VP9':'';
    const range=level?.attrs?.['VIDEO-RANGE'] || level?.videoRange;
    const hdr=range==='PQ' || range==='HLG';
    return {encoding,hdr,range:hdr?'HDR '+range:level?.attrs?.['VIDEO-RANGE']==='SDR'?'SDR':''};
}
function streamFormat(level,codec) {
    const {encoding,range}=videoFormat(level,codec);
    return [encoding,range].filter(Boolean).join(' · ');
}
function needsCompatibility(level,codec) {
    const {encoding,hdr}=videoFormat(level,codec);
    return hdr || ['HEVC','AV1','VP9'].includes(encoding);
}
function compatibleLevel(levels) {
    let best=-1;
    for (const [index,level] of levels.entries()) {
        const {encoding,hdr}=videoFormat(level);
        if (hdr || encoding!=='H.264') continue;
        // 优先 1080p 以内的最高档，降低发生解码错误后再次超载的概率。
        const score=v=>v.height>1080 ? -v.height : v.height||0;
        if (best<0 || score(level)>score(levels[best])) best=index;
    }
    return best;
}

function preferredUHDLevel(levels) {
    // 优先 2160p，若只有更高规格则取其中最接近的档位。
    const sdrDisplay=globalThis.matchMedia?.('(dynamic-range: standard)').matches &&
        !globalThis.matchMedia?.('(dynamic-range: high)').matches;
    const preferSDR=sdrDisplay && levels.some(level=>!videoFormat(level).hdr);
    return levels.map((level,index)=>({level,index}))
        .filter(({level})=>isUHD(level) && (!preferSDR || !videoFormat(level).hdr))
        .sort((a,b)=>a.level.height-b.level.height || b.level.bitrate-a.level.bitrate)[0]?.index;
}

// 根据 URL 和服务器声明的 MIME 类型判断媒体格式。URL 可能带查询参数，
// 也可能没有扩展名，因此先看 MIME，再回退到路径后缀。
function detectMediaType(url = '', contentType = '') {
    const mime = String(contentType || '').split(';', 1)[0].trim().toLowerCase();
    if (mime.includes('mpegurl') || mime.includes('vnd.apple.mpegurl') || mime === 'application/x-mpegurl') return 'm3u8';
    if (mime === 'video/x-flv' || mime === 'video/flv') return 'flv';
    if (mime === 'video/mp4' || mime === 'audio/mp4') return 'mp4';
    if (mime === 'video/webm' || mime === 'audio/webm') return 'webm';
    let path = String(url || '').split('#', 1)[0].split('?', 1)[0].toLowerCase();
    try { path = new URL(path, window.location.href).pathname.toLowerCase(); } catch {}
    if (/\.m3u8$/.test(path)) return 'm3u8';
    if (/\.flv$/.test(path)) return 'flv';
    if (/\.(?:mp4|m4v)$/.test(path)) return 'mp4';
    if (/\.webm$/.test(path)) return 'webm';
    return '';
}

function bindVideoQuality(video, hls, prefix, storageKey, requestedSize, root) {
    const field=suffix=>root ? root.querySelector('#'+prefix+suffix) : document.getElementById(prefix+suffix);
    const status = field('Resolution');
    const control = field('Control');
    const select = field('Select');
    const update = event => {
        const {width,height}=decodedVideoSize(video,event);
        const size=video.readyState>=2 && formatVideoResolution(width,height);
        status.textContent=size ? '实测 '+size : '';
    };
    status.textContent = '';
    control.style.display = 'none';
    select.replaceChildren(new Option('自动', '-1'));
    video.addEventListener('loadedmetadata', update);
    video.addEventListener('loadeddata', update);
    video.addEventListener('resize', update);
    video.addEventListener('playing', update);
    video.addEventListener('emptied', update);
    update();

    function setup() {
        const uhd=(prefix==='quality' || prefix==='drive') && requestedSize!=='auto' && prefer4K()
            ? preferredUHDLevel(hls.levels) : undefined;
        select.replaceChildren(new Option(uhd!=null?'自动 · 优先 4K':'自动', '-1'));
        select.onchange = null;
        control.style.display = 'none';
        const levels = hls.levels.map((level, index) => ({
            index, width: level.width || 0, height: level.height || 0, bitrate: level.bitrate || 0
        })).sort((a, b) => b.height - a.height || b.bitrate - a.bitrate);

        if (levels.length < 2) return;
        let preference;
        try { preference = localStorage.getItem(storageKey); } catch {}
        for (const level of levels) {
            const { index, width, height, bitrate } = level;
            const rate = bitrate ? (bitrate / 1e6).toFixed(1) + ' Mbps' : '';
            let label = formatVideoResolution(width,height) || (height ? height+'P' : '');
            if (label) label='标称 '+label;
            const format=streamFormat(hls.levels[index]);
            if (format) label=[label,format].filter(Boolean).join(' · ');
            if (label && levels.some(other => other !== level && other.width===width && other.height === height)) {
                label += ' · ' + (rate || '#' + (index + 1));
            }
            select.add(new Option(label || rate || '线路 ' + (index + 1), String(index)));
        }
        control.style.display = 'flex';
        const desired = Number(preference);
        const requested = levels.find(l => requestedSize === l.width + 'x' + l.height);
        const saved = requested || (requestedSize!=='auto' && desired > 0 && levels.find(l => l.height && l.height <= desired));
        if (saved) {
            select.value = String(saved.index);
            hls.startLevel = saved.index;
            hls.loadLevel = saved.index;
        } else if (uhd!=null) {
            // 只设置首档，后续允许 HLS 根据实际下载速度降档。
            hls.startLevel=uhd;
        } else if (prefix==='live' && !preference && !globalThis.navigator?.connection?.saveData) {
            const initial=preferredUHDLevel(hls.levels);
            if (initial!=null) hls.startLevel=initial;
        }
        select.onchange = () => {
            const i = Number(select.value);
            if (i !== -1 && !hls.levels[i]) return;
            hls.currentLevel = i;
            try { localStorage.setItem(storageKey, String(hls.levels[i]?.height || 'auto')); } catch {}
        };
    }
    if (hls) hls.on(Hls.Events.MANIFEST_PARSED, setup);
    return () => {
        video.removeEventListener('loadedmetadata', update);
        video.removeEventListener('loadeddata', update);
        video.removeEventListener('resize', update);
        video.removeEventListener('playing', update);
        video.removeEventListener('emptied', update);
        intrinsicSizes.delete(video);
        if (hls) hls.off(Hls.Events.MANIFEST_PARSED, setup);
        select.onchange = null;
        control.style.display = 'none';
        status.textContent = '';
    };
}

function qualityProbeLabel({ width = 0, height = 0, ms = 0 } = {}) {
    const resolution = width && height
        ? width + '×' + height + (width >= 7680 && height >= 4320 ? ' · 8K' : width >= 3840 && height >= 2160 ? ' · 4K' : '')
        : height ? height + 'P' : '分辨率未知';
    return resolution + ' · ' + ms + 'ms';
}

// 单档 HLS 的清单常把实际 1080P 写成 608P，直接检查解码尺寸。
function probeDecodedResolutionOnce(url, timeoutMs, useHls, signal, proxy, options = {}) {
    return new Promise(resolve => {
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.preload = options.verify || options.allLevels ? 'auto' : 'metadata';
        if (options.crossOrigin) video.crossOrigin = 'anonymous';
        const events = ['loadedmetadata', 'loadeddata', 'resize'];
        if (options.sample) events.push('timeupdate','playing','waiting');
        const started = options.sample || options.prefer4K ? performance.now() : 0;
        let firstFrame, firstTime, stalls = 0;
        let hls,tryingUHD=false;
        let finished = false;
        const finish = dimensions => {
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            signal?.removeEventListener('abort', cancel);
            for (const event of events) video.removeEventListener(event, check);
            video.onerror = null;
            hls?.destroy();
            video.pause();
            video.removeAttribute('src');
            video.load();
            resolve(dimensions);
        };
        const cancel = () => finish(tryingUHD ? {retryAuto:true} : null);
        const fail = reason => {
            options.onFailure?.(reason);
            cancel();
        };
        const check = event => {
            if (options.sample && event?.type === 'waiting' && firstFrame != null) stalls++;
            const {width,height}=decodedVideoSize(video,event);
            if (width && height && (!(options.verify || options.allLevels) || video.readyState>=2)) {
                const dimensions = { width, height, decoded: true };
                if (options.verify) dimensions.duration = video.duration;
                if (options.sample) {
                    if (hls && options.startPosition>0 && video.currentTime<options.startPosition-0.5) return;
                    firstFrame ??= Math.round(performance.now() - started);
                    firstTime ??= video.currentTime;
                    if (video.paused || video.currentTime - firstTime < (options.sampleSeconds || 0.8)) return;
                    Object.assign(dimensions, {ms:firstFrame, stalls, playing:true});
                }
                finish(dimensions);
            }
        };
        const timeout = () => fail('timeout');
        let timer = setTimeout(timeout, timeoutMs);
        signal?.addEventListener('abort', cancel, { once: true });
        for (const event of events) video.addEventListener(event, check);
        video.onerror = () => fail(video.error?.code===3 ? 'decode' : 'media');
        try {
            const Hls = window.Hls;
            if (useHls && Hls?.isSupported?.()) {
                const config = { autoStartLoad: false, maxBufferLength: 2, maxMaxBufferLength: 4,
                    lowLatencyMode: false, testBandwidth: false, startLevel:-1 };
                if (options.loader) config.loader = options.loader;
                // Pages 将子清单与分片重写到 /proxy/，只给本站代理路径补上鉴权。
                if (proxy) config.xhrSetup = async (xhr, target) => {
                    const child = new URL(target, location.href);
                    if (child.origin === location.origin && child.pathname.startsWith('/proxy/') && !child.searchParams.has('auth')) {
                        xhr.open('GET', await window.ProxyAuth.addAuthToProxyUrl(child.href), true);
                    }
                };
                hls = new Hls(config);
                hls.on(Hls.Events.ERROR, (_, data) => {
                    if (!data?.fatal) return;
                    const code=data.response?.code;
                    fail(code===451 ? 'region' : code===403 ? 'denied' : code===404 || code===410 ? 'missing'
                        : data.type==='mediaError' ? 'decode' : /timeout/i.test(data.details) ? 'timeout' : 'network');
                });
                if (options.live) hls.on(Hls.Events.LEVEL_LOADED, (_,data) => {
                    if (data?.details?.live===false) finish(null);
                });
                hls.on(Hls.Events.MANIFEST_PARSED, () => {
                    const levels = hls.levels.filter(l => l.width && l.height)
                        .map(({width,height})=>({width,height})).sort((a,b)=>b.height-a.height||b.width-a.width);
                    if (!options.verify && hls.levels.length > 1 && levels.length) {
                        return finish(options.allLevels ? {...levels[0], levels} : levels[0]);
                    }
                    const target = options.target;
                    if (target && hls.levels.length > 1 && levels.length) {
                        const index = hls.levels.findIndex(l => l.width === target.width && l.height === target.height);
                        if (index < 0) return cancel();
                        hls.startLevel = index;
                        hls.loadLevel = index;
                    } else if (!target && options.prefer4K && hls.levels.length>1) {
                        const index=preferredUHDLevel(hls.levels);
                        if (index!=null) {
                            // 试播时锁定目标档，最终只认可解码出来的宽高。失败则留出自动档的重试时间。
                            tryingUHD=true;
                            options.onUHD?.();
                            clearTimeout(timer);
                            timer=setTimeout(timeout,Math.max(1,timeoutMs*0.65-(performance.now()-started)));
                            hls.startLevel=index;
                            hls.loadLevel=index;
                        }
                    }
                    // 换线时验证续播所在的分片，避免片头能播、续播处却已失效。
                    hls.startLoad(options.startPosition>0 ? options.startPosition : -1);
                    video.play().catch(() => {});
                });
                hls.attachMedia(video);
                hls.loadSource(url);
            } else {
                video.src = url;
                video.load();
                if (options.sample) video.play().catch(cancel);
            }
        } catch { cancel(); }
    });
}

async function probeDecodedResolution(url, timeoutMs = 8500, signal, options = {}) {
    const hls = detectMediaType(url) === 'm3u8';
    const unknown = { width: 0, height: 0 };
    if (signal?.aborted) return unknown;
    if (hls && !window.Hls) {
        try { await loadHlsLibrary(); } catch {}
    }
    const canRetry = hls && !options.directOnly && window.ProxyAuth?.proxifyUrl;
    const started = performance.now();
    if (signal?.aborted) return unknown;
    const budget=canRetry ? timeoutMs*0.65 : timeoutMs;
    let direct = await probeDecodedResolutionOnce(url,budget,hls,signal,false,options);
    if (direct?.retryAuto) {
        const left=budget-(performance.now()-started);
        if (signal?.aborted || left<=0) return unknown;
        direct=await probeDecodedResolutionOnce(url,left,hls,signal,false,{...options,prefer4K:false});
    }
    if (direct || signal?.aborted || !canRetry) return direct || unknown;
    try {
        const proxied = await window.ProxyAuth.proxifyUrl(url);
        const remaining = timeoutMs - (performance.now() - started);
        if (proxied && proxied !== url && remaining > 0 && !signal?.aborted) {
            return await probeDecodedResolutionOnce(proxied, remaining, true, signal, true, options) || unknown;
        }
    } catch {}
    return unknown;
}
