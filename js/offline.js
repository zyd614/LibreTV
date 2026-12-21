// 仅用于用户主动选择的未加密点播。直播、加密清单和字节范围不走下载器。
const Offline = (() => {
    const id = key => document.getElementById(key);
    const cacheName = 'libretv-segments-v1';
    const cacheEnabled = id('cacheSegments');
    cacheEnabled.checked = localStorage.getItem('cacheSegments') === 'true';
    cacheEnabled.onchange = () => localStorage.setItem('cacheSegments',String(cacheEnabled.checked));
    const note = text => { id('saveNote').textContent = text; };
    id('clearSegments').onclick = async () => {
        try { await caches.delete(cacheName); note('已清空分片缓存'); }
        catch { note('此浏览器无法使用本地缓存'); }
    };
    async function store(url,data) {
        if (!cacheEnabled.checked || data.byteLength>12*1024*1024) return;
        const cache = await caches.open(cacheName);
        await cache.put(url,new Response(data));
        const keys = await cache.keys();
        for (const k of keys.slice(0,-64)) await cache.delete(k);
    }
    class SegmentLoader extends Hls.DefaultConfig.loader {
        async load(context,config,callbacks) {
            if (!cacheEnabled.checked || !window.caches || !context.frag ||
                context.frag.encrypted || context.rangeEnd || !Library.web(context.url)) {
                return super.load(context,config,callbacks);
            }
            const start = performance.now();
            let bytes;
            try {
                const cached = await (await caches.open(cacheName)).match(context.url);
                if (cached) bytes = await cached.arrayBuffer();
            } catch {}
            if (this.stopped) return;
            if (bytes) {
                const now = performance.now();
                this.context=context;
                Object.assign(this.stats,{loaded:bytes.byteLength,total:bytes.byteLength});
                Object.assign(this.stats.loading,{start,first:now,end:now});
                callbacks.onSuccess({url:context.url,data:bytes,code:200},this.stats,context,null);
                return;
            }
            return super.load(context,config,{
                ...callbacks,
                onSuccess(response,...args) {
                    if (response.data instanceof ArrayBuffer) store(context.url,response.data.slice(0)).catch(()=>{});
                    callbacks.onSuccess(response,...args);
                }
            });
        }
        abort() { this.stopped=true;super.abort(); }
        destroy() { this.stopped=true;super.destroy(); }
    }

    function parse(text,base) {
        if (!text.startsWith('#EXTM3U') || !text.includes('#EXT-X-ENDLIST')) throw new Error('仅支持已完结的点播清单');
        if (/#EXT-X-(?:KEY|SESSION-KEY|BYTERANGE):/.test(text)) throw new Error('此清单含加密或范围分片，无法直接下载');
        const parts = text.split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!s.startsWith('#')).map(s=>Library.web(s,base));
        if (!parts.length || parts.includes('')) throw new Error('分片地址不可用');
        const maps=Array.from(text.matchAll(/#EXT-X-MAP:[^\n]*?URI="([^"]+)"/g));
        if (maps.length>1) throw new Error('不支持多个初始化片段');
        if (maps.length) {
            const init=Library.web(maps[0][1],base);
            if (!init) throw new Error('初始化片段不可用');
            parts.unshift(init);
        }
        return { parts, fmp4:!!maps.length };
    }
    let job;
    id('cancelSave').onclick = () => job?.abort();
    async function download(mp4) {
        if (job || !currentVideoUrl) return;
        job = new AbortController();
        const {signal}=job;
        const name=[currentVideoTitle, currentEpisodes.length>1 ? '第'+(currentEpisodeIndex+1)+'集' : ''].filter(Boolean).join(' ');
        const filename=name.replace(/[\\/:*?"<>|]/g,'_')+(mp4?'.mp4':'.ts');
        const options={ signal,credentials:'omit',referrerPolicy:'no-referrer' };
        let file;
        const chunks=[];
        let total=0;
        async function append(bytes) {
            total+=bytes.byteLength;
            if (file) await file.write(bytes);
            else {
                if (total>384*1024*1024) throw new Error('超出浏览器内存限制，请使用支持直接写入文件的浏览器');
                chunks.push(bytes);
            }
        }
        try {
            id('cancelSave').hidden=false;
            const hls=currentHls;
            const level=hls?.levels?.[hls.currentLevel];
            if (level?.details?.live || hls?.audioTracks?.some(t=>t.url)) throw new Error('直播和独立音轨暂不支持保存');
            const url=level?.details?.url || level?.url?.[0] || currentVideoUrl;
            if (!Library.web(url)) throw new Error('请使用 HTTPS 点播源');
            if (window.showSaveFilePicker) {
                const handle=await window.showSaveFilePicker({ suggestedName:filename });
                file=await handle.createWritable();
            }
            const response=await fetch(url,options);
            const text=await Library.readText(response);
            const {parts,fmp4}=parse(adFilteringEnabled ? filterAdsFromM3U8(text) : text,response.url);
            if (fmp4&&!mp4) throw new Error('该源为分片 MP4，请选择下载 MP4');
            let muxer, initWritten=false;
            if (mp4&&!fmp4) {
                if (!window.muxjs) await Library.loadScript('libs/mux.min.js?v=6.3.0');
                muxer=new window.muxjs.mp4.Transmuxer();
            }
            const pending=[];
            if (muxer) muxer.on('data',segment=>{
                if (!initWritten) {pending.push(segment.initSegment);initWritten=true;}
                pending.push(segment.data);
            });
            for (let i=0;i<parts.length;i++) {
                signal.throwIfAborted();
                note('正在保存 '+(i+1)+' / '+parts.length+' · '+Math.round(total/1048576)+' MB');
                const cached=cacheEnabled.checked && window.caches && await (await caches.open(cacheName)).match(parts[i]);
                const part=cached||await fetch(parts[i],options);
                if (!part.ok) throw new Error('分片请求失败 '+part.status);
                const bytes=new Uint8Array(await part.arrayBuffer());
                if (!fmp4 && bytes[0]!==0x47) throw new Error('当前源不是标准 TS 分片');
                if (!muxer) await append(bytes);
                else {
                    muxer.push(bytes);muxer.flush();
                    for (const part of pending.splice(0)) await append(part);
                }
            }
            if (!total) throw new Error('没有可导出的内容');
            if (file) await file.close();
            else Library.download(filename,new Blob(chunks,{type:mp4?'video/mp4':'video/mp2t'}));
            note('已完成 '+filename);
        } catch (e) {
            if (file) await file.abort().catch(()=>{});
            note(e.name==='AbortError'?'已取消下载':e.message);
        } finally { job=null;id('cancelSave').hidden=true; }
    }
    id('saveTS').onclick=()=>download(false);
    id('saveMP4').onclick=()=>download(true);
    return { fragmentLoader:SegmentLoader, parse };
})();
