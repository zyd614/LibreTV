// 数据源管理、订阅与同名资源选择。外部数据只作为文本渲染。
function featureDialog(label) {
    const modal = Library.element('dialog', undefined, 'feature-dialog');
    const header = Library.element('header');
    const title = Library.element('h2',label);
    const close = Library.button('关闭', () => modal.close());
    header.append(title,close);
    const content = Library.element('section');
    modal.append(header,content);
    document.body.append(modal);
    modal.addEventListener('close', () => modal.remove(), {once:true});
    modal.showModal();
    return { modal, content };
}

function showYouTubeFilm(film) {
    const {modal, content} = featureDialog(film.name + ' · ' + film.year);
    modal.classList.add('youtube-dialog');
    modal.setAttribute('aria-label',film.name);
    const frame = Library.element('iframe');
    frame.title = film.name + ' · YouTube 播放器';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    const bar = Library.element('div',undefined,'youtube-info');
    const info = Library.element('span');
    const retry = Library.button('重试', () => load(current));
    let current;
    function load(version) {
        current = version;
        info.textContent = 'YouTube · ' + version.channel + ' · 最高 ' + version.resolution;
        frame.src = 'https://www.youtube.com/embed/' + encodeURIComponent(version.id) + '?autoplay=1&playsinline=1&rel=0';
    }
    bar.append(info);
    if (film.backup) {
        const swap = Library.button('换备用线路', () => {
            load(current === film ? film.backup : film);
            swap.textContent = current === film ? '换备用线路' : '换回主线路';
        });
        bar.append(swap);
    }
    bar.append(retry);
    const help = Library.element('p','在播放器设置中选择画质。播放需要能访问 YouTube，部分地区可能受限。','feature-help');
    load(film);
    content.append(frame,bar,help);
    modal.addEventListener('close', () => frame.remove(), {once:true});
}

async function inspectChoice(item, signal) {
    const params = new URLSearchParams({ id: item.vod_id, source: item.source_code });
    if (item.api_url) {
        params.set('source','custom');
        params.set('customApi',item.api_url);
        const detail = getCustomApiInfo(item.source_code.slice(7))?.detail;
        if (detail) params.set('customDetail',detail);
    }
    const started = performance.now();
    const result = await fetch('/api/detail?' + params);
    const data = await result.json();
    const url = data.episodes?.[0];
    if (!url) throw new Error('无播放地址');
    const dimensions = await probeDecodedResolution(url, 8500, signal);
    return { ...dimensions, ms: Math.round(performance.now()-started) };
}

