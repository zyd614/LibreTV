// 数据源管理、订阅与同名资源选择。外部数据只作为文本渲染。
function showSourceChoices(film, catalog, onReturn, {findNow=false,allLines=false,exclude=[]}={}) {
    const { modal, content } = featureDialog(film.vod_name, catalog ? '返回片库' : allLines ? '返回详情' : '关闭');
    const {element, button} = Library;
    const bar = element('div',undefined,'feature-bar');
    const status = element('p',undefined,'feature-help');
    status.setAttribute('role','status');
    const list = element('div',undefined,'choice-list');
    const controller = new AbortController();
    const {signal}=controller;
    modal.addEventListener('close', () => { controller.abort(); onReturn?.(); }, {once:true});
    let best, running, ready, uhdReady, trialController;
    // 备用结果只属于当前选片窗口。传给播放器时带上编号，不改写首页搜索和片库的结果。
    const options=[...new Map(film.alternatives.map(item=>[
        JSON.stringify([item.source_code,String(item.vod_id)]),item
    ])).values()];
    const preview=PlaybackRecovery.preview(film);
    const backupKeys=()=>PlaybackRecovery.unused(preview,options,TVSettings.active(selectedAPIs));
    function showMeasurement({item,probe,entry}) {
        const previous=SourceTrial.measured(item,entry);
        probe.textContent=previous?'上次 '+SourceQuality.size(previous):'测画质';
        probe.title=previous?'本页最近 15 分钟内试播的画面尺寸，点击重测':'';
    }
    function lineDescription(item,entry) {
        const info=entry?.data.videoInfo;
        const version=info?.play_source_name ? {...item,vod_play_from:info.play_source_name,vod_play_note:''} : item;
        const quality=info?.episodeLabels?.length===1 && info.episodeLabels[0]?.startsWith('源标 ') ?
            info.episodeLabels[0] : '';
        const tags=getQualityTags(version).filter(tag=>!quality || tag!=='4K').map(tag=>tag==='4K'?'源标 4K':tag);
        if (quality) tags.push(quality);
        const first=entry?.missingFirst ? '缺首集 · 从第 '+info.episodeNumbers[entry.index]+' 集起' : '';
        return [item.type_name==='4K电影'?'电影':item.type_name,item.vod_year,...tags,listingRemarks(item),first]
            .filter(x => x && x!=='0').join(' · ');
    }
    function makeRow(item) {
        const row = element('div',undefined,'choice-row');
        const site = API_SITES[item.source_code];
        const state = {row,item,external:!!site?.qualitySource};
        const open = button(item.source_name || site?.name || item.source_code, () => choose(state));
        const description=element('small',lineDescription(item));
        open.append(description);
        const probe = button('测画质', async () => {
            if (running) return;
            await scan([state]);
        });
        showMeasurement({item,probe});
        row.append(open,probe);
        list.append(row);
        return Object.assign(state,{probe,open,description});
    }
    const rows=options.map(makeRow);
    let direct=rows.filter(r=>!r.external);
    const ordered=batch=>batch.slice().sort((a,b)=>{
        const hint=r=>{
            if (!prefer4K()) return 0;
            const previous=SourceTrial.measured(r.item,r.entry);
            return previous ? (isUHD(previous)?2:0) : Number(getQualityTags(r.item).includes('4K'));
        };
        return hint(b)-hint(a) || SourceTrial.localRank(a.item,a.entry)-SourceTrial.localRank(b.item,b.entry) ||
            SourceTrial.order({key:a.item.source_code,ms:0},{key:b.item.source_code,ms:0});
    });
    const all=button('全部检测',()=>{
        const remaining=rows.filter(r=>!r.checked);
        scan(remaining.length?remaining:rows);
    });
    const smart=button('智能播放',async()=>{
        smart.disabled=more.disabled=true;
        smart.textContent='优选中…';
        try {
            const waiting=running;
            if (waiting && !best?.result) await Promise.race([waiting,ready]);
            if (!best && modal.open) {
                const pending=direct.filter(r=>!r.checked);
                if (pending.length || !waiting) {
                    const finished=scan(ordered(pending.length ? pending : direct),{allowFallback:true});
                    await Promise.race([finished,ready]);
                }
            }
            if (best && modal.open && prefer4K() && !isUHD(best.result)) {
                // 先等同时试播的线路返回。只有源标或实际清单含 4K 时才给足 2.5 秒。
                if (!running) scan(ordered(direct.filter(r=>!r.checked)).slice(0,3));
                if (running) {
                    const wait=async ms=>{
                        let timer;
                        const deadline=new Promise(resolve=>{timer=setTimeout(resolve,ms);});
                        try { await Promise.race([running,uhdReady,deadline]); }
                        finally { clearTimeout(timer); }
                    };
                    await wait(450);
                    if (running && modal.open && !isUHD(best?.result) && direct.some(r=>
                        r.testing && (r.uhd || getQualityTags(r.item).includes('4K')))) {
                        smart.textContent='寻找 4K…';
                        await wait(2050);
                    }
                }
            }
            if (best && modal.open) choose(best,true);
        } finally {
            smart.disabled=false;
            more.disabled=expanding;
            smart.textContent=best?.result?.data.episodes.length>1?'智能选集':'智能播放';
        }
    });
    smart.className='action-primary';
    smart.hidden=!direct.length;
    const count=element('span',rows.length+' 条线路');
    const more=button('全部线路',expandAll);
    more.hidden=!direct.length;
    bar.append(count,more,all,smart);
    content.append(bar,status,list);

    // 手动展开查询所有启用的常规站点。只读线路资料，解码仍由“测画质”或智能播放触发。
    let expanding=false;
    async function expandAll() {
        if (expanding || signal.aborted) return;
        expanding=true;
        // 展开时停止尚未完成的自动试播，避免同一站的画质结果写到另一条线路上。
        if (running) {
            trialController.abort();
            running=null;
            for (const r of rows) {
                r.testing=false;
                if (!r.checked && !r.result) r.probe.textContent='测画质';
            }
            status.textContent='';
        }
        more.disabled=all.disabled=smart.disabled=true;
        for (const r of rows) r.probe.disabled=true;
        more.hidden=true;
        const kind=film.indexed && film.kind || mediaKind(film);
        const lookup={title:film.vod_name,year:film.vod_year,kind,preview:true,allLines:true};
        const sources=new Map();
        for (const state of direct) {
            const key=state.item.source_code;
            if (!sources.has(key)) sources.set(key,[]);
            sources.get(key).push(state);
        }
        const enabled=new Set();
        if (/^(?:19|20)\d{2}$/.test(lookup.year) && kind!=='其他') {
            for (const key of TVSettings.active(selectedAPIs)) {
                const site=API_SITES[key] || (/^custom_\d+$/.test(key) && getCustomApiInfo(key.slice(7)));
                if (!site || site.qualitySource || site.adult || site.isAdult) continue;
                enabled.add(key);
                if (!sources.has(key)) sources.set(key,[]);
            }
        }
        // 目录和站内搜索可能各自缺少某个版本。所有站共享一次片库查询，按编号合并。
        const indexed=enabled.size && typeof OpenCatalog!=='undefined'
            ? OpenCatalog.lookup([...enabled],lookup.title).then(hits=>hits.filter(hit=>SourceQuality.matches(lookup,hit))).catch(()=>null)
            : null;
        let done=0,failed=0;
        const progress=()=>{
            count.textContent=rows.length+' 条线路';
            if (!running) status.textContent='正在核对片源 '+done+' / '+sources.size+'，可直接选择已列出的线路';
        };
        const seen=new Map();
        const priority=new Map(direct.map((r,i)=>[r.item,i]));
        function remove(row) {
            rows.splice(rows.indexOf(row),1);
            row.row.remove();
        }
        function add(entry,state) {
            const id=JSON.stringify(entry.data.episodes);
            const previous=seen.get(id);
            if (previous) {
                // 先保留已试播的行，再按原列表顺序取舍，避免慢返回的已知来源重复出现。
                const rank=(item,result)=> (priority.get(item) ?? priority.size) - (result ? priority.size+1 : 0);
                if (previous.testing || rank(previous.item,previous.result)<=rank(entry.hit,state?.result)) {
                    if (state) remove(state);
                    return;
                }
                remove(previous);
            }
            const line=state || makeRow(entry.hit);
            if (!state) rows.push(line);
            seen.set(id,line);
            line.entry=entry;
            line.description.textContent=lineDescription(line.item,entry);
            line.open.replaceChildren(entry.name,line.description);
            if (!line.result) showMeasurement(line);
            line.probe.disabled=!!running;
        }
        progress();
        // 每站依次核对已知编号和补搜到的其他版本。单个编号失效不影响同站其余结果。
        await Library.pool([...sources],6,async ([key,known])=>{
            const task=AbortSignal.any([signal,AbortSignal.timeout(12000)]);
            const ids=new Set();
            let incomplete=false;
            async function load(hit,state) {
                const id=String(hit.vod_id);
                if (ids.has(id) || task.aborted) return;
                ids.add(id);
                try {
                    const entries=await SourceQuality.discover(key,{...lookup,matches:[hit]},task);
                    if (task.aborted || !modal.open) return;
                    if (!entries?.length) {
                        if (state && !state.result) remove(state);
                        return;
                    }
                    const info=entries[0].data.videoInfo;
                    if (!state && (!info.title ||
                        String(info.year || hit.vod_year || '').match(/(?:19|20)\d{2}/)?.[0]!==String(lookup.year) ||
                        mediaKind({type_name:info.type || hit.type_name,source_code:key,vod_remarks:info.remarks})!==kind ||
                        /预告|花絮|解说|成人|伦理/.test([info.type,info.remarks].join(' ')))) return;
                    if (state?.result) {
                        const old=state.result;
                        const match=entries.find(e=>e.url===old.url &&
                            JSON.stringify(e.data.episodes)===JSON.stringify(old.data.episodes));
                        // 详情刷新时地址可能改变。保留已验证的原行，不能把旧实测写给新地址。
                        if (match) entries.splice(entries.indexOf(match),1);
                        entries.unshift(match || old);
                    }
                    entries.forEach((entry,i)=>add(entry,i===0?state:undefined));
                    progress();
                } catch { incomplete=true; }
            }
            try {
                for (const state of known) await load(state.item,state);
                if (!enabled.has(key) || task.aborted) return;
                const indexOnly=API_SITES[key]?.indexOnly && !!indexed;
                async function supplement(hits) {
                    if (!hits && indexOnly) incomplete=true;
                    for (const hit of hits || []) {
                        if (task.aborted) break;
                        if (hit.source_code===key && SourceQuality.matches(lookup,hit)) await load(hit);
                    }
                }
                const jobs=[];
                if (indexed) jobs.push(indexed.then(supplement));
                if (!indexOnly) jobs.push(searchByAPIAndKeyWord(key,SourceQuality.searchTitle(lookup),{
                    signal:task,reusePages:true,onStatus:answered=>{ if (!answered) incomplete=true; }
                }).then(supplement));
                const results=await Promise.allSettled(jobs);
                if (results.some(r=>r.status==='rejected')) incomplete=true;
            } catch { incomplete=true; }
            finally {
                if (incomplete || task.aborted) failed++;
                done++;
                if (!signal.aborted) progress();
            }
        },signal);
        if (signal.aborted || !modal.open) return;
        expanding=false;
        direct=rows.filter(r=>!r.external && !r.entry?.missingFirst);
        best=direct.filter(r=>r.result).sort((a,b)=>SourceTrial.compare(a.result,b.result))[0];
        smart.hidden=!direct.length;
        smart.disabled=false;
        all.disabled=!!running || !rows.length;
        if (!running) for (const r of rows) r.probe.disabled=false;
        const remaining=rows.filter(r=>!r.checked).length;
        all.textContent=remaining===rows.length?'全部检测':remaining?'检测剩余 '+remaining+' 条':'全部重测';
        if (!running) status.textContent='已查 '+sources.size+' 个片源'+(failed?' · '+failed+' 个未查全':'')+
            (rows.length?'，可点「测画质」验证播放':'，未找到匹配的播放地址');
    }

    function choose(state, play=false) {
        const {item,result}=state;
        const info={...item,alternatives:[...new Set(rows.map(r=>r.item))]};
        controller.abort();
        modal.close();
        if (play && result?.data.episodes.length===1) {
            FilmInfo.save(item.source_code,item.vod_id,result.data.videoInfo,info);
            currentEpisodes=result.data.episodes;
            playVideo(result.url,item.vod_name,item.source_code,0,item.vod_id);
        } else {
            const line=state.entry || result;
            const data=line && {...line.data,videoInfo:{...line.data.videoInfo,source_name:line.name}};
            showDetails(String(item.vod_id).replace(/[^\w.-]/g,''),item.vod_name,item.source_code,info,data,catalog);
        }
    }

    function describe(probe,result) {
        const elapsed=(result.ms/1000).toFixed(1);
        probe.replaceChildren(element('span','实测 '+SourceQuality.size(result)),element('small','首帧 '+elapsed+' 秒'));
        probe.title='点击重新试播';
    }
    async function check(state,onPlayable,signal) {
        const {item,probe}=state;
        probe.textContent='试播中…';
        let failure='未能试播';
        state.testing=true;
        state.uhd=false;
        state.checked=false;
        state.result=undefined;
        try {
            if (state.external) {
                const data=await QualitySources.detail(item.source_code,item.vod_id,signal);
                const actual=await probeDecodedResolution(data.episodes[0],8500,signal,{verify:true});
                if (signal.aborted) return;
                probe.textContent=actual.height ? SourceQuality.size(actual) : '未测出尺寸';
                return;
            }
            const result=await SourceTrial.testFilm(item,signal,undefined,result=>{
                if (signal.aborted) return;
                state.result=result;
                describe(probe,result);
                onPlayable(state);
            },state.entry,reason=>{ failure=reason; },()=>{ state.uhd=true; });
            if (signal.aborted) return;
            if (!result) throw new Error('未能试播');
            state.result=result;
            describe(probe,state.result);
        } catch {
            if (!signal.aborted) {
                probe.textContent=failure+' · 重试';
                probe.title='本次检测未通过，点击重新试播';
            }
        }
        finally {
            if (!signal.aborted) {
                state.testing=false;
                state.checked=true;
            }
        }
    }
    async function findBackup(keys,signal) {
        status.textContent=preview.kind==='剧集' ? '正在核对同名同年剧集，试播第 1 集…' : '正在查找并试播同名同年电影…';
        const seen=[...exclude];
        for (const {result} of rows) {
            if (result) seen.push(...result.data.episodes);
        }
        const entry=await PlaybackRecovery.find(keys,preview,signal,async (line,task,sampleMs)=>{
            const sample=await probeDecodedResolution(line.url,sampleMs,task,{
                directOnly:true,verify:true,sample:true,crossOrigin:true,prefer4K:prefer4K()
            });
            if (!sample.playing || !sample.decoded || !Number.isFinite(sample.duration) || sample.duration<60) return false;
            if (best?.result && (preview.kind==='电影' || best.result.data.videoInfo.episodeNumbers?.[best.result.index]===1) &&
                !SourceQuality.compatibleDuration(best.result.duration,sample.duration,0)) return false;
            line.sample=sample;
            return true;
        },seen);
        if (!entry || signal.aborted || !modal.open) return;
        const {hit,sample}=entry;
        if (direct.some(r=>r.item.source_code===entry.key)) return;
        const state=makeRow(hit);
        state.result={...entry,...sample};
        state.checked=true;
        state.probe.disabled=true;
        describe(state.probe,state.result);
        SourceTrial.remember(hit,sample,entry);
        TVSettings.playback(entry.key,hit.vod_id,sample);
        options.push(hit);
        rows.push(state);
        direct.push(state);
        count.textContent=rows.length+' 条线路';
        return state;
    }
    function scan(batch,{lookup=false,allowFallback=false}={}) {
        if (running || controller.signal.aborted || (!batch.length && !lookup)) return running;
        trialController=new AbortController();
        const signal=AbortSignal.any([controller.signal,trialController.signal]);
        all.disabled=true;
        let notify,notifyUHD;
        ready=new Promise(resolve=>{notify=resolve;});
        uhdReady=new Promise(resolve=>{notifyUHD=resolve;});
        if (batch.includes(best)) best=undefined;
        for (const r of rows) r.probe.disabled=true;
        let done=0;
        const progress=()=>{
            const prefix=best ? best.result.name+' 已就绪 · ' : '正在静音试播 ';
            status.textContent=prefix+done+' / '+batch.length+'，可直接点片源手动选择';
        };
        progress();
        function consider(state) {
            if (signal.aborted || state.entry?.missingFirst) return;
            if (!best || SourceTrial.compare(state.result,best.result)<0) {
                best=state;
                if (!smart.disabled) smart.textContent=best.result.data.episodes.length>1?'智能选集':'智能播放';
                notify();
            }
            if (isUHD(state.result)) notifyUHD();
            progress();
        }
        running=Library.pool(batch,3,async state=>{
            await check(state,consider,signal);
            if (signal.aborted) return;
            done++;
            progress();
        },signal).then(async()=>{
            if (signal.aborted || !modal.open) return;
            const need=!expanding && !more.hidden && (lookup || (allowFallback && direct.length && direct.every(r=>r.checked && !r.result)));
            const keys=need ? backupKeys() : [];
            let extra;
            if (keys.length) {
                try { extra=await findBackup(keys,signal); }
                catch { /* 保留原有选项，允许手动重试。 */ }
            }
            if (signal.aborted || !modal.open) return;
            if (extra) consider(extra);
            const ranked=rows.filter(r=>r.result).sort((a,b)=>SourceTrial.compare(a.result,b.result));
            best=ranked.find(r=>!r.entry?.missingFirst);
            for (const r of rows) {
                r.row.classList.toggle('source-best',r===best);
                r.probe.disabled=expanding && !r.entry;
            }
            list.replaceChildren(...[...ranked,...rows.filter(r=>!r.result)].map(r=>r.row));
            const highest=ranked.map(r=>r.result).sort((a,b)=>b.width*b.height-a.width*a.height)[0];
            status.textContent=highest ? '试播通过 '+ranked.length+' 条 · 最高实测 '+formatVideoResolution(highest.width,highest.height)+
                (!best?' · 缺首集，请手动选集':'') : '尚无通过试播的线路，可手动选择或重新检测';
            if (extra) status.textContent='已找到 '+extra.result.name+' · '+(preview.kind==='剧集'?'第 1 集':'正片')+'试播通过';
            else if (keys.length) status.textContent='暂未找到通过试播的备用线路，可重试或选择已有片源';
            if (!smart.disabled) smart.textContent=best?.result.data.episodes.length>1 ? '智能选集' : '智能播放';
            const remaining=rows.filter(r=>!r.checked).length;
            const pending=direct.filter(r=>!r.checked).length;
            if (!best && pending) status.textContent='已测线路未起播，还有 '+pending+' 条可点「智能播放」继续试播';
            all.textContent=remaining?'检测剩余 '+remaining+' 条':'全部重测';
            all.disabled=expanding;
            running=null;
        });
        return running;
    }

    if (allLines && !more.hidden) {
        return expandAll();
    } else if (findNow && backupKeys().length) {
        scan([],{lookup:true});
    } else if (direct.length && localStorage.getItem('autoTestSources')!=='false' && !navigator.connection?.saveData) {
        const initial=ordered(direct);
        scan(initial.slice(0,3),{allowFallback:localStorage.getItem('autoSwitchSource')!=='false'});
    } else {
        status.textContent='可手动选择片源或检测画质';
    }
}

