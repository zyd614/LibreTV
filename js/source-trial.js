// 搜索结果、批量接入和播放器共用。仅在本机保存最近的播放表现，不记片名和地址。
const SourceTrial = (() => {
    const storage = 'sourcePlaybackStats';
    const week = 7 * 86400000;
    const recent = new Map(Object.entries(Library.read(storage, {}) || {})
        .filter(([,v]) => v?.at > Date.now()-week && Number.isFinite(v.penalty)));

    // 本页试播尺寸只在内存中保存 15 分钟，不持久化片名、地址和临时令牌。
    const trials=new Map();
    function trialId(hit) {
        if (!hit?.source_code || hit.vod_id==null || hit.source_code.startsWith('custom_')) return;
        return JSON.stringify([hit.source_code,String(hit.vod_id),hit.vod_name,String(hit.vod_year||'')]);
    }
    function remember(hit,sample) {
        const id=trialId(hit);
        if (!id) return;
        trials.delete(id);
        if (!sample?.playing || !sample.decoded || !sample.width || !sample.height) return;
        const {width,height,ms}=sample;
        trials.set(id,{width,height,ms,at:Date.now()});
        if (trials.size>300) trials.delete(trials.keys().next().value);
    }
    function measured(hit) {
        let highest;
        for (const item of hit.alternatives||[hit]) {
            const sample=trials.get(trialId(item));
            if (!sample || Date.now()-sample.at>=900000) continue;
            if (!highest || sample.width*sample.height>highest.width*highest.height) highest=sample;
        }
        return highest;
    }

    function record(key, penalty) {
        if (!key || key.startsWith('custom_') || !Object.hasOwn(API_SITES,key)) return;
        const old = recent.get(key)?.penalty || 0;
        recent.delete(key);
        recent.set(key,{at:Date.now(),penalty:Math.min(5,old*0.65 + penalty)});
        if (recent.size>150) recent.delete(recent.keys().next().value);
        try { Library.save(storage,Object.fromEntries(recent)); } catch {}
    }

    function observe(video, key, signal) {
        if (!video || !key) return;
        let stalledAt, smoothSince, started=false;
        const reset = () => { stalledAt = smoothSince = undefined; };
        for (const type of ['pause','seeking','emptied']) video.addEventListener(type,reset,{signal});
        video.addEventListener('waiting',()=>{
            if (started && !video.paused && !video.seeking) stalledAt ??= performance.now();
        },{signal});
        video.addEventListener('playing',()=>{
            if (stalledAt != null && performance.now()-stalledAt >= 1500) record(key,1.5);
            reset();
            started=true;
            smoothSince=performance.now();
        },{signal});
        video.addEventListener('timeupdate',()=>{
            if (smoothSince != null && stalledAt == null && !video.paused && performance.now()-smoothSince>=30000) {
                record(key,0);
                smoothSince=undefined;
            }
        },{signal});
        video.addEventListener('error',()=>{ if (video.error?.code>1) record(key,2); },{signal});
    }

    // 等待时间和卡顿按秒折算。相同分辨率下优先近期播放平稳且起播快的源。
    function cost(row) {
        return (row.ms ?? Infinity)/1000 + (row.stalls || 0)*2 + (recent.get(row.key)?.penalty || 0);
    }
    function score(row) {
        if (!row?.playing || !row.width || !row.height) return -Infinity;
        return Math.log2(row.width*row.height/(640*360))*2 - cost(row);
    }
    function order(a,b) { return cost(a)-cost(b); }
    function compare(a,b) {
        if (prefer4K()) {
            const priority=row=>Number(!!row?.playing && isUHD(row));
            const difference=priority(b)-priority(a);
            if (difference) return difference;
        }
        return score(b)-score(a);
    }

    async function testFilm(hit, signal, candidate, onPlayable) {
        const key=hit.source_code;
        if (signal.aborted || /预告|花絮|解说/.test(hit.vod_remarks || '')) return;
        const kind=hit.indexed && hit.kind || mediaKind(hit);
        const film={title:hit.vod_name,year:hit.vod_year,kind,matches:[hit],preview:true};
        const lines=await SourceQuality.discover(key,film,signal,candidate);
        if (signal.aborted) return;
        if (!lines?.length) {
            if (!candidate) { remember(hit,null); TVSettings.playback(key,hit.vod_id,null); }
            return;
        }
        // 先返回能播的线路。开启优先 4K 时继续试同站的其他线路。
        const prefer=prefer4K();
        let best;
        for (const entry of lines.slice(0,3)) {
            if (signal.aborted) return;
            if (candidate && !Library.web(entry.url)) continue;
            const actual=await probeDecodedResolution(entry.url,best ? 4500 : 8500,signal,{
                directOnly:true,verify:true,sample:true,crossOrigin:true,prefer4K:prefer
            });
            if (signal.aborted) return;
            if (!actual.playing || !Number.isFinite(actual.duration) || actual.duration<60) continue;
            const result={...entry,...actual};
            if (!best || compare(result,best)<0) {
                best=result;
                if (!candidate) remember(hit,result);
                onPlayable?.(result);
            }
            if (!prefer || isUHD(best)) break;
        }
        if (best) {
            if (!candidate) TVSettings.playback(key,hit.vod_id,best);
            return best;
        }
        if (!candidate && !signal.aborted) { remember(hit,null); TVSettings.playback(key,hit.vod_id,null); }
    }

    function titles(raw) {
        const unique=new Map();
        for (const line of raw.split(/\r?\n/)) {
            const {keyword,year}=titleQuery(line);
            const id=JSON.stringify([keyword,year]);
            if (keyword && !unique.has(id)) unique.set(id,line.trim());
        }
        return [...unique.values()];
    }

    // 与首页共用片名、年份和 4K 尾标处理。不能用其他影片的样片代替指定影片。
    function exactHits(list,query,key) {
        const {title,year}=titleQuery(query);
        return list.filter(hit=>hit && typeof hit.vod_name==='string' &&
            (!year || String(hit.vod_year||'').match(/(?:19|20)\d{2}/)?.[0]===year) &&
            !/预告|花絮|解说/.test(hit.vod_remarks || '') &&
            SourceQuality.matches({title,year:year||hit.vod_year},hit)
        ).map(hit=>({...hit,source_code:key,vod_name:listingTitle(hit.vod_name,hit.type_name)}));
    }

    async function testSite(site, query, signal, key='candidate', state) {
        const {title,year}=titleQuery(query);
        if (!title) return {reason:'未匹配片名'};
        let matches=[],failed=false;
        if (site.qualitySource) {
            matches=exactHits(await QualitySources.search(key,title,{signal}),query,key);
        } else if (!site.indexOnly) {
            const start=Date.now();
            try {
                const path=API_CONFIG.search.path+encodeURIComponent(title);
                const data=await requestCms(site.api||site.url,path,API_CONFIG.search.headers,signal,site.mirror);
                matches=exactHits(data.list,query,key);
            } catch { failed=true; }
            if (!signal.aborted && key!=='candidate') TVSettings.record(key,!failed,Date.now()-start);
        }
        if (signal.aborted) return;
        // 和首页一样，关键词接口没有命中时，再按本站已有的影片编号试播。
        if (!matches.length && !site.qualitySource && key!=='candidate' && !key.startsWith('custom_') &&
            typeof OpenCatalog!=='undefined') {
            const hits=await OpenCatalog.lookup([key],query);
            matches=exactHits(hits,query,key);
        }
        if (signal.aborted) return;
        if (!matches.length) return {reason:failed?'接口请求失败':year?'未匹配片名或年份':'未匹配片名'};
        const hit=(prefer4K() && matches.find(v=>getQualityTags(v).includes('4K'))) || matches[0];
        state.matched=true;
        state.declared=getQualityTags(hit).includes('4K');
        state.indexed=!!hit.indexed;
        const trial=await testFilm(hit,signal,key==='candidate'?site:undefined);
        return trial?.playing ? trial : {reason:'未能试播'};
    }

    async function check(site, title, parent, key) {
        const controller=new AbortController();
        const stop=()=>controller.abort();
        const timeout=setTimeout(stop,20000);
        const state={matched:false};
        if (parent.aborted) stop();
        parent.addEventListener('abort',stop,{once:true});
        try {
            if (controller.signal.aborted) return {reason:'已停止'};
            const result=await testSite(site,title,controller.signal,key,state);
            return controller.signal.aborted ? {...state,reason:'已停止或超时'} : {...state,...result};
        } catch {
            return {...state,reason:controller.signal.aborted?'已停止或超时':'请求失败'};
        } finally {
            clearTimeout(timeout);
            parent.removeEventListener('abort',stop);
        }
    }

    function candidates(raw, existing) {
        const text=raw.trim();
        const data=/^[\[{]/.test(text) ? JSON.parse(text) : text.split(/\r?\n/).map(line=>{
            const fields=line.trim().match(/^(?:(.+?)[,，\s]+)?(https:\/\/\S+)$/i);
            return fields ? {name:fields[1],url:fields[2]} : {};
        });
        const {vod}=Feeds.parseJson(data);
        const known=new Set(existing.flatMap(cmsAddresses));
        return vod.filter(site=>!known.has(cmsAddress(site.url)));
    }

    return {observe, order, score, compare, remember, measured, testFilm, titles, check, candidates};
})();
