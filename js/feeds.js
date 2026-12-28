const Feeds = (() => {
    const { web, plain, read, save } = Library;
    const cached = read('mediaFeeds', []);
    const feeds = Array.isArray(cached) ? cached.filter(f => f?.id && Array.isArray(f.vod) && (!f.url || web(f.url))) : [];
    const live = [];
    const presets=[
        ['中国频道','countries/cn'], ['中文频道','languages/zho'],
        ['新闻频道','categories/news'], ['全球频道','index']
    ].map(([name,path])=>({name,url:'https://iptv-org.github.io/iptv/'+path+'.m3u'}));
    const preset=url=>presets.find(p=>p.url===url);
    const names={
        AnhuiTV:'安徽卫视（待核实）',GuangdongTVAmerica:'大湾区卫视',BaichengTV:'白城新闻综合',ChangshaNewsChannel:'长沙新闻综合',
        GuangdongSatelliteTV:'广东卫视',GuizhouTV:'贵州卫视',HebeiTV:'河北卫视',
        JingmenComprehensiveNewsChannel:'荆门新闻综合',ShenzhenSatelliteTV:'深圳卫视',
        YunnanSatelliteTV:'云南卫视',ZhejiangInternationalChannel:'浙江国际',
        CCTV4America:'CCTV-4 中文国际（美洲）',CCTV4Europe:'CCTV-4 中文国际（欧洲）',
        CCTVPlus1:'CCTV+ 现场',CCTVPlus2:'CCTV+ 现场二路',CCTV6:'CCTV-6 电影',CCTV9:'CCTV-9 纪录',
        DragonTVInternational:'东方卫视国际',BeautifulLifeTV:'人间卫视',LotusTV:'澳门莲花',
        TTVNews:'台视新闻',RTHKTV31:'港台电视31',RTHKTV32:'港台电视32',RTHKTV33:'港台电视33',
        TDMMacauSatellite:'澳视卫星',DaAi1:'大爱一台',DaAi2:'大爱二台',HakkaTV:'客家电视'
    };
    const added = new Set();
    const builtins = new Set(Object.values(API_SITES).flatMap(cmsAddresses));
    const keyFor = text => {
        let n = 2166136261;
        for (const c of text) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
        return 'feed_' + (n >>> 0).toString(36);
    };
    function playlist(text, base = '', epg = '') {
        const curated=!!preset(base);
        const stream=/^#EXT-X-(?:TARGETDURATION|STREAM-INF|MEDIA-SEQUENCE):/mi.test(text);
        if (curated && (stream || !/^#EXTM3U\b/i.test(text.trimStart()))) throw new Error('频道订阅内容无效');
        if (stream) {
            const url = web(base);
            if (!url) throw new Error('单频道请填写在线的播放地址');
            return [{ name: new URL(url).hostname, group: '订阅', url }];
        }
        const channels = [], seen = new Set();
        let special=false;
        let next = null, group = '';
        for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
            const v = line.trim();
            if (!v) continue;
            const attr = name => plain(v.match(new RegExp(name + '\\s*=\\s*"([^"]*)"', 'i'))?.[1]);
            if (/^#EXTM3U/i.test(v)) {
                if (!curated) epg ||= web(v.match(/(?:x-tvg-url|url-tvg)="([^"]+)"/i)?.[1], base || undefined);
            } else if (/^#EXTINF:/i.test(v)) {
                special=false;
                next = { name: plain(v.slice(v.lastIndexOf(',') + 1)) || attr('tvg-name'),
                    group: attr('group-title') || group || '未分组', tvg: attr('tvg-id') };
            } else if (/^#(?:EXTVLCOPT|KODIPROP|EXTHTTP):/i.test(v)) {
                special=true;
            } else if (/^#EXTGRP:/i.test(v)) {
                group = plain(v.slice(8));
                if (next) next.group = group;
            } else if (!v.startsWith('#')) {
                const pair = v.match(/^([^,]+),(https:\/\/.+)$/i);
                const url = web((pair ? pair[2] : v).split('|')[0], base || undefined);
                // 预设只导入能直接交给网页播放器的 HTTPS HLS，不代发特殊请求头。
                if (curated) {
                    const supported=next && !special && !v.includes('|') && /^https:\/\//i.test(v) &&
                        url && /\.m3u8$/i.test(new URL(url).pathname) &&
                        !/成人|18\+|\b(?:adult|xxx|erotic)\b/i.test(next.name+' '+next.group);
                    if (!supported) { next=null; continue; }
                    const key=next.tvg.split('.')[0];
                    if (Object.hasOwn(names,key)) {
                        next.alias=next.name;
                        next.name=names[key];
                    }
                }
                if (url && (pair || next) && !seen.has(url)) {
                    seen.add(url);
                    channels.push({ ...(next || { group: group || '未分组' }),
                        name: plain(pair?.[1] || next?.name) || new URL(url).hostname,
                        url, epg, flv: /\.flv(?:$|\?)/i.test(url), custom: true });
                }
                next = null;
            }
        }
        return channels;
    }
    function parseJson(input) {
        const data = Array.isArray(input) ? { sources: input } : input;
        const vod = [], lists = [], seen = new Set();
        const entries = data.sources || data.sites || data.apis || Object.values(data.api_site || {});
        for (const entry of entries) {
            const url = web(entry?.url || entry?.api).replace(/\/+$/, "");
            if (!url || seen.has(cmsAddress(url)) || entry.isAdult || entry.is_adult || entry.adult || /🔞|成人|18\+/.test(entry.name)) continue;
            if (data.sites && ![0, 1].includes(Number(entry.type)) && !/\/provide\/vod/i.test(url)) continue;
            seen.add(cmsAddress(url));
            vod.push({ name: plain(entry.name, 45) || new URL(url).hostname, url: url.replace(/\/+$/, ''),
                detail: web(entry.detail) || undefined });
        }
        for (const entry of data.liveSources || data.lives || []) {
            const url = web(entry?.url);
            if (!url || seen.has(url)) continue;
            seen.add(url);
            lists.push({ name: plain(entry.name) || new URL(url).hostname, url, epg: web(entry.epg) });
        }
        if (!vod.length && !lists.length) throw new Error('没有可用的 HTTPS 点播或直播订阅');
        return { vod, lists };
    }
    function toM3U(items) {
        const rows = ['#EXTM3U'];
        const used = new Set();
        for (const item of items) {
            if (!web(item.url) || used.has(item.url)) continue;
            used.add(item.url);
            rows.push('#EXTINF:-1 tvg-id="' + plain(item.tvg || item.name) + '" group-title="' + plain(item.group) + '",' + plain(item.name), item.url);
        }
        return rows.join('\n') + '\n';
    }
    function sync() {
        const previous = new Set(added);
        for (const key of added) delete API_SITES[key];
        added.clear();
        const used = new Set(builtins);
        for (const feed of feeds.filter(f => f.enabled)) {
            for (const entry of feed.vod || []) {
                const api = web(entry.url);
                if (!api || used.has(cmsAddress(api))) continue;
                used.add(cmsAddress(api));
                const id = keyFor(api);
                API_SITES[id] = { name: plain(entry.name), api, detail: web(entry.detail) || undefined };
                added.add(id);
            }
        }
        if (typeof selectedAPIs !== 'undefined' && Array.isArray(selectedAPIs) && typeof initAPICheckboxes === 'function') {
            selectedAPIs = selectedAPIs.filter(id => !previous.has(id) || added.has(id));
            for (const id of added) if (!previous.has(id) && !selectedAPIs.includes(id)) selectedAPIs.push(id);
            localStorage.setItem('selectedAPIs', JSON.stringify(selectedAPIs));
            initAPICheckboxes();
            updateSelectedApiCount();
        }
    }
    // 必须在 app.js 读取已选源之前注册订阅的点播源。
    sync();
    const active = () => feeds.filter(f => f.enabled);
    let generation = 0;
    async function loadChannels() {
        const current = ++generation;
        const enabled=active().filter(f=>opened || !preset(f.url));
        const batches = await Promise.all(enabled.map(f => Library.get('feed:' + f.id)));
        if (current !== generation) return;
        const seen = new Map();
        live.length = 0;
        for (const [i,batch] of batches.entries()) for (const channel of batch || []) {
            if (!web(channel.url)) continue;
            const previous=seen.get(channel.url);
            if (previous) {
                previous.feedIds.push(enabled[i].id);
                continue;
            }
            channel.feedIds=[enabled[i].id];
            seen.set(channel.url,channel);
            live.push(channel);
        }
        document.dispatchEvent(new Event('channelsChanged'));
    }
    async function fetchText(url) {
        const r = await fetch(url, { signal: AbortSignal.timeout(12000), credentials: 'omit', referrerPolicy: 'no-referrer' });
        return Library.readText(r);
    }
    async function refresh(feed, raw) {
        const updating = feeds.includes(feed);
        const flv = /\.flv(?:\?|$)/i.test(feed.url);
        const text = flv ? '' : raw ?? await fetchText(feed.url);
        const json = /^[\s\uFEFF]*[\[{]/.test(text);
        if (json && preset(feed.url)) throw new Error('频道订阅内容无效');
        const { vod, lists } = json ? parseJson(JSON.parse(text.trim())) : { vod: [], lists: [] };
        let items = [];
        if (flv) {
            items = [{ name: feed.name, group: '订阅', url: feed.url, epg: feed.epg, flv: true, custom:true }];
        } else if (!json) {
            items = playlist(text, feed.url, feed.epg);
            if (items.length === 1 && !items[0].custom) items[0] = { ...items[0], name: feed.name, custom: true, epg: feed.epg };
        } else {
            await Library.pool(lists, 3, async entry => {
                const content = await fetchText(entry.url);
                items.push(...playlist(content, entry.url, entry.epg));
            });
        }
        if (!items.length && !vod.length) throw new Error('未发现可播放的频道，请检查 M3U 内容');
        if (items.length > 20000 || vod.length > 150) throw new Error('订阅过大，请拆分后重试');
        if (updating && !feeds.includes(feed)) return;
        await Library.put('feed:' + feed.id, items);
        if (updating && !feeds.includes(feed)) { await Library.remove('feed:' + feed.id); return; }
        Object.assign(feed, { vod, lists, count: items.length, updated: Date.now() });
        if (!updating) feeds.push(feed);
        save('mediaFeeds', feeds);
        sync();
        await loadChannels();
    }
    async function add({ name, url, epg, days, text }) {
        if (url && !web(url) || epg && !web(epg)) throw new Error('请使用公开的 HTTPS 地址');
        if (!url && !text) throw new Error('请填写订阅地址或选择文件');
        if (url && feeds.some(f => f.url === web(url))) throw new Error('已添加此订阅');
        const id = crypto.randomUUID();
        const feed = { id, name: plain(name) || (url ? new URL(url).hostname : '本地列表'), url: web(url),
            epg: web(epg), enabled: true, days: Math.min(365, Math.max(0, Number(days) || 0)) };
        await refresh(feed, text);
    }
    async function change(feed, drop = false) {
        if (!feeds.includes(feed)) return;
        if (drop) {
            feeds.splice(feeds.indexOf(feed), 1);
            await Library.remove('feed:' + feed.id);
        } else feed.enabled = !feed.enabled;
        save('mediaFeeds', feeds);
        sync();
        await loadChannels();
    }
    function exportList(tvbox) {
        const sources = Object.values(API_SITES).filter(s => !s.adult && !s.qualitySource && web(s.api)).map(s => ({ name:s.name, url:s.api, detail:s.detail }));
        for (const custom of read('customAPIs', [])) {
            if (!custom.isAdult && web(custom.url)) sources.push({ name: custom.name, url: custom.url, detail: custom.detail });
        }
        const liveSources = active().flatMap(f => f.lists?.length ? f.lists : f.url && f.count ? [{ name:f.name, url:f.url, epg:f.epg }] : []);
        const data = tvbox ? { sites: sources.map((s, i) => ({ key:'cms'+i, name:s.name, type:1, api:s.url })), lives: liveSources.map(s => ({ ...s, type:0 })) }
            : { name:'LibreTV-SourceList', version:2, sources, liveSources };
        Library.download((tvbox ? 'TVBox' : 'LibreTV-SourceList') + '.json', JSON.stringify(data, null, 2), 'application/json');
    }
    let opened=false, refreshing=false;
    async function openLive() {
        if (!window.isPasswordVerified?.() || window.isPasswordRequired?.() || refreshing) return;
        refreshing=true;
        try {
            if (!opened) {
                opened=true;
                await loadChannels();
            }
            for (const feed of active().filter(f=>preset(f.url))) {
                if (feeds.includes(feed) && feed.enabled && feed.days && Date.now()-feed.updated>=feed.days*86400000) {
                    try { await refresh(feed); } catch { /* 保留上次成功的频道 */ }
                }
            }
        } finally { refreshing=false; }
    }
    async function start() {
        if (!window.isPasswordVerified?.() || window.isPasswordRequired?.()) return;
        await loadChannels();
        for (const feed of active()) {
            if (feed.url && !preset(feed.url) && feed.days && Date.now() - feed.updated >= feed.days * 86400000) {
                try { await refresh(feed); } catch { /* 刷新失败时保留上次成功的列表 */ }
            }
        }
    }
    if (document.getElementById('liveDialog')) {
        document.addEventListener('DOMContentLoaded', start);
        document.addEventListener('passwordVerified', start);
    }
    return { feeds, live, presets, openLive, playlist, parseJson, toM3U, refresh, change, add, exportList };
})();
