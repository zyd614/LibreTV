// 数据源管理、订阅与同名资源选择。外部数据只作为文本渲染。
function showSourceChoices(film) {
    const { modal, content } = featureDialog(film.vod_name);
    const {element, button} = Library;
    const bar = element('div',undefined,'feature-bar');
    const status = element('p',undefined,'feature-help');
    status.setAttribute('role','status');
    const list = element('div',undefined,'choice-list');
    const controller = new AbortController();
    const {signal}=controller;
    modal.addEventListener('close', () => controller.abort(), {once:true});
    let best, running, ready;
    const rows = film.alternatives.map(item => {
        const row = element('div',undefined,'choice-row');
        const site = API_SITES[item.source_code];
        const state = {row,item,external:!!site?.qualitySource};
        const open = button(item.source_name, () => choose(state));
        const sub = [item.type_name,item.vod_year,...getQualityTags(item),item.vod_remarks].filter(x => x && x!=='0').join(' · ');
        open.append(element('small',sub));
        const probe = button('测画质', async () => {
            if (running) return;
            await scan([state]);
        });
        if (site?.embedded) {
            probe.disabled = true;
            probe.textContent = '播放器内选画质';
        }
        row.append(open,probe);
        list.append(row);
        return Object.assign(state,{probe,embedded:!!site?.embedded});
    });
    const direct=rows.filter(r=>!r.external);
    const all=button('全部检测',()=>scan(rows.filter(r=>!r.embedded)));
    const smart=button('智能播放',async()=>{
        smart.disabled=true;
        smart.textContent='优选中…';
        try {
            if (running && !best?.result) await Promise.race([running,ready]);
            if (!best && modal.open) {
                const pending=direct.filter(r=>!r.checked);
                const finished=scan(pending.length ? pending : direct);
                await Promise.race([finished,ready]);
            }
            if (best && modal.open) choose(best,true);
        } finally {
            smart.disabled=false;
            smart.textContent=best?.result.data.episodes.length>1?'智能选集':'智能播放';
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
        if (play && result?.data.episodes.length===1) {
            FilmInfo.save(item.source_code,item.vod_id,result.data.videoInfo,info);
            currentEpisodes=result.data.episodes;
            playVideo(result.url,item.vod_name,item.source_code,0,item.vod_id);
        } else {
            showDetails(String(item.vod_id).replace(/[^\w.-]/g,''),item.vod_name,item.source_code,info,result?.data);
        }
    }

    async function check(state) {
        const {item,probe}=state;
        probe.textContent='试播中…';
        state.result=undefined;
        try {
            if (state.external) {
                const data=await QualitySources.detail(item.source_code,item.vod_id,signal);
                const actual=await probeDecodedResolution(data.episodes[0],8500,signal);
                probe.textContent=actual.height ? SourceQuality.size(actual) : '未测出尺寸';
                return;
            }
            state.result=await SourceTrial.testFilm(item,signal);
            if (!state.result) throw new Error('未能试播');
            probe.textContent=qualityProbeLabel(state.result);
            probe.title='实际解码尺寸和首帧耗时，点击重新试播';
        } catch { probe.textContent='未能试播 · 重试'; }
        finally { state.checked=true; }
    }
    function scan(batch) {
        if (running || signal.aborted || !batch.length) return running;
        all.disabled=true;
        let notify;
        ready=new Promise(resolve=>{notify=resolve;});
        if (batch.includes(best)) best=undefined;
        for (const r of rows) r.probe.disabled=true;
        let done=0;
        const progress=()=>{
            const prefix=best ? best.result.name+' 已就绪 · ' : '正在静音试播 ';
            status.textContent=prefix+done+' / '+batch.length+'，可直接点片源手动选择';
        };
        progress();
        running=Library.pool(batch,3,async state=>{
            await check(state);
            if (signal.aborted) return;
            done++;
            if (state.result && SourceTrial.score(state.result)>SourceTrial.score(best?.result)) {
                best=state;
                smart.textContent=best.result.data.episodes.length>1?'智能选集':'智能播放';
                notify();
            }
            progress();
        },signal).then(()=>{
            if (signal.aborted) return;
            const ranked=rows.filter(r=>r.result).sort((a,b)=>SourceTrial.score(b.result)-SourceTrial.score(a.result));
            best=ranked[0];
            for (const r of rows) {
                r.row.classList.toggle('source-best',r===best);
                r.probe.disabled=r.embedded;
            }
            list.replaceChildren(...[...ranked,...rows.filter(r=>!r.result)].map(r=>r.row));
            status.textContent=best ? '推荐 '+best.result.name+' · '+qualityProbeLabel(best.result)+
                (best.result.data.episodes.length>1?' · 按首集试播':'') : '尚无通过试播的线路，可手动选择或重新检测';
            if (!smart.disabled) smart.textContent=best?.result.data.episodes.length>1 ? '智能选集' : '智能播放';
            all.disabled=false;
            running=null;
        });
        return running;
    }

    if (direct.length && localStorage.getItem('autoTestSources')!=='false' && !navigator.connection?.saveData) {
        const initial=direct.slice().sort((a,b)=>SourceTrial.order({key:a.item.source_code,ms:0},{key:b.item.source_code,ms:0}));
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
        input.checked = (localStorage.getItem(key) ?? String(initial))==='true';
        input.onchange = () => localStorage.setItem(key,String(input.checked));
        line.append(input);
        box.append(line);
    }
    function configure(box) {
        const list = element('div');
        preference(list,'autoTestSources','打开同片列表时自动试播优选（最多 3 个源）',true);
        preference(list,'mergeTitles','合并同名同年份影片',true);
        preference(list,'pauseBadSources','连续失败时暂时停用数据源',false);
        list.append(element('p','连续失败 3、5、8 次时，分别暂停 30 分钟、24 小时、7 天。搜不到片名不会计入失败。','feature-help'));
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
            '按完整片名检查搜索、详情和画面。未匹配不算故障，馆藏使用各自样片。','feature-help');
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
            if (siteFor(key).embedded) return '嵌入播放 · YouTube';
            if (TVSettings.paused(key)) return '暂停至 '+new Date(info.until).toLocaleString('zh-CN');
            return info?.fail ? '接口失败 '+info.fail+' 次' : info ? '接口连通 · '+info.ms+'ms' : '未检测';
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
            else if (!site.embedded) {
                row.test=button('试播',()=>run(row));
                line.append(row.test,button('恢复',()=>{TVSettings.restore(key);message.textContent=health(key);}));
            }
            body.append(line);
        }
        async function probe(row,signal) {
            const {site,key}=row;
            if (!site.qualitySource) return SourceTrial.check(site,title.value.trim(),signal,key);
            const samples={archive:'Night.Of.The.Living.Dead_1080p',loc:'2023600647',
                blender:'0eb052d0-fd51-43e6-aa33-ecdbf77a5d40',nasa:'20220-2'};
            try {
                const timer=AbortSignal.timeout(15000);
                const scoped=AbortSignal.any ? AbortSignal.any([signal,timer]) : timer;
                const entry=await QualitySources.detail(key,samples[key],scoped);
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
                const batch=single?[single]:rows.filter(row=>!row.line.hidden && !row.site.embedded);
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
                    } else if (row.passed) TVSettings.record(row.key,true,result.ms);
                    if (row.passed) passed++;
                    row.message.textContent=row.passed?'已试播 · '+qualityProbeLabel(result):result.reason || '未能试播';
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
    id('openCinema').onclick=id('openOriginals').onclick=()=>{
        window.ensurePasswordProtection();
        const {modal,content}=featureDialog('蓝光与 4K 电影');
        modal.classList.add('cinema-dialog');
        let active=location.hash==='#cinema-4k'?'4K':'全部';
        let films,job;
        const controller=new AbortController();
        modal.addEventListener('close',()=>{
            controller.abort();
            job?.abort();
            if (['#cinema','#cinema-4k'].includes(location.hash)) history.replaceState(history.state,'',location.pathname+location.search);
        },{once:true});
        const nav=element('nav',undefined,'feature-tabs');
        nav.setAttribute('aria-label','电影版本');
        const list=element('div',undefined,'cinema-list');
        const searchBar=element('div',undefined,'cinema-query');
        const search=element('input');
        search.type='search';
        search.placeholder='搜片名、年份或音轨';
        search.setAttribute('aria-label',search.placeholder);
        const scan=button('查找超高清',async()=>{
            if (job) return job.abort();
            job=new AbortController();
            scan.textContent='停止查找';
            search.disabled=true;
            try {
                await Cinema.scan(selectedAPIs,search.value,job.signal,text=>{notice.textContent=text;},genre.value);
                if (job.signal.aborted) notice.textContent='已停止，已确认的版本会保留 7 天。';
            } catch { notice.textContent='查询未完成，请稍后重试。'; }
            finally {
                job=null;
                scan.textContent='查找超高清';
                search.disabled=false;
                if (modal.open) reload();
            }
        });
        scan.title='从已选点播源查找超高清电影，最多静音试播 12 条。输入完整片名可指定影片。';
        const notice=element('p','','feature-help cinema-notice');
        notice.setAttribute('role','status');
        searchBar.append(search,scan);
        const selectors=element('div',undefined,'cinema-selectors');
        function selector(name) {
            const select=element('select');
            select.setAttribute('aria-label',name);
            select.onchange=render;
            selectors.append(select);
            return select;
        }
        const year=selector('年份'), area=selector('地区'), genre=selector('类型'), sort=selector('排序');
        sort.append(new Option('最新优先','new'),new Option('最早优先','old'),new Option('默认顺序',''));
        const controls=element('div',undefined,'cinema-filters');
        const count=element('span');
        count.setAttribute('aria-live','polite');
        const filter=element('label');
        const lossless=element('input');
        lossless.type='checkbox';
        lossless.onchange=render;
        filter.append(lossless,'仅无损音轨');
        const reset=button('重置',()=>{
            search.value=year.value=area.value=genre.value='';
            lossless.checked=false;
            sort.value='new';
            if (!job) notice.textContent='';
            render();
        });
        controls.append(count,filter,reset);
        const notes={
            '全部':'已确认的超高清版本自动收录在本机，保留 7 天。',
            '4K':'画面宽度至少 3840 像素，升频版另有标注。',
            '蓝光':'无损音轨包括 FLAC、LPCM 和 DTS-HD MA。',
            '2160p':'高度 2160 像素，宽度小于 3840 像素。',
            '短片':'Blender 开放电影短片。',
            '原始文件':'ISO 镜像和压缩包需下载后打开。'
        };
        const tip=element('p',undefined,'feature-help');
        const clear=button('清除本机实测',()=>{
            Cinema.clear();
            notice.textContent='已清除本机实测记录。';
            reload();
        });
        const footer=element('div',undefined,'cinema-footer');
        footer.append(tip,clear);
        content.append(nav,searchBar,notice,selectors,controls,list,footer);

        async function playLocal(v,open) {
            open.disabled=true;
            notice.textContent='正在核对片源和实际播放尺寸…';
            const hit={vod_id:v.id,vod_name:v.name,vod_year:v.year,source_code:v.source,
                type_name:'电影',vod_area:v.areas.join('/'),vod_class:v.genres.join('/')};
            try {
                const result=await SourceTrial.testFilm(hit,controller.signal,undefined,true);
                if (!modal.open) return;
                if (!result || Cinema.quality(result)!==Cinema.quality(v)) {
                    notice.textContent='这个版本暂时无法按原画质播放，请换一个版本。';
                    return;
                }
                FilmInfo.save(v.source,v.id,result.data.videoInfo,hit);
                currentEpisodes=result.data.episodes;
                playVideo(result.url,v.name,v.source,0,v.id,result.width+'x'+result.height);
            } catch { notice.textContent='片源暂时不可用，请稍后重试。'; }
            finally { open.disabled=false; }
        }
        function filmRow(film) {
            const row=element('div',undefined,'choice-row');
            const versions=element('div');
            for (const v of [film,...film.variants]) {
                const open=button(v===film?film.name:'',()=>{
                    if (v.local) return playLocal(v,open);
                    if (v.source!=='youtube') modal.close();
                    if (id('settingsPanel').classList.contains('show')) toggleSettings();
                    showDetails(v.id,film.name,v.source);
                });
                if (v===film && v.year) {
                    open.append(element('span',[v.year,v.areas[0],v.genres.slice(0,2).join(' / ')].filter(Boolean).join(' · ')));
                }
                open.setAttribute('aria-label',film.name+' '+v.files);
                open.append(element('small',v.files));
                versions.append(open);
            }
            row.append(versions);
            return row;
        }
        function render() {
            const long=['全部','4K','2160p','蓝光'].includes(active);
            selectors.hidden=!long;
            filter.hidden=!long || active==='2160p';
            scan.hidden=!long && !job;
            const items=Cinema.select(films,{group:active,query:search.value,lossless:!filter.hidden && lossless.checked,
                year:long&&year.value,area:long&&area.value,genre:long&&genre.value,sort:long&&sort.value});
            count.textContent=items.length+' 部 · '+items.reduce((n,item)=>n+item.variants.length+1,0)+' 个版本';
            tip.textContent=notes[active];
            list.replaceChildren(...items.map(filmRow));
            if (!items.length) list.append(element('p','当前条件下没有匹配的影片，试试重置筛选。','cinema-empty'));
            list.scrollTop=0;
        }
        function reload() {
            films=Cinema.catalog(selectedAPIs);
            const versions=films.filter(f=>f.group==='全部').flatMap(f=>[f,...f.variants]);
            function options(select,name,values) {
                const previous=select.value;
                const choices=[...new Set(values.filter(Boolean))];
                select.replaceChildren(new Option('全部'+name,''),...choices.map(v=>new Option(v,v)));
                if (choices.includes(previous)) select.value=previous;
            }
            options(year,'年份',versions.map(f=>f.year).sort().reverse());
            options(area,'地区',versions.flatMap(f=>f.areas));
            options(genre,'类型',versions.flatMap(f=>f.genres));
            clear.hidden=!versions.some(v=>v.local);
            nav.replaceChildren();
            for (const group of Cinema.groups) {
                const total=films.filter(f=>f.group===group).length;
                const tab=button(group+' · '+total,()=>{
                    active=group;
                    for (const b of nav.children) b.setAttribute('aria-pressed',String(tab===b));
                    render();
                });
                tab.setAttribute('aria-pressed',String(active===group));
                nav.append(tab);
            }
            render();
        }
        search.oninput=()=>{
            notice.textContent='';
            render();
        };
        reload();
    };
    id('liveManage').onclick=()=>manage('订阅与直播');
    id('historySearch').oninput=()=>loadViewingHistory();
})();
