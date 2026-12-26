// 数据源管理、订阅与同名资源选择。外部数据只作为文本渲染。
function showSourceChoices(film, catalog, onReturn) {
    const { modal, content } = featureDialog(film.vod_name, catalog ? '返回片库' : '关闭');
    const {element, button} = Library;
    const bar = element('div',undefined,'feature-bar');
    const status = element('p',undefined,'feature-help');
    status.setAttribute('role','status');
    const list = element('div',undefined,'choice-list');
    const controller = new AbortController();
    const {signal}=controller;
    modal.addEventListener('close', () => { controller.abort(); onReturn?.(); }, {once:true});
    let best, running, ready, uhdReady;
    const rows = film.alternatives.map(item => {
        const row = element('div',undefined,'choice-row');
        const site = API_SITES[item.source_code];
        const state = {row,item,external:!!site?.qualitySource};
        const open = button(item.source_name, () => choose(state));
        const tags=getQualityTags(item).map(tag=>tag==='4K'?'源标 4K':tag);
        const sub = [item.type_name==='4K电影'?'电影':item.type_name,item.vod_year,...tags,listingRemarks(item)]
            .filter(x => x && x!=='0').join(' · ');
        open.append(element('small',sub));
        const probe = button('测画质', async () => {
            if (running) return;
            await scan([state]);
        });
        const previous=SourceTrial.measured(item);
        if (previous) {
            probe.textContent='上次 '+SourceQuality.size(previous);
            probe.title='本页最近 15 分钟内试播的画面尺寸，点击重测';
        }
        row.append(open,probe);
        list.append(row);
        return Object.assign(state,{probe});
    });
    const direct=rows.filter(r=>!r.external);
    const ordered=batch=>batch.slice().sort((a,b)=>{
        const hint=r=>{
            if (!prefer4K()) return 0;
            const previous=SourceTrial.measured(r.item);
            return previous ? (isUHD(previous)?2:0) : Number(getQualityTags(r.item).includes('4K'));
        };
        return hint(b)-hint(a) || SourceTrial.order({key:a.item.source_code,ms:0},{key:b.item.source_code,ms:0});
    });
    const all=button('全部检测',()=>{
        const remaining=rows.filter(r=>!r.checked);
        scan(remaining.length?remaining:rows);
    });
    const smart=button('智能播放',async()=>{
        smart.disabled=true;
        smart.textContent='优选中…';
        try {
            if (running && !best?.result) await Promise.race([running,ready]);
            if (!best && modal.open) {
                const pending=direct.filter(r=>!r.checked);
                const finished=scan(ordered(pending.length ? pending : direct));
                await Promise.race([finished,ready]);
            }
            if (best && modal.open && prefer4K() && !isUHD(best.result)) {
                // 有可播保底后，给更高规格的线路一个短窗口。不要让慢源一直阻塞起播。
                smart.textContent='寻找 4K…';
                let timer;
                const deadline=new Promise(resolve=>{timer=setTimeout(resolve,2500);});
                if (!running) scan(ordered(direct.filter(r=>!r.checked)).slice(0,3));
                if (running) await Promise.race([running,uhdReady,deadline]);
                clearTimeout(timer);
            }
            if (best && modal.open) choose(best,true);
        } finally {
            smart.disabled=false;
            smart.textContent=best?.result?.data.episodes.length>1?'智能选集':'智能播放';
        }
    });
    smart.className='action-primary';
    smart.hidden=!direct.length;
    bar.append(element('span',rows.length+' 个片源'),all,smart);
    content.append(bar,status,list);

    function choose(state, play=false) {
        const {item,result}=state;
        const info={...item,alternatives:film.alternatives};
        controller.abort();
        modal.close();
        catalog?.close();
        if (play && result?.data.episodes.length===1) {
            FilmInfo.save(item.source_code,item.vod_id,result.data.videoInfo,info);
            currentEpisodes=result.data.episodes;
            playVideo(result.url,item.vod_name,item.source_code,0,item.vod_id);
        } else {
            showDetails(String(item.vod_id).replace(/[^\w.-]/g,''),item.vod_name,item.source_code,info,result?.data);
        }
    }

    function describe(probe,result) {
        const elapsed=(result.ms/1000).toFixed(1);
        probe.replaceChildren(element('span','实测 '+SourceQuality.size(result)),element('small','首帧 '+elapsed+' 秒'));
        probe.title='点击重新试播';
    }
    async function check(state,onPlayable) {
        const {item,probe}=state;
        probe.textContent='试播中…';
        state.result=undefined;
        try {
            if (state.external) {
                const data=await QualitySources.detail(item.source_code,item.vod_id,signal);
                const actual=await probeDecodedResolution(data.episodes[0],8500,signal,{verify:true});
                probe.textContent=actual.height ? SourceQuality.size(actual) : '未测出尺寸';
                return;
            }
            state.result=await SourceTrial.testFilm(item,signal,undefined,result=>{
                state.result=result;
                describe(probe,result);
                onPlayable(state);
            });
            if (!state.result) throw new Error('未能试播');
            describe(probe,state.result);
        } catch { probe.textContent='未能试播 · 重试'; }
        finally { state.checked=true; }
    }
    function scan(batch) {
        if (running || signal.aborted || !batch.length) return running;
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
            if (signal.aborted) return;
            if (!best || SourceTrial.compare(state.result,best.result)<0) {
                best=state;
                if (!smart.disabled) smart.textContent=best.result.data.episodes.length>1?'智能选集':'智能播放';
                notify();
            }
            if (isUHD(state.result)) notifyUHD();
            progress();
        }
        running=Library.pool(batch,3,async state=>{
            await check(state,consider);
            if (signal.aborted) return;
            done++;
            progress();
        },signal).then(()=>{
            if (signal.aborted) return;
            const ranked=rows.filter(r=>r.result).sort((a,b)=>SourceTrial.compare(a.result,b.result));
            best=ranked[0];
            for (const r of rows) {
                r.row.classList.toggle('source-best',r===best);
                r.probe.disabled=false;
            }
            list.replaceChildren(...[...ranked,...rows.filter(r=>!r.result)].map(r=>r.row));
            const highest=ranked.map(r=>r.result).sort((a,b)=>b.width*b.height-a.width*a.height)[0];
            status.textContent=best ? '试播通过 '+ranked.length+' 条 · 最高实测 '+formatVideoResolution(highest.width,highest.height)+
                (best.result.data.episodes.length>1?' · 按首集试播':'') : '尚无通过试播的线路，可手动选择或重新检测';
            if (!smart.disabled) smart.textContent=best?.result.data.episodes.length>1 ? '智能选集' : '智能播放';
            const remaining=rows.filter(r=>!r.checked).length;
            all.textContent=remaining?'检测剩余 '+remaining+' 条':'全部重测';
            all.disabled=false;
            running=null;
        });
        return running;
    }

    if (direct.length && localStorage.getItem('autoTestSources')!=='false' && !navigator.connection?.saveData) {
        const initial=ordered(direct);
        scan(initial.slice(0,3));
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
    function trialTools(box, adding=false) {
        const bar=element('div',undefined,'feature-bar');
        const title=element('input');
        title.value='南京照相馆';
        title.setAttribute('aria-label','试播片名');
        const sample=element('label','试播片名','setting-line trial-sample');
        sample.append(title);
        const status=element('p',adding?'支持 LibreTV、TVBox 和 LunaTV 的 JSON 列表。勾选试播通过的源即可接入。':
            '按片名检查搜索、详情和实际播放。目录源未匹配时改用该站收录样片，未匹配不计失败。','feature-help');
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
            const line=element('div',undefined,'setting-line');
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
            else label.append(message);
            line.append(label);
            if (adding) line.append(message);
            else {
                row.test=button('试播',()=>run(row));
                line.append(row.test,button('恢复',()=>{TVSettings.restore(key);message.textContent=health(key);}));
            }
            body.append(line);
        }
        async function probe(row,signal) {
            const {site,key}=row;
            if (site.indexOnly) {
                try {
                    const hit=await OpenCatalog.sample(key,title.value.trim());
                    if (!hit) return {reason:'暂无收录样片'};
                    const result=await SourceTrial.testFilm(hit,signal);
                    return {...result,sampleName:hit.vod_name,reason:'样片未能试播'};
                } catch { return {reason:'目录或详情暂不可用'}; }
            }
            if (!site.qualitySource) return SourceTrial.check(site,title.value.trim(),signal,key);
            const samples={loc:'2023600647',nasa:'20220-2'};
            try {
                const timer=AbortSignal.timeout(15000);
                const scoped=AbortSignal.any ? AbortSignal.any([signal,timer]) : timer;
                const sample=samples[key] || (await QualitySources.search(key,title.value.trim(),{signal:scoped}))[0]?.vod_id;
                if (!sample) return {reason:'未找到匹配的影片'};
                const entry=await QualitySources.detail(key,sample,scoped);
                if (entry.episodes?.length) return await probeDecodedResolution(entry.episodes[0],9000,scoped,
                    {directOnly:true,verify:true,sample:true});
            } catch {}
            return {reason:'馆藏样片未通过'};
        }
        function busy(state) {
            file.disabled=title.disabled=raw.disabled=filter.disabled=state;
            for (const row of rows) if (row.test) row.test.disabled=state;
        }
        async function run(single) {
            if (job) return job.abort();
            if (!title.value.trim()) return title.focus();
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
                const batch=single?[single]:rows.filter(row=>!row.line.hidden);
                let done=0,passed=0;
                const progress=()=>{status.textContent='已检测 '+done+' / '+batch.length+' 个源，试播通过 '+passed+' 个';};
                progress();
                await pool(batch,3,async row=>{
                    row.message.textContent='检测中…';
                    const result=await probe(row,signal);
                    if (signal.aborted) return;
                    row.passed=!!result.playing;
                    if (adding) {
                        row.check.disabled=!row.passed;
                        row.check.checked=row.passed;
                    } else if (row.passed && row.site.qualitySource) TVSettings.record(row.key,true,result.ms);
                    if (row.passed) passed++;
                    row.message.textContent=row.passed?'已试播 · '+qualityProbeLabel(result):result.reason || '未能试播';
                    if (result.sampleName) row.message.textContent+=' · '+result.sampleName;
                    if (!adding && !row.passed) row.message.textContent+=' · '+health(row.key);
                    done++;
                    progress();
                },signal);
                if (signal.aborted) {
                    for (const row of batch) if (['检测中…','排队中'].includes(row.message.textContent)) row.message.textContent='已停止';
                    status.textContent+=' · 已停止';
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
            title.oninput=restore;
            bar.append(filter,start,button('全部恢复',()=>{TVSettings.restore();restore();}));
            box.append(sample);
        }
        box.append(bar,status,body);
        return ()=>job?.abort();
    }
    function subscriptionTools(box) {
        const form=element('form',undefined,'feed-form');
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
            for (const feed of Feeds.feeds) {
                const line=element('div',undefined,'setting-line');
                const label=element('span',feed.name);
                label.append(element('small',feed.vod.length+' 个点播源 · '+feed.count+' 个频道'+(!feed.enabled?' · 已停用':'')));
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
            try { await action(); draw(); status.textContent='已保存到本设备'; }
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
        box.append(element('p','支持 M3U、LibreTV 源列表与 TVBox 的公开 HTTPS 接口。0 天表示手动更新。导出包含源地址，请勿分享含密钥的文件。','feature-help'),
            form,status,body,bar);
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
