// 搜索结果、批量接入和播放器共用。仅在本机保存最近的播放表现，不记片名和地址。
const SourceTrial = (() => {
    const storage = 'sourcePlaybackStats';
    const week = 7 * 86400000;
    const recent = new Map(Object.entries(Library.read(storage, {}) || {})
        .filter(([,v]) => v?.at > Date.now()-week && Number.isFinite(v.penalty)));

    // 定时抽样只作选源前的参考。网络限制、设备差异和一次超时都不能停用用户的片源。
    const reasons={ok:'已起播',timeout:'超时',network:'媒体请求失败',detail:'详情请求失败',
        denied:'访问被拒',region:'地区限制',missing:'地址失效',decode:'解码失败',media:'播放失败',
        mismatch:'片目不符',episode:'集号或版本待核对',short:'时长异常',empty:'无详情',
        unsupported:'无兼容线路',invalid:'返回格式异常'};
    const retryable=new Set(['timeout','network','detail','missing','empty','invalid']);
    const day=86400000;
    function summarize(history,now=Date.now()) {
        if (!Array.isArray(history)) return;
        const runs=history.slice(-7).filter(run=>{
            const age=now-Date.parse(run?.time);
            return age>=-300000 && age<week && ['local','actions'].includes(run.scope) && run.samples;
        });
        const last=runs.at(-1), prior=runs.at(-2);
        if (!last) return;
        const at=Date.parse(last.time), gap=at-Date.parse(prior?.time);
        const stale=now-at>2*day;
        // 整批大面积失败时，优先考虑巡检环境本身异常。
        const usable=run=>{
            const entries=Object.values(run.samples);
            return entries.length>0 && entries.filter(batch=>batch.some(r=>r.code==='ok')).length>entries.length/2;
        };
        const comparable=!stale && gap>=8*3600000 && gap<=2*day && prior.scope===last.scope &&
            usable(last) && usable(prior);
        const sources=new Map();
        let passed=0,total=0,reviewed=0;
        for (const [key,batch] of Object.entries(last.samples)) {
            if (!Object.hasOwn(API_SITES,key) || !Array.isArray(batch) || !batch.length) continue;
            const previous=prior?.samples[key] || [];
            const current=batch[0], retry=batch[1];
            const ok=batch.filter(r=>r.code==='ok');
            passed+=ok.length;
            total+=batch.length;
            if (retry) reviewed++;
            const lower=!!(comparable && retry && retry.id===previous[0]?.id && retry.id!==current.id &&
                previous.length && [...previous,...batch].every(r=>retryable.has(r.code)));
            const all=runs.flatMap(run=>run.samples[key] || []);
            const sample=ok[0];
            sources.set(key,{lower,passed:all.filter(v=>v.code==='ok').length,total:all.length,
                reason:reasons[current.code] || '未确认',retry:retry && (reasons[retry.code] || '未确认'),
                size:sample && (sample.width+'×'+sample.height), ms:sample?.ms});
        }
        return {at,stale,passed,total,reviewed,days:runs.length,sources,local:last.scope==='local'};
    }
    let report, pending, fetched=0;
    function loadReport() {
        if (pending && Date.now()-fetched<900000) return pending;
        fetched=Date.now();
        pending=Promise.resolve().then(()=>fetch('/js/source-health.json',{
            cache:'no-cache',signal:globalThis.AbortSignal?.timeout?.(5000)
        }))
            .then(async response=>{
                report=response.ok ? summarize(await response.json()) : undefined;
                return report;
            }).catch(()=>{report=undefined; fetched=0;});
        return pending;
    }
    function demoted(key) {
        if (!report?.sources.get(key)?.lower || Date.now()-report.at>2*day) return false;
        const local=TVSettings.health[key]?.play;
        // 本机最近已播通的站点保留原有优先级。
        return !(local?.width && Date.now()-local.at<week);
    }

    // 本页试播尺寸只在内存中保存 15 分钟，不持久化片名、地址和临时令牌。
    const trials=new Map();
    function trialId(hit) {
        if (!hit?.source_code || hit.vod_id==null || hit.source_code.startsWith('custom_')) return;
        return JSON.stringify([hit.source_code,String(hit.vod_id),hit.vod_name,String(hit.vod_year||'')]);
    }
    function remember(hit,sample,line=sample) {
        const id=trialId(hit);
        if (!id) return;
        // 同一编号可能同时提供高清和超高清。重测失败只清除这条地址的记录。
        const samples=trials.get(id) || new Map();
        trials.delete(id);
        const url=line?.url || '';
        samples.delete(url);
        if (sample?.playing && sample.decoded && sample.width && sample.height) {
            const {width,height,ms}=sample;
            samples.set(url,{width,height,ms,at:Date.now()});
            if (samples.size>12) samples.delete(samples.keys().next().value);
        } else if (!url) return;
        if (samples.size) trials.set(id,samples);
        if (trials.size>300) trials.delete(trials.keys().next().value);
    }
    function measured(hit,line) {
        let highest;
        for (const item of hit.alternatives||[hit]) {
            const samples=trials.get(trialId(item));
            if (!samples) continue;
            for (const sample of line ? [samples.get(line.url)] : samples.values()) {
                if (!sample || Date.now()-sample.at>=900000) continue;
                if (!highest || sample.width*sample.height>highest.width*highest.height) highest=sample;
            }
        }
        return highest;
    }

    // 一次失败只推迟本片在本设备上的试播，保留所有手动选项。
    function localRank(hit,line) {
        if (measured(hit,line)) return -2;
        const play=TVSettings.health[hit.source_code]?.play;
        if (!play || Date.now()-play.at>=week) return 0;
        if (play.failed?.includes(String(hit.vod_id))) return 1;
        return play.width && play.height ? -1 : 0;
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
    function order(a,b) {
        if (a.ms===0 && b.ms===0) {
            const difference=Number(demoted(a.key))-Number(demoted(b.key));
            if (difference) return difference;
        }
        return cost(a)-cost(b);
    }
    function compare(a,b) {
        if (prefer4K()) {
            const priority=row=>Number(!!row?.playing && isUHD(row));
            const difference=priority(b)-priority(a);
            if (difference) return difference;
        }
        return score(b)-score(a);
    }

    async function testFilm(hit, signal, candidate, onPlayable, line, onFailure, onUHD) {
        const key=hit.source_code;
        if (signal.aborted || /预告|花絮|解说/.test(hit.vod_remarks || '')) return;
        const kind=hit.indexed && hit.kind || mediaKind(hit);
        const film={title:hit.vod_name,year:hit.vod_year,kind,matches:[hit],preview:true};
        const lines=line?[line]:await SourceQuality.discover(key,film,signal,candidate);
        if (signal.aborted) return;
        if (!lines?.length) {
            onFailure?.('无匹配线路');
            if (!candidate) { remember(hit,null); TVSettings.playback(key,hit.vod_id,null); }
            return;
        }
        // 先返回能播的线路。开启优先 4K 时继续试同站的其他线路。
        const prefer=prefer4K();
        let best, reason;
        for (const entry of lines.slice(0,3)) {
            if (signal.aborted) return;
            if (candidate && !Library.web(entry.url)) continue;
            reason='未能试播';
            const actual=await probeDecodedResolution(entry.url,best ? 4500 : 8500,signal,{
                directOnly:true,verify:true,sample:true,crossOrigin:true,prefer4K:prefer,onUHD,
                onFailure:code=>{ reason=reasons[code] || '未能试播'; }
            });
            if (signal.aborted) return;
            if (!actual.playing) continue;
            if (!Number.isFinite(actual.duration) || actual.duration<60) { reason=reasons.short; continue; }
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
        if (!signal.aborted && reason) onFailure?.(reason);
        if (!candidate && !signal.aborted) { remember(hit,null,line); TVSettings.playback(key,hit.vod_id,null); }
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
        ).map(hit=>({...hit,source_code:key,type_name:listingType(key,hit),vod_name:listingTitle(hit.vod_name,hit.type_name)}));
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

    document.addEventListener?.('passwordVerified',loadReport);
    document.addEventListener?.('DOMContentLoaded',()=>{
        if (window.isPasswordVerified?.() && !window.isPasswordRequired?.()) loadReport();
    });
    return {observe, order, score, compare, remember, measured, localRank, testFilm, titles, check, candidates,
        loadReport, summarize, demoted};
})();