(() => {
    const { button, element, pool } = Library;
    const id = s => document.getElementById(s);
    function preference(box,key,label,initial) {
        const line = element('label',label,'setting-line');
        const input = element('input');
        input.type = 'checkbox';
        input.checked = key==='prefer4K' ? prefer4K() : (localStorage.getItem(key) ?? String(initial))==='true';
        input.onchange = () => {
            localStorage.setItem(key,String(input.checked));
            if (key==='prefer4K' && input.checked) localStorage.removeItem('preferredQualityHeight');
            if (key==='pauseBadSources') updateSelectedApiCount();
        };
        line.append(input);
        box.append(line);
    }
    function configure(box) {
        const list = element('div');
        preference(list,'autoTestSources','打开同片列表时自动试播优选（最多 3 个源）',true);
        preference(list,'prefer4K','智能播放优先 4K，缓冲时允许自动降档',true);
        list.append(element('p','手动选择的画质优先。省流量模式下不主动试播 4K。','feature-help'));
        preference(list,'mergeTitles','合并同名同年份影片',true);
        preference(list,'pauseBadSources','连续失败时暂时停用数据源',true);
        list.append(element('p','接口连续失败或不同影片连续试播失败 3、5、8 次，分别暂停 30 分钟、24 小时、7 天。搜不到片名不计失败。到期后重新参与搜索，也可手动恢复。','feature-help'));
        for (const [key,title,min,max,value] of [
            ['sourcePages','每个源最多搜索页数',1,50,TVSettings.pages()],
            ['sourceSeconds','单个源超时（秒）',3,60,TVSettings.timeout()/1000]
        ]) {
            const line = element('label', title,'setting-line');
            const input = element('input');
            Object.assign(input,{type:'number',min,max,value});
            input.onchange = () => {
                input.value = Math.min(max,Math.max(min, Math.floor(Number(input.value)||value)));
                localStorage.setItem(key,input.value);
            };
            line.append(input);
            list.append(line);
        }
        preference(list,'loadMorePosters','滚动加载更多豆瓣影片',true);
        preference(list,'proxyCover','优先用站点代理加载封面',false);
        list.append(element('p','偏好保存在本机，下次搜索或刷新时生效。','feature-help'));
        box.append(list);
    }
    function dailyReport() {
        const panel=element('details',undefined,'source-report');
        const heading=element('summary','每日片源抽查');
        const note=element('small','正在读取抽查记录…');
        panel.append(heading,note);
        SourceTrial.loadReport().then(report=>{
            if (!report?.total) {
                note.textContent='暂时没有近期记录，仍可在下方手动试播。';
                return;
            }
            const {at,days,sources,passed,total,reviewed,stale,local}=report;
            const date=new Date(at+8*3600000).toISOString().slice(5,16).replace('T',' ');
            heading.textContent='每日片源抽查 · '+(stale?'待更新':sources.size+' 个源 · '+passed+'/'+total+' 次起播');
            note.textContent=date+' 北京时间 · '+(local?'站长本机':'GitHub 执行器')+
                (reviewed?' · 含 '+reviewed+' 次复查':'')+'。'+
                (days===1?'每个来源抽查一部。':'显示近 '+days+' 天起播次数和本轮结果。')+'实际播放以本机为准。';
            const ordered=[...sources].sort((a,b)=>Number(SourceTrial.demoted(b[0]))-Number(SourceTrial.demoted(a[0])) ||
                a[1].passed/a[1].total-b[1].passed/b[1].total);
            for (const [key,row] of ordered) {
                const entry=element('div');
                const parts=[row.passed+'/'+row.total,row.reason];
                if (row.retry) parts.push('复查'+row.retry);
                if (row.size) parts.push(row.size,(row.ms/1000).toFixed(1)+' 秒');
                if (SourceTrial.demoted(key)) parts.push('暂降优先级');
                entry.append(element('span',API_SITES[key].name),element('span',parts.join(' · ')));
                panel.append(entry);
            }
        });
        return panel;
    }

    function trialTools(box, adding=false) {
        const bar=element('div',undefined,'feature-bar');
        const title=element(adding?'input':'textarea');
        const current=document.querySelector('#posterRun .pick strong')?.textContent;
        title.value=(!adding && id('searchInput')?.value.trim()) || current || '南京照相馆';
        title.placeholder=adding?'片名 年份':'星际穿越 2014\n铃芽之旅 2022';
        if (!adding) title.rows=2;
        const selectedOnly=element('input');
        selectedOnly.type='checkbox';
        selectedOnly.checked=true;
        title.setAttribute('aria-label','试播片名');
        const sample=element('label','试播片名','setting-line trial-sample');
        if (!adding) {
            sample.classList.add('trial-list');
            sample.append(element('small','每行一部，最多 5 部。可在片名后加空格和年份。'));
        }
        sample.append(title);
        const status=element('p',adding?'支持 LibreTV、TVBox 和 LunaTV 的 JSON 列表。勾选试播通过的源即可接入。':
            '每个源按片名逐部静音试播，可能消耗较多流量。未命中不计作播放失败。','feature-help');
        const hint=status.textContent;
        status.setAttribute('role','status');
        const body=element('div');
        const filter=element('input');
        filter.type='search';
        filter.placeholder='筛选点播源';
        const raw=element('textarea');
        raw.rows=4;
        raw.placeholder='每行一个 HTTPS 接口，可在地址前写名称和空格。也可粘贴 JSON 源列表。';
        raw.setAttribute('aria-label','待检测点播源');
        const file=element('input');
        file.type='file';
        file.accept='.txt,.json';
        file.setAttribute('aria-label','点播源文件');
        const start=button('批量试播',()=>run());
        const save=button('接入选中源',commit);
        save.className='action-primary';
        let job, rows=[];
        const sites=()=>[...Object.values(API_SITES),...customAPIs];
        const keys=Object.keys(API_SITES).filter(k=>!API_SITES[k].adult).concat(
            customAPIs.map((v,i)=>v.isAdult?null:'custom_'+i).filter(Boolean));
        const siteFor=k=>API_SITES[k] || getCustomApiInfo(k.slice(7));

        function update() {
            const count=rows.filter(row=>row.check.checked && row.passed).length;
            save.disabled=!!job || !count;
            save.textContent='接入选中源（'+count+'）';
        }
        function reset() {
            rows=[];
            body.replaceChildren();
            update();
        }
        function health(key) {
            const info=TVSettings.health[key];
            const parts=[];
            if (API_SITES[key]?.indexOnly) parts.push('片库检索');
            else if (info?.fail) parts.push('接口失败 '+info.fail+' 次');
            else if (info?.ms!=null) parts.push('接口连通 '+info.ms+'ms');
            if (info?.play?.failed?.length) parts.push('试播失败 '+info.play.failed.length+' 部');
            else if (info?.play?.width) parts.push('上次试播 '+info.play.width+'×'+info.play.height);
            if (TVSettings.paused(key)) parts.push('暂停至 '+new Date(TVSettings.until(key)).toLocaleString('zh-CN'));
            return parts.join(' · ') || '未检测';
        }
        function append(site,key) {
            const line=element('div',undefined,adding?'setting-line':'setting-line trial-site');
            const label=element('label');
            const check=element('input');
            check.type='checkbox';
            check.disabled=adding;
            check.checked=!adding && selectedAPIs.includes(key);
            check.onchange=()=>{
                if (adding) return update();
                const native=id(key.startsWith('custom_')?'custom_api_'+key.slice(7):'api_'+key);
                if (native) {native.checked=check.checked;updateSelectedAPIs();}
            };
            label.append(check,' '+site.name);
            const message=element('small',adding?'排队中':health(key));
            const row={line,key,site,check,message};
            rows.push(row);
            if (adding) label.append(element('small',new URL(site.url).hostname));
            line.append(label,message);
            if (!adding) {
                row.test=button('试播',()=>run(row));
                row.restore=button('恢复',()=>{TVSettings.restore(key);message.textContent=health(key);});
                line.append(row.test,row.restore);
            }
            body.append(line);
        }
        function busy(state) {
            selectedOnly.disabled=file.disabled=title.disabled=raw.disabled=filter.disabled=state;
            const recover=bar.querySelector('.trial-restore');
            if (recover) recover.disabled=state;
            for (const row of rows) if (row.test) row.test.disabled=row.restore.disabled=state;
        }
        async function run(single) {
            if (job) return job.abort();
            const queries=SourceTrial.titles(title.value);
            if (!queries.length) return title.focus();
            if (queries.length>5) {
                status.textContent='每次最多检测 5 部影片，请分批输入';
                return title.focus();
            }
            job=new AbortController();
            const {signal}=job;
            start.textContent='停止';
            busy(true);
            try {
                if (adding) {
                    reset();
                    const upload=file.files[0];
                    if (upload && raw.value.trim()) throw new Error('粘贴内容和文件任选一种');
                    if ((upload?.size || raw.value.length)>12*1024*1024) throw new Error('文件不能超过 12 MB');
                    const sources=SourceTrial.candidates(upload ? await upload.text() : raw.value,sites());
                    if (signal.aborted) return;
                    if (!sources.length) throw new Error('列表中的点播源均已存在');
                    if (sources.length>150) throw new Error('每次最多检测 150 个源，请分批导入');
                    for (const site of sources) append(site);
                }
                const batch=single?[single]:rows.filter(row=>!row.line.hidden && (adding || !selectedOnly.checked || row.check.checked));
                if (!batch.length) throw new Error('没有符合条件的源，请调整筛选或勾选数据源');
                const total=batch.length*queries.length;
                let done=0,matched=0,passed=0,uhd=0;
                const progress=()=>{
                    status.textContent='已测 '+done+' / '+total+' · 命中 '+matched+' · 通过 '+passed+' · 实测 4K '+uhd;
                };
                for (const row of batch) {
                    row.passed=false;
                    row.successes=0;
                    row.uhd=0;
                    row.message.textContent='排队中…';
                }
                progress();
                // 每站串行，避免同时请求同一站点。跨站最多并发三个试播。
                await pool(batch,3,async row=>{
                    row.message.replaceChildren();
                    for (const query of queries) {
                        if (signal.aborted) return;
                        const line=element('span','检测中…','trial-result');
                        row.message.append(line);
                        const result=await SourceTrial.check(row.site,query,signal,row.key);
                        if (signal.aborted) return;
                        const ok=!!result.playing;
                        if (result.matched) matched++;
                        if (ok) {
                            passed++;
                            row.successes++;
                            row.passed=true;
                            if (isUHD(result)) { row.uhd++; uhd++; }
                        }
                        if (adding) {
                            row.check.disabled=!ok;
                            row.check.checked=ok;
                        }
                        const parts=[];
                        if (queries.length>1) parts.push(query);
                        if (result.declared) parts.push('源标 4K');
                        parts.push(ok?'实测 '+formatVideoResolution(result.width,result.height):result.reason || '未能试播');
                        if (ok) parts.push('首帧 '+(result.ms/1000).toFixed(1)+' 秒');
                        line.textContent=parts.join(' · ');
                        if (ok) line.classList.add('trial-pass');
                        done++;
                        progress();
                    }
                },signal);
                if (signal.aborted) {
                    for (const row of batch) {
                        if (row.message.textContent==='排队中…') row.message.textContent='已停止';
                        for (const part of row.message.children) if (part.textContent==='检测中…') part.textContent='已停止';
                    }
                    status.textContent+=' · 已停止';
                } else if (!single && !adding) {
                    // 整批结束再排序，检测时不移动勾选框。
                    const ranked=batch.slice().sort((a,b)=>b.successes-a.successes || b.uhd-a.uhd);
                    body.prepend(...ranked.map(row=>row.line));
                }
            } catch (error) {
                status.textContent=error instanceof SyntaxError?'JSON 格式有误，请检查文件':error.message;
            } finally {
                busy(false);
                start.textContent='批量试播';
                job=null;
                update();
            }
        }
        async function commit() {
            const sources=rows.filter(row=>row.check.checked && row.passed).map(row=>row.site);
            if (job || !sources.length || save.disabled) return;
            save.disabled=start.disabled=true;
            busy(true);
            try {
                await Feeds.add({name:'试播通过 · '+new Date().toLocaleDateString('zh-CN'),text:JSON.stringify(sources)});
                reset();
                file.value=raw.value='';
                status.textContent='已接入并启用 '+sources.length+' 个点播源，可在“订阅与直播”管理。';
            } catch (error) { status.textContent=error.message; }
            finally { start.disabled=false;busy(false);update(); }
        }
        if (adding) {
            for (const input of [file,raw,title]) input.oninput=reset;
            bar.append(start,save);
            box.append(sample,raw,file);
            update();
        } else {
            for (const key of keys) append(siteFor(key),key);
            filter.oninput=()=>{
                for (const row of rows) row.line.hidden=!row.site.name.toLowerCase().includes(filter.value.trim().toLowerCase());
            };
            const restore=()=>{
                for (const row of rows) row.message.textContent=health(row.key);
            };
            title.oninput=()=>{restore();status.textContent=hint;};
            const selection=element('label',undefined,'trial-selected');
            selection.append(selectedOnly,' 仅批量检测已勾选的源');
            box.append(dailyReport(),sample,selection);
            const recover=button('全部恢复',()=>{TVSettings.restore();restore();status.textContent=hint;});
            recover.className='trial-restore';
            bar.append(filter,start,recover);
        }
        start.className='action-primary';
        box.append(bar,status,body);
        return ()=>job?.abort();
    }
    function subscriptionTools(box) {
        const form=element('form',undefined,'feed-form');
        const choices=element('div',undefined,'feed-presets');
        const presets=element('section',undefined,'feed-catalog');
        presets.append(element('strong','IPTV-org 频道订阅'),choices,
            element('small','四份频道清单已自动并入直播分类。手动订阅可另存 HTTPS 线路，间隔 24 小时后打开直播时更新。'));
        form.innerHTML='<label>订阅名称<input name="label" placeholder="我的频道"></label>'+
            '<label>订阅或直播地址<input name="url" type="url" placeholder="https://… M3U / JSON / M3U8 / FLV"></label>'+
            '<label>节目单（可选）<input name="guide" type="url" placeholder="XMLTV .xml 或 .xml.gz"></label>'+
            '<label>刷新间隔（天）<input name="days" type="number" min="0" max="365" value="0"></label>'+
            '<label>或选择本地文件<input name="upload" type="file" accept=".m3u,.m3u8,.json,.txt"></label>'+
            '<button type="submit" class="action-primary">添加并检查</button>';
        const status=element('p',undefined,'feature-help');
        status.setAttribute('role','status');
        const body=element('div');
        function draw() {
            body.replaceChildren();
            choices.replaceChildren();
            for (const source of Feeds.presets) {
                const feed=Feeds.feeds.find(f=>f.url===source.url);
                const label=feed ? source.name+(feed.enabled?' · 已添加':' · 启用') : '+ '+source.name;
                const btn=button(label,()=>run(async()=>{
                    if (feed) await Feeds.change(feed);
                    else await Feeds.add({...source,days:1});
                    const item=Feeds.feeds.find(f=>f.url===source.url);
                    return source.name+'已启用 · '+item.count+' 条候选。打开电视直播，点“目录”按来源查看。';
                }));
                btn.disabled=!!feed?.enabled;
                btn.title=source.url;
                choices.append(btn);
            }
            for (const feed of Feeds.feeds) {
                const line=element('div',undefined,'setting-line');
                const label=element('span',feed.name);
                label.append(element('small',feed.vod.length+' 个点播源 · '+feed.count+' 个频道'+(!feed.enabled?' · 已停用':'')));
                line.classList.add('feed-entry');
                line.append(label);
                if (feed.url) {
                    const schedule = button(feed.days ? feed.days+' 天' : '手动', ()=>{
                        const value = prompt('刷新间隔（0 为手动，1–365 为天数）', String(feed.days));
                        if (value === null || !/^\d+$/.test(value) || Number(value)>365) return;
                        feed.days=Number(value);
                        Library.save('mediaFeeds',Feeds.feeds);
                        draw();
                    });
                    schedule.title='调整刷新间隔';
                    line.append(schedule,button('更新',()=>run(()=>Feeds.refresh(feed))));
                }
                line.append(button(feed.enabled?'停用':'启用',()=>run(()=>Feeds.change(feed))),
                    button('删除',()=>{ if (confirm('删除订阅“'+feed.name+'”？')) run(()=>Feeds.change(feed,true)); }));
                body.append(line);
            }
        }
        let busy=false;
        async function run(action) {
            if (busy) return;
            busy=true;
            status.textContent='正在处理…';
            try { const message=await action(); draw(); status.textContent=message || '已保存到本设备'; }
            catch(e) { status.textContent='未更新。'+e.message+'，远程文件需允许浏览器跨域读取。'; }
            finally { busy=false; }
        }
        form.onsubmit=event=>{
            event.preventDefault();
            run(async()=>{
                const values=new FormData(form);
                const file=values.get('upload');
                if (file?.size>12*1024*1024) throw new Error('请选择小于 12 MB 的文件');
                if (file?.size && values.get('url')) throw new Error('请只选文件或网址之一');
                await Feeds.add({name:values.get('label')||file?.name,url:values.get('url').trim(),epg:values.get('guide').trim(),
                    days:values.get('days'),text:file?.size?await file.text():undefined});
                form.reset();
            });
        };
        const bar=element('div',undefined,'feature-bar');
        bar.append(button('导出 LibreTV',()=>Feeds.exportList(false)),button('导出 TVBox',()=>Feeds.exportList(true)));
        box.append(presets,status,body,element('p','支持 M3U、LibreTV 源列表与 TVBox 的公开 HTTPS 接口。0 天表示手动更新。导出包含源地址，请勿分享含密钥的文件。','feature-help'),
            form,bar);
        draw();
    }
    function manage(tab) {
        window.ensurePasswordProtection();
        const { modal,content }=featureDialog('源管理与偏好');
        const nav=element('nav',undefined,'feature-tabs');
        const box=element('div');
        content.append(nav,box);
        let dispose;
        for (const [label,show] of [['点播检测',trialTools],['批量接入',box=>trialTools(box,true)],['订阅与直播',subscriptionTools],['搜索与推荐',configure]]) {
            const btn=button(label,()=>{
                dispose?.();
                for (const b of nav.children) b.setAttribute('aria-pressed',String(b===btn));
                box.replaceChildren();
                dispose=show(box);
            });
            nav.append(btn);
            if (label===tab) btn.click();
        }
        modal.addEventListener('close',()=>dispose?.());
    }
    id('openManager').onclick=()=>manage('点播检测');
    id('liveManage').onclick=()=>manage('订阅与直播');
    id('historySearch').oninput=()=>loadViewingHistory();
})();