function showSourceChoices(film) {
    const { modal, content } = featureDialog(film.vod_name);
    const bar = Library.element('div',undefined,'feature-bar');
    const text = Library.element('span',film.alternatives.length+' 条线路');
    const list = Library.element('div',undefined,'choice-list');
    const controller = new AbortController();
    modal.addEventListener('close', () => controller.abort(), { once: true });
    const rows = film.alternatives.map(item => {
        const row = Library.element('div',undefined,'choice-row');
        const open = Library.button(item.source_name, () => {
            modal.close();
            showDetails(String(item.vod_id).replace(/[^\w.-]/g,''),item.vod_name,item.source_code,item);
        });
        const sub = [item.type_name,item.vod_year,...(getQualityTags?.(item) || []),item.vod_remarks].filter(x => x && x!=='0').join(' · ');
        open.append(Library.element('small', sub));
        const probe = Library.button('测画质', check);
        const state = { row, height:0, ms:Infinity, check };
        const embedded = API_SITES[item.source_code]?.embedded;
        if (embedded) {
            probe.disabled = true;
            probe.textContent = '播放器内选画质';
            state.height = Number(QualitySources.youtubeFilm(item.vod_id)?.resolution.split('×')[1]) || 0;
        }
        async function check() {
            if (probe.disabled || !modal.open) return;
            probe.disabled = true;
            probe.textContent = '检测中…';
            try {
                Object.assign(state, {decoded:false}, await inspectChoice(item, controller.signal));
                probe.textContent = qualityProbeLabel(state);
                probe.title = state.height
                    ? (state.decoded ? '视频实际尺寸，点击重试' : '清单最高分辨率，点击重试')
                    : '源没有声明分辨率，已尝试从实际解码结果读取，点击重试';
            } catch { Object.assign(state, {height:0, ms:Infinity}); probe.textContent = '检测失败 · 重试'; }
            finally { probe.disabled = false; }
        }
        row.append(open,probe);
        list.append(row);
        return state;
    });
    const all = Library.button('检测并排序', async () => {
        all.disabled=true;
        await Library.pool(rows,3,row=>row.check(),controller.signal);
        rows.sort((a,b) => b.height-a.height || a.ms-b.ms);
        list.replaceChildren(...rows.map(v=>v.row));
        all.disabled=false;
    });
    bar.append(text,all);
    content.append(bar,list);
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
    function vodTools(box) {
        const bar = element('div',undefined,'feature-bar');
        const filter = element('input');
        filter.type='search';
        filter.placeholder='筛选点播源';
        const body = element('div');
        const all = Object.keys(API_SITES).filter(k=>!API_SITES[k].adult).concat(
            customAPIs.map((v,i)=>v.isAdult?null:'custom_'+i).filter(Boolean));
        const site = k => API_SITES[k] || getCustomApiInfo(k.slice(7));
        const visible = () => all.filter(k=>site(k).name.toLowerCase().includes(filter.value.toLowerCase().trim()));
        let job;
        function render() {
            body.replaceChildren();
            for (const key of visible()) {
                const name = site(key).name;
                const info = TVSettings.health[key];
                const state = site(key).embedded ? '本地片目 · 播放时连接 YouTube' :
                    TVSettings.paused(key) ? '暂停至 '+new Date(info.until).toLocaleString('zh-CN') :
                    info?.fail ? '失败 '+info.fail+' 次' : info ? '可用 · '+info.ms+'ms' : '未检测';
                const line = element('div',undefined,'setting-line');
                const label = element('label');
                const check = element('input');
                check.type='checkbox';
                check.checked=selectedAPIs.includes(key);
                check.onchange=()=>{
                    const native = document.querySelector(key.startsWith('custom_')?'#custom_api_'+key.slice(7):'#api_'+key);
                    if (native) { native.checked=check.checked; updateSelectedAPIs(); }
                };
                label.append(check,' '+name,element('small',state));
                line.append(label);
                if (!site(key).embedded) line.append(button('检测',()=>probe(key)),button('恢复',()=>{TVSettings.restore(key);render();}));
                body.append(line);
            }
        }
        async function probe(key) {
            const started=performance.now();
            let ok=false;
            try {
                const data = site(key);
                const signal = AbortSignal.timeout(10000);
                if (data.qualitySource) {
                    const sample = { archive:'Night.Of.The.Living.Dead_1080p', loc:'2023600647', blender:'0eb052d0-fd51-43e6-aa33-ecdbf77a5d40', nasa:'20220-2' };
                    const entry = await QualitySources.detail(key, sample[key], signal);
                    ok = !!entry.episodes?.length && (key !== 'nasa' || !!(await probeDecodedResolution(entry.episodes[0], 9500, signal)).height);
                } else {
                    const url = await window.ProxyAuth.proxifyUrl((data.api || data.url)+API_CONFIG.search.path+encodeURIComponent('三体'));
                    const resp = await fetch(url,{signal});
                    ok=resp.ok && Array.isArray((await readCmsResponse(resp))?.list);
                }
            } catch {}
            TVSettings.record(key,ok,Math.round(performance.now()-started));
            if (!job) render();
        }
        filter.oninput=render;
        const batch=button('批量检测',async()=>{
            if (job) return job.abort();
            job=new AbortController();
            const keys=visible().filter(key=>!site(key).embedded);
            let completed=0;
            batch.textContent='停止';
            await pool(keys,4,async key=>{
                await probe(key);
                batch.textContent='停止 '+(++completed)+'/'+keys.length;
            },job.signal);
            batch.textContent='批量检测';
            job=null;
            render();
        });
        bar.append(filter,batch,button('全部恢复',()=>{ TVSettings.restore();render(); }));
        box.append(bar,body);
        render();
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
        for (const [label,show] of [['点播检测',vodTools],['订阅与直播',subscriptionTools],['搜索与推荐',configure]]) {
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
        const { modal, content } = featureDialog('蓝光与 4K 电影');
        modal.classList.add('cinema-dialog');
        modal.addEventListener('close', () => {
            if (location.hash === '#cinema') history.replaceState(history.state, '', location.pathname + location.search);
        }, {once:true});
        const nav = element('nav',undefined,'feature-tabs');
        nav.setAttribute('aria-label','电影版本');
        const list = element('div',undefined,'cinema-list');
        const films = QualitySources.originals();
        const search = element('input');
        search.type = 'search';
        search.placeholder = '搜索片名、年份或音轨';
        search.setAttribute('aria-label',search.placeholder);
        const controls = element('div',undefined,'cinema-filters');
        const hint = element('p',undefined,'feature-help');
        hint.setAttribute('aria-live','polite');
        const filter = element('label');
        const lossless = element('input');
        lossless.type = 'checkbox';
        filter.append(lossless,'仅无损音轨');
        controls.append(hint,filter);
        const groups = ['全部','4K','蓝光','2160p','短片','原始文件'];
        const notes = {
            '全部':'YouTube 影片可直接在站内播放。',
            '4K':'宽度 ≥ 3840 像素，升频版已标注。',
            '蓝光':'无损音轨包括 FLAC、LPCM 和 DTS-HD MA。',
            '2160p':'画面高度为 2160 像素，保留原画幅，宽度小于 3840 像素。',
            '短片':'Blender 开放电影短片，单独列出。',
            '原始文件':'ISO 镜像和压缩包需下载后打开。'
        };
        let active = '全部';
        content.append(search,nav,controls,list);
        function filmRow(film) {
            const row = element('div',undefined,'choice-row');
            const versions = element('div');
            for (const version of [film,...(film.variants || [])]) {
                const open = button(version === film ? film.name : '', () => {
                    if (version.source !== 'youtube') modal.close();
                    if (id('settingsPanel').classList.contains('show')) toggleSettings();
                    showDetails(version.id, film.name, version.source);
                });
                if (film.year && version === film) open.append(element('span',film.year));
                const label = element('small',version.files);
                open.setAttribute('aria-label',film.name + ' ' + version.files);
                open.append(label);
                versions.append(open);
            }
            row.append(versions);
            return row;
        }
        const normalize = text => text.normalize('NFKC').toLowerCase().replace(/[\s’'《》-]/g,'');
        function render() {
            const term = normalize(search.value);
            filter.hidden = !['全部','4K','蓝光'].includes(active);
            const onlyLossless = !filter.hidden && lossless.checked;
            const items = [];
            for (const film of films) {
                if (film.group !== active) continue;
                const [first,...variants] = [film,...(film.variants || [])].filter(v =>
                    (!onlyLossless || v.lossless) && (!term || [v.name,v.year,v.files,...(v.terms || [])]
                        .some(value => value && normalize(value).includes(term))));
                if (first) items.push({...first,variants});
            }
            hint.textContent = term || onlyLossless ? '找到 ' + items.length + ' 部' : notes[active];
            list.replaceChildren(...items.map(filmRow));
            list.scrollTop = 0;
        }
        search.oninput = render;
        lossless.onchange = render;
        for (const group of groups) {
            const items = films.filter(f => f.group === group);
            const tab = button(group+' · '+items.length, () => {
                active = group;
                for (const b of nav.children) b.setAttribute('aria-pressed',String(tab===b));
                render();
            });
            nav.append(tab);
        }
        nav.children[groups.indexOf(active)].click();
    };
    id('liveManage').onclick=()=>manage('订阅与直播');
    id('historySearch').oninput=()=>loadViewingHistory();
})();
