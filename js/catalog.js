// 索引只含条目编号。站内播放始终重新取详情，外部分享不参与自动选源。
const OpenCatalog = (() => {
    const {element,button}=Library;
    const nav=document.querySelector('.catalog-links');
    const feeds=['Quark_Movies','Aliyun_4K_Movies','bdwpzhpd','ucwpzy'];
    const drives=new Map([
        ['pan.quark.cn','夸克'],['pan.baidu.com','百度网盘'],['www.alipan.com','阿里云盘'],
        ['www.aliyundrive.com','阿里云盘'],['drive.uc.cn','UC 网盘']
    ]);
    const kinds=['电影','剧集','动漫','纪录'];
    let pending;
    async function load() {
        if (!pending) pending=fetch('/'+nav.dataset.catalog,{signal:AbortSignal.timeout(8000)})
            .then(async response=>{
                if (!response.ok) throw Error('片库加载失败');
                const data=await response.json();
                const entries=[];
                for (const [source,rows] of Object.entries(data)) {
                    const site=API_SITES[source];
                    if (!site || site.adult || !Array.isArray(rows)) continue;
                    for (const [id,name,year,kind,type,area,remarks] of rows) {
                        if (!name || !kinds.includes(kind) || !/^[\w-]+$/.test(id)) continue;
                        entries.push({vod_id:id,vod_name:name,vod_year:year,kind,type_name:type,
                            vod_area:area,vod_remarks:remarks,source_code:source,source_name:site.name,indexed:true});
                    }
                }
                return entries;
            }).catch(error=>{ pending=null; throw error; });
        return pending;
    }
    async function lookup(sources,query) {
        const enabled=new Set(sources);
        const term=normalizeSearchTitle(query);
        if (!term) return [];
        const hits=[];
        for (const item of await load()) {
            if (!enabled.has(item.source_code)) continue;
            const searchRank=getSearchMatchRank(item,term);
            if (searchRank>=0) hits.push({...item,searchRank});
        }
        return hits;
    }
    function group(items,kind,term,year,type) {
        const map=new Map(),results=[];
        const query=normalizeSearchTitle(term);
        for (const v of items) {
            if (v.kind!==kind || (year && v.vod_year!==year) || (type && v.type_name!==type)) continue;
            if (query && getSearchMatchRank(v,query)<0) continue;
            addSearchHit(map,results,v,true);
        }
        return results.sort((a,b)=>b.vod_year-a.vod_year || b.alternatives.length-a.alternatives.length);
    }

    // 只保留受支持的公开分享路径，不加载帖子中的图片、脚本或其他站点。
    function shareLink(raw) {
        try {
            const u=new URL(raw);
            const drive=drives.get(u.hostname);
            if (!drive || u.protocol!=='https:' || u.username || u.password || u.port ||
                !/^\/s\/[a-z0-9_-]{5,96}\/?$/i.test(u.pathname)) return;
            const pwd=u.searchParams.get('pwd');
            u.hash='';
            u.search='';
            if (pwd && /^[a-z0-9]{4,8}$/i.test(pwd)) u.searchParams.set('pwd',pwd);
            return {drive,url:u.href,key:u.hostname+u.pathname.replace(/\/$/,'')};
        } catch {}
    }
    function parseShares(html,feed,query) {
        const template=document.createElement('template');
        template.innerHTML=html;
        const term=normalizeSearchTitle(query);
        const items=[];
        let before;
        for (const post of template.content.querySelectorAll('.tgme_widget_message[data-post]')) {
            const [channel,id]=post.dataset.post.split('/');
            if (channel.toLowerCase()!==feed.toLowerCase() || !/^\d+$/.test(id)) continue;
            before=Math.min(before||Infinity,Number(id));
            const body=post.querySelector('.tgme_widget_message_text');
            if (!body) continue;
            for (const br of body.querySelectorAll('br')) br.replaceWith('\n');
            const name=Library.plain(body.textContent.trim().split('\n')[0],130).replace(/^(名称|片名)\s*[:：]\s*/,'');
            if (!name || (term && !normalizeSearchTitle(name).includes(term))) continue;
            if (/音乐|原声|OST\b|演唱会|专辑|写真|成人|情色|福利|色情|无码|网赚|短剧更新目录|软件|教程|小说|电子书|https?:|解说|预告片/i.test(name)) continue;
            if (!/(?:19|20)\d\d|4K|1080|2160|蓝光|电影|剧集|动画|全\d+集|S\d{2}/i.test(name)) continue;
            const date=post.querySelector('time')?.getAttribute('datetime')?.slice(0,10) || '';
            for (const link of body.querySelectorAll('a[href]')) {
                const share=shareLink(link.getAttribute('href'));
                if (share) items.push({...share,name,date,original:'https://t.me/'+feed+'/'+id});
            }
        }
        return {items,before};
    }
    async function readFeed(feed,query,before,signal) {
        const url=new URL('https://t.me/s/'+feed);
        if (query) url.searchParams.set('q',query);
        if (before) url.searchParams.set('before',before);
        const proxied=await window.ProxyAuth.addAuthToProxyUrl(PROXY_URL+encodeURIComponent(url.href));
        const response=await fetch(proxied,{signal});
        return parseShares(await Library.readText(response,2*1024*1024),feed,query);
    }

    function open(initial) {
        window.ensurePasswordProtection();
        const {modal,content}=featureDialog('影视资源库');
        modal.classList.add('catalog-dialog');
        const tabs=element('nav',undefined,'feature-tabs');
        const form=element('form',undefined,'cinema-query');
        const input=element('input');
        input.type='search';
        input.placeholder='输入片名';
        input.setAttribute('aria-label','片库搜索');
        if (initial==='网盘') input.value=document.getElementById('searchInput').value.trim();
        const submit=element('button','查找');
        submit.type='submit';
        form.append(input,submit);
        const filters=element('div',undefined,'catalog-filters');
        const year=element('select'),type=element('select'),drive=element('select');
        for (const [select,label] of [[year,'年份'],[type,'类型'],[drive,'网盘']]) {
            select.setAttribute('aria-label',label);
            filters.append(select);
        }
        drive.append(new Option('所有网盘',''),...[...new Set(drives.values())].map(v=>new Option(v,v)));
        const info=element('p',undefined,'feature-help');
        info.setAttribute('role','status');
        const list=element('div',undefined,'catalog-list');
        const more=button('加载更多',()=>mode==='网盘'?queryShares(false):render(false));
        const note=element('p',undefined,'feature-help');
        content.append(tabs,form,filters,info,list,more,note);
        let mode,items=[],films=[],entries=[],used=0,request,query='',cursors=new Map();
        modal.addEventListener('close',()=>{
            request?.abort();
            if (['#library','#shares'].includes(location.hash)) history.replaceState(history.state,'',location.pathname+location.search);
        },{once:true});
        function shareRow(item) {
            const row=element('div',undefined,'catalog-entry');
            const open=element('a',item.name);
            const original=element('a','原帖 ↗');
            for (const [a,url] of [[open,item.url],[original,item.original]]) {
                a.href=url;
                a.target='_blank';
                a.rel='noopener noreferrer nofollow';
            }
            open.append(element('small',[item.drive+' ↗',item.date].filter(Boolean).join(' · ')));
            row.append(open,original);
            return row;
        }
        function filmRow(item) {
            const row=element('div',undefined,'catalog-entry');
            const view=button(item.vod_name,()=>{
                modal.close();
                showSourceChoices(item);
            });
            view.append(element('small',[item.vod_year,item.type_name,item.vod_area,item.vod_remarks].filter(Boolean).join(' · ')));
            row.append(view,element('span',item.alternatives.length+' 条线路 ›'));
            return row;
        }
        function render(reset=true) {
            if (reset) {
                list.replaceChildren();
                list.scrollTop=used=0;
            }
            if (mode==='网盘') {
                const visible=entries.filter(x=>!drive.value || x.drive===drive.value);
                list.append(...visible.map(shareRow));
                info.textContent=visible.length+' 个公开分享'+(query?' · '+query:' · 近期发布');
                more.hidden=![...cursors.values()].some(Boolean);
            } else {
                if (reset) films=group(items,mode,input.value,year.value,type.value);
                const page=films.slice(used,used+45);
                list.append(...page.map(filmRow));
                used+=page.length;
                more.hidden=used>=films.length;
                info.textContent=films.length+' 部 · 已展示 '+used+' 部';
            }
        }
        async function queryShares(reset) {
            request?.abort();
            const job=request=new AbortController();
            if (reset) {
                query=input.value.trim();
                cursors=new Map(feeds.map(feed=>[feed,undefined]));
                entries=[];
                list.replaceChildren();
            }
            const targets=[...cursors].filter(([,v])=>v!==null);
            const timer=setTimeout(()=>job.abort(),15000);
            more.hidden=true;
            info.textContent='正在查询公开社区…';
            const results=await Promise.allSettled(targets.map(([feed,before])=>readFeed(feed,query,before,job.signal)));
            clearTimeout(timer);
            if (request!==job || !modal.open || mode!=='网盘') return;
            const seen=new Set(entries.map(x=>x.key));
            let failed=0;
            results.forEach((result,i)=>{
                const [feed,previous]=targets[i];
                if (result.status!=='fulfilled') { failed++;return; }
                const {items,before}=result.value;
                cursors.set(feed,before && (!previous || before<previous) ? before : null);
                for (const item of items) if (!seen.has(item.key)) {
                    entries.push(item);
                    seen.add(item.key);
                }
            });
            entries.sort((a,b)=>b.date.localeCompare(a.date));
            const scroll=reset?0:list.scrollTop;
            render();
            list.scrollTop=scroll;
            if (failed) info.textContent+=' · '+failed+' 个社区暂未响应';
        }
        async function switchTo(target) {
            request?.abort();
            if (mode && mode!==target) input.value='';
            mode=target;
            const external=mode==='网盘';
            for (const tab of tabs.children) tab.setAttribute('aria-pressed',String(tab.textContent===target));
            list.replaceChildren();
            year.hidden=type.hidden=external;
            drive.hidden=!external;
            more.hidden=true;
            note.textContent=external?'由社区发布，画质和有效期未经核实。打开网盘可能需要登录，提取码请查看原帖。':'点片名可选线路或试播。条目来自已启用的资源站，实际画质以播放检测为准。';
            if (external) return queryShares(true);
            info.textContent='正在加载片库…';
            try {
                const enabled=new Set(selectedAPIs.filter(key=>!TVSettings.paused(key)));
                const all=await load();
                if (!modal.open || target!==mode) return;
                items=all.filter(x=>enabled.has(x.source_code) && x.kind===target);
                const years=[...new Set(items.map(x=>x.vod_year))].sort().reverse();
                const types=[...new Set(items.map(x=>x.type_name))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
                year.replaceChildren(new Option('全部年份',''),...years.map(v=>new Option(v,v)));
                type.replaceChildren(new Option('全部类型',''),...types.map(v=>new Option(v,v)));
                render();
            } catch { if (target===mode) info.textContent='片库加载失败，请稍后重试。'; }
        }
        for (const kind of [...kinds,'网盘']) tabs.append(button(kind,()=>switchTo(kind)));
        form.onsubmit=e=>{e.preventDefault();if (mode==='网盘') queryShares(true); else render();};
        input.oninput=()=>{if (mode!=='网盘') render();};
        year.onchange=type.onchange=drive.onchange=()=>render();
        switchTo(initial);
    }
    for (const tab of nav.querySelectorAll('button')) tab.onclick=()=>open(tab.dataset.shelf);
    return {lookup,open,group,shareLink,parseShares};
})();
