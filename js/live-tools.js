const LiveTools = (() => {
    const { element, button, read, save, web, download } = Library;
    const favorites = new Set(read('liveFavorites', []));
    const status = read('liveHealth', {});
    // 原来的标清地址仍是收藏标识，升级默认线路后保留原有收藏。
    const key = channel => channel.favoriteId || channel.fallback || channel.playerUrl || channel.url || channel.page;
    let version = 0;
    function xmlTime(value) {
        const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{4})?/.exec(value);
        if (!m) return NaN;
        const [, y, mo, d, h, min, sec = '00', zone = '+0800'] = m;
        return Date.parse(y+'-'+mo+'-'+d+'T'+h+':'+min+':'+sec+zone.slice(0,3)+':'+zone.slice(3));
    }
    async function readGuide(url) {
        const cached = await Library.get('guide:' + url);
        if (cached && Date.now() - cached.at < 3 * 3600000) return cached.programs;
        const response = await fetch(url, { signal: AbortSignal.timeout(15000), credentials:'omit', referrerPolicy:'no-referrer' });
        if (!response.ok) throw new Error('节目单加载失败');
        const zipped = /\.gz(\?|$)/i.test(url) && !response.headers.get('Content-Encoding');
        const doc = new DOMParser().parseFromString(await Library.readText(
            zipped ? new Response(response.body.pipeThrough(new DecompressionStream('gzip'))) : response, 32*1024*1024
        ), 'application/xml');
        const programs = Object.create(null);
        for (const node of doc.querySelectorAll('programme')) {
            const start = xmlTime(node.getAttribute('start'));
            const stop = xmlTime(node.getAttribute('stop'));
            if (!(stop > Date.now() && start < Date.now()+86400000)) continue;
            const id = node.getAttribute('channel');
            (programs[id] ||= []).push({ start, stop, title: node.querySelector('title')?.textContent || '' });
        }
        for (const node of doc.querySelectorAll('channel')) {
            const list = programs[node.id];
            const name = node.querySelector('display-name')?.textContent;
            if (list && name) programs[name] = list;
        }
        await Library.put('guide:' + url, { at:Date.now(), programs }).catch(() => {});
        return programs;
    }
    const chinaDay=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10).replace(/-/g,'');
    let lastSchedule;
    async function zhejiangGuide(day,signal) {
        if (lastSchedule?.day===day) return lastSchedule.entries;
        const response=await fetch('https://p.cztv.com/api/paas/program/101/'+day,{
            signal,credentials:'omit',referrerPolicy:'no-referrer'
        });
        const data=JSON.parse(await Library.readText(response,1024*1024));
        const station=data.content?.list?.find(row=>row.station_name==='浙江卫视' && String(row.station_date)===day);
        if (!Array.isArray(station?.list)) throw Error('节目单不可用');
        const entries=station.list.map(program=>({
            title:Library.plain(program.program_title,96),start:Number(program.play_time),
            stop:Number(program.play_time)+Number(program.duration)
        })).filter(p=>p.title && Number.isFinite(p.start) && Number.isFinite(p.stop) && p.stop>p.start);
        if (entries.length) lastSchedule={day,entries};
        return entries;
    }
    // EPG 的日期按 UTC 查询，返回的时间必须带时区。只在有下一档起点时推算结束时间。
    const schedules=new Map();
    function parseSchedule(data,name) {
        if (data?.name!==name || !Array.isArray(data.epg_list)) return [];
        const times=new Map();
        for (const row of data.epg_list) {
            if (!/(?:Z|[+-]\d\d:?\d\d)$/.test(row?.start_date)) continue;
            const start=Date.parse(row.start_date);
            const title=Library.plain(row.title,96);
            if (!Number.isFinite(start)) continue;
            times.set(start,times.has(start) && times.get(start)!==title ? '' : title);
        }
        const entries=[...times].sort(([a],[b])=>a-b);
        return entries.map(([start,title],i)=>({start,title,stop:entries[i+1]?.[0]}))
            .filter(p=>p.title && p.stop>p.start && p.stop-p.start<=6*3600000);
    }
    async function referenceGuide(channel,day,signal) {
        const key=channel.guideId;
        const old=schedules.get(key);
        if (old?.day===day && Date.now()-old.at<15*60000) return old.entries;
        const url='https://epg.pw/api/epg.json?channel_id='+key+'&date='+day;
        const res=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
        const data=JSON.parse(await Library.readText(res,1024*1024));
        const entries=parseSchedule(data,channel.guideName || channel.name);
        if (entries.length && !signal.aborted) schedules.set(key,{day,at:Date.now(),entries});
        return entries;
    }

    // “直播港澳台”等节目名称并不能说明本期是现场播出。
    function programKind(channel,title='') {
        if (/重播|回放|复播|重温|重溫|重溫版|\b(?:replay|rerun)\b/i.test(title)) return '重播';
        if (/轮播|輪播/.test(title) || channel.loop || channel.custom && /轮播|輪播/.test(channel.group)) return '轮播';
        if (channel.cztvGuide) {
            const date=title.match(/[（(](\d{6})\s*第\d+季/);
            if (date && '20'+date[1]<chinaDay()) return '往期节目';
        }
        if (/^(?:【直播】|\[直播\]|直播[:：]|\(直播\))|[（(]直播[）)]$/.test(title)) return '节目单标注直播';
        return '';
    }
    function slot(entries,at) {
        const current=entries.find(p=>p.start<=at && at<p.stop);
        const next=entries.find(p=>p.start>at);
        return {current,next};
    }
    function beijingTime(at) {
        return new Date(at+8*3600000).toISOString().slice(11,16);
    }
    let ticker,guideRequest,renderGuide,programTime;
    async function guide(channel) {
        const target=document.getElementById('liveGuideNow');
        const currentVersion=++version;
        clearInterval(ticker);
        guideRequest?.abort();
        renderGuide=null;
        programTime=null;
        target.replaceChildren();
        if (!channel?.cztvGuide && !channel?.guideId && !web(channel?.epg)) return;
        const controller=guideRequest=new AbortController();
        const {signal}=controller;
        const timeout=setTimeout(()=>controller.abort(),12000);
        const dayKey=()=>channel.guideId ? new Date().toISOString().slice(0,10).replace(/-/g,'') : chinaDay();
        const day=dayKey();
        try {
            let entries;
            if (channel.cztvGuide) entries=await zhejiangGuide(day,signal);
            else if (channel.guideId) entries=await referenceGuide(channel,day,signal);
            else {
                const programs=await readGuide(channel.epg);
                entries=[channel.tvg,channel.name].map(k=>programs[k]).find(Array.isArray) || [];
            }
            if (currentVersion!==version) return;
            entries.sort((a,b)=>a.start-b.start);
            let previous;
            const render=()=>{
                if (currentVersion!==version) return;
                if (dayKey()!==day) return guide(channel);
                const at=programTime ?? Date.now();
                const {current,next}=slot(entries,at);
                const kind=programKind(channel,current?.title);
                const stamp=[current?.start,next?.start,kind,Math.floor(at/10000)].join('/');
                if (previous===stamp) return;
                previous=stamp;
                target.replaceChildren();
                if (current) {
                    const source=channel.cztvGuide?'台方节目单':'参考节目单';
                    const title=element('span',(kind || source)+'　'+current.title);
                    title.title=source+' · 北京时间 '+beijingTime(current.start)+'–'+beijingTime(current.stop);
                    const bar=element('progress');
                    bar.max=current.stop-current.start;
                    bar.value=at-current.start;
                    target.append(title,bar);
                }
                if (next) target.append(element('span','下档　'+beijingTime(next.start)+' 北京时间 · '+next.title));
                if (!current && !next) target.textContent='暂无匹配节目';
            };
            renderGuide=render;
            render();
            ticker=setInterval(render,10000);
        } catch { if (currentVersion===version) target.textContent='节目单暂不可用'; }
        finally { clearTimeout(timeout); }
    }
    // 第一轮读取分片，第二轮间隔至少一个目标分片再核对序号和节目时间。
    function waitForSegment(ms,signal) {
        return new Promise(resolve=>{
            if (signal.aborted || ms<=0) return resolve();
            const timer=setTimeout(finish,ms);
            function finish() {
                clearTimeout(timer);
                signal.removeEventListener('abort',finish);
                resolve();
            }
            signal.addEventListener('abort',finish,{once:true});
        });
    }
    async function recheck(sample,signal,tools) {
        await waitForSegment(sample.due-performance.now(),signal);
        if (signal.aborted) return;
        const {before,channel,url}=sample;
        const next=await tools.readLiveManifest(url,6000,signal,channel);
        if (signal.aborted) return;
        if (!next) return '复查失败';
        if (next.vod || next.endList) return '已结束';
        if (!tools.advances(before,next,channel)) return '未见更新';
        return tools.manifestClock(next,channel)===null ? '持续更新' : '更新已核时';
    }
    async function probe(channel, signal, tools) {
        const options = { signal, referrerPolicy:'no-referrer', credentials:'omit',cache:'no-store' };
        const accept=(value,base)=>Library.mediaAddress(value,base,channel.directHttp);
        let url = channel.httpsUrl || channel.url, sample;
        if (!accept(url)) throw new Error('无效的直播地址');
        if (!channel.flv && !/\.flv(?:[?#]|$)/i.test(url)) {
            for (let n=0; n<3; ++n) {
                const response = await fetch(url,options);
                if (!accept(response.url)) throw new Error('无效的清单地址');
                const text = await Library.readText(response, 1024*1024);
                if (!text.trimStart().startsWith('#EXTM3U') || /#EXT-X-ENDLIST\b|#EXT-X-PLAYLIST-TYPE:\s*VOD/i.test(text))
                    throw new Error('非直播清单');
                const paths=text.split(/\r?\n/).map(line=>line.trim()).filter(line=>line && !line.startsWith('#'));
                const media=text.includes('#EXTINF:');
                if (channel.httpsUrl && (paths.some(path=>!accept(path,response.url)) ||
                    /^#EXT-X-[^\r\n]*\bURI="http:\/\//mi.test(text))) throw new Error('清单仍需 HTTP');
                if (media) {
                    const before=tools.parseLiveManifest(text);
                    if (!tools.currentWindow(before,channel)) throw new Error('清单过期');
                    const delay=Math.max(4000,Math.min(35000,before.targetDuration*1500));
                    sample={url:response.url,channel,before,due:performance.now()+delay};
                }
                if (!media && n===2) throw new Error('未找到媒体清单');
                const path=media ? paths.at(-1) : paths[0];
                if (!path) throw new Error('缺少分片');
                url = accept(path, response.url);
                if (!url) throw new Error('缺少分片');
                if (media) break;
            }
        }
        const segment = await fetch(url,options);
        if (!segment.ok || !accept(segment.url) || /text\/html|application\/(?:json|xml)/i.test(segment.headers.get('content-type'))) throw new Error('无分片');
        const reader = segment.body.getReader();
        try {
            const chunk = await reader.read();
            if (!chunk.value?.byteLength) throw new Error('分片为空');
            if ((channel.httpsUrl || channel.directHttp) && channel.flv && String.fromCharCode(...chunk.value.slice(0,3))!=='FLV')
                throw new Error('无效的 FLV');
        } finally { await reader.cancel(); }
        return sample;
    }
    // 只在本浏览器短时复用检测结果。原地址保留用于复制、收藏和换网络后重试。
    const verified=new Map();
    function restoreHttps(channel) {
        if (channel.httpsUrl && Date.now()-verified.get(channel.httpsUrl)<300000) channel.url=channel.httpsUrl;
    }
    async function checkLine(channel,signal,tools) {
        let sample;
        try {
            sample=await probe(channel,signal,tools);
        } catch (error) {
            if (channel.httpsUrl && !signal.aborted) {
                verified.delete(channel.httpsUrl);
                channel.httpsFailed=true;
                if (!channel.liveState || channel.liveState==='offline') delete channel.url;
            }
            if (!channel.fallback || signal.aborted) throw error;
            return probe({...channel,url:channel.fallback},signal,tools);
        }
        if (channel.httpsUrl && !signal.aborted) {
            verified.set(channel.httpsUrl,Date.now());
            channel.url=channel.httpsUrl;
            delete channel.httpsFailed;
        }
        return sample;
    }
    function mount(getList, getSelected, redraw, tune, tools) {
        const id = s => document.getElementById(s);
        let filterFav = false, previousFav;
        let previous;
        const fav = id('liveFavorite');
        function drawFavorite() {
            const active = favorites.has(key(getSelected()));
            fav.textContent = active ? '★ 已收藏' : '☆ 收藏';
            fav.setAttribute('aria-pressed',String(active));
        }
        fav.onclick = () => {
            const value = key(getSelected());
            if (favorites.has(value)) favorites.delete(value);
            else favorites.add(value);
            save('liveFavorites', [...favorites]);
            drawFavorite();
            redraw();
        };
        id('liveFavorites').onclick = () => {
            leaveQuality();
            filterFav = !filterFav;
            id('liveFavorites').setAttribute('aria-pressed', String(filterFav));
            redraw();
        };
        id('livePrevious').onclick = () => { if (previous) tune(previous); };
        id('liveExport').onclick = () => {
            const filtered = getList().filter(c => c.url);
            if (filtered.length) download('LibreTV.m3u', Feeds.toM3U(filtered), 'audio/x-mpegurl');
            else id('liveProbeState').textContent = '此分类没有可导出的直连频道';
        };
        const probeLimit=200;
        let job,measuring,qualityReport=false;
        function leaveQuality() {
            measuring?.abort();
            if (!job) id('liveProbeState').textContent='';
            qualityReport=false;
        }
        const cancel = () => { job?.abort(); leaveQuality(); };
        const measure=id('liveMeasure');
        measure.onclick=async()=>{
            if (measuring) return measuring.abort();
            if (job) return;
            const targets=getList().filter(c=>c.url && c.uhd && !c.custom);
            if (!targets.length) return;
            const output=id('liveProbeState');
            const {signal}=measuring=new AbortController();
            qualityReport=true;
            id('liveProbe').disabled=true;
            measure.textContent='停止';
            let checked=0,confirmed=0;
            try {
                // 仅手动运行。逐台解码，避免同时抢占带宽和硬件解码器。
                for (const channel of targets) {
                    if (signal.aborted) break;
                    output.textContent='试播 '+(checked+1)+'/'+targets.length;
                    let actual;
                    try {
                        actual=await probeDecodedResolution(channel.url,12000,signal,{
                            directOnly:true,verify:true,sample:true,crossOrigin:true,live:true,
                            prefer4K:!navigator.connection?.saveData
                        });
                    } catch {}
                    if (signal.aborted) break;
                    tools.observed(channel,actual,true);
                    if (actual?.playing && actual.decoded && isUHD(actual)) confirmed++;
                    checked++;
                    redraw();
                }
            } finally {
                if (qualityReport) output.textContent=(signal.aborted?'已停止 · ':'')+'实测 4K '+confirmed+'/'+checked;
                id('liveProbe').disabled=false;
                measure.textContent='测画质';
                measuring=null;
            }
        };
        id('liveDialog').addEventListener('close', () => { cancel(); guide(null); });
        id('liveProbe').onclick = async () => {
            if (measuring) return;
            if (job) return cancel();
            const targets = getList().filter(c => c.url || c.httpsUrl);
            if (!targets.length) return;
            if (targets.length>probeLimit) {
                id('liveProbeState').textContent='请先筛选至 '+probeLimit+' 台以内';
                return;
            }
            const button = id('liveProbe');
            const output = id('liveProbeState');
            qualityReport=false;
            job = new AbortController();
            let finished=0, ok=0, updated=0, reviewed=0;
            const pending=[];
            measure.disabled=true;
            button.textContent = '停止';
            output.textContent = '检测中…';
            await Library.pool(targets, 3, async channel => {
                const start=performance.now();
                const task = new AbortController();
                const off = () => task.abort();
                job.signal.addEventListener('abort',off,{once:true});
                const timer = setTimeout(off,9000);
                let ms = 0, sample, label;
                try {
                    sample=await checkLine(channel,task.signal,tools);
                    ms = Math.max(1,Math.round(performance.now()-start));
                }
                catch (err) {
                    if (err.message==='非直播清单') label='非直播清单';
                    if (err.message==='清单过期') label='清单过期';
                } finally { clearTimeout(timer); job.signal.removeEventListener('abort',off); }
                if (job.signal.aborted) return;
                status[key(channel)]={ms,at:Date.now(),label};
                if (ms && sample) pending.push({...sample,key:key(channel)});
                if (ms) ++ok;
                if (ms && channel.httpsUrl) redraw();
                output.textContent = (++finished)+'/'+targets.length+' · 可达 '+ok;
            },job.signal);
            if (pending.length && !job.signal.aborted) {
                redraw();
                pending.sort((a,b)=>a.due-b.due);
                output.textContent='等待清单更新…';
                await Library.pool(pending,3,async sample=>{
                    const label=await recheck(sample,job.signal,tools).catch(()=>null);
                    if (job.signal.aborted) return;
                    status[sample.key].label=label || '待复查';
                    status[sample.key].at=Date.now();
                    if (label==='持续更新' || label==='更新已核时') updated++;
                    output.textContent='复查 '+(++reviewed)+'/'+pending.length+' · 更新 '+updated;
                },job.signal);
            }
            output.textContent = (job.signal.aborted?'已停止 · ':'')+ok+'/'+finished+' 可达'+
                (reviewed?' · 更新 '+updated+'/'+reviewed:'');
            job = null;
            try { save('liveHealth', status); } catch {}
            measure.disabled=false;
            button.textContent='检测';
            redraw();
        };
        return {
            leaveQuality,
            restoreHttps,
            searching(active) {
                if (active) { previousFav=filterFav; filterFav=false; }
                else filterFav=previousFav;
                id('liveFavorites').setAttribute('aria-pressed',String(filterFav));
            },
            checkLine:(channel,signal)=>checkLine(channel,signal,tools),
            time(at) {
                programTime=at;
                renderGuide?.();
            },
            visible: c => !filterFav || favorites.has(key(c)),
            change(old, current) {
                if (old?.url && old!==current) previous=old;
                id('livePrevious').disabled = !previous;
                drawFavorite();
                guide(current);
            },
            label(c) {
                const value = status[key(c)];
                if (!value || Date.now()-value.at>=300000) return '';
                return value.label || (value.ms ? '可达' : '未连通');
            },
            favorite: c => favorites.has(key(c))
        };
    }
    return { mount, xmlTime, recheck, parseSchedule, slot, programKind, beijingTime };
})();
