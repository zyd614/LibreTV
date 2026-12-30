// 首页只读每日片单。点击直接使用当前启用的线路，不重复请求全站搜索。
window.HomeFilms = (() => {
    const {element,button}=Library;
    const id=name=>document.getElementById(name);
    const sources=()=>TVSettings.active(selectedAPIs);
    const compact=matchMedia('(max-width:630px)');
    const day=()=>Math.floor((Date.now()+8*3600000)/86400000);
    const viewKey='libretv:home';
    const covers=new Map();
    let visiblePicks=new Map(), lastFocused;
    let mounted=false,revision=0,refreshTimer,request,edition=0,offset=0,showAdded=false;
    let shelf={picks:[],latest:[],added:[]};

    // 仅已通过验证且开启推荐的首页提前取片单。搜索、直播和片库链接不抢带宽。
    function prepare() {
        if (location.pathname.startsWith('/s=') || location.hash || new URLSearchParams(location.search).has('s') ||
            window.isPasswordRequired() || !window.isPasswordVerified() ||
            localStorage.getItem('doubanEnabled')!=='true') return;
        // 提前请求失败时也由首次展示统一处理，避免后台连续请求。
        fetchIndex().catch(()=>{});
    }

    function showPrepared() {
        if (!request || mounted || location.hash || searchQueryFromUrl() ||
            localStorage.getItem('doubanEnabled')!=='true' ||
            !localStorage.getItem('hasSeenDisclaimer') ||
            localStorage.getItem('selectedApiDefaultsVersion')!==DEFAULT_SELECTED_API_VERSION ||
            !window.isPasswordVerified() || window.isPasswordRequired()) return;
        id('doubanArea').classList.remove('hidden');
        show();
    }

    function fetchIndex() {
        if (!request) {
            request=fetch('/'+id('cinemaDesk').dataset.index,{signal:AbortSignal.timeout(8500),priority:'high'})
                .then(async r=>{
                    if (!r.ok) throw Error();
                    const data=await r.json();
                    if (!data?.films?.length || !Array.isArray(data.added)) throw Error();
                    return data;
                });
        }
        return request;
    }
    async function load() {
        const pending=fetchIndex();
        try { return await pending; }
        catch (error) {
            if (request===pending) request=null;
            throw error;
        }
    }

    // 只在推荐中避开同片的不同语言版。实际播放保留原始片名、编号和版本。
    function selection(data,enabled,seed=day()) {
        const active=new Set(enabled),seen=new Set(),latest=[],byKey=new Map();
        for (const [name,year,genre,image,refs,raw] of data.films) {
            const lines=[];
            for (const [site,id,type,area,remarks,title] of refs) {
                if (!active.has(site) || !API_SITES[site] || API_SITES[site].adult) continue;
                const originalTitle=title || raw || name;
                lines.push({source_code:site,source_name:API_SITES[site].name,vod_id:id,originalTitle,
                    vod_name:listingTitle(originalTitle,type),vod_year:year,kind:'电影',type_name:type,
                    vod_area:area,vod_remarks:remarks,indexed:true});
            }
            if (!lines.length) continue;
            const film={...lines[0],genre,alternatives:lines,vod_pic:Library.web(image)};
            byKey.set(searchGroupKey(film),film);
            const key=normalizeSearchTitle(displayName(film)).replace(/(普通话|国语|日语|粤语|英语)版?$/,'');
            if (seen.has(key)) continue;
            seen.add(key);
            latest.push(film);
        }
        const added=data.added.map(key=>byKey.get(key)).filter(Boolean);
        const blocked=new Set([...added.slice(0,6),...latest.slice(0,6)]);
        const candidates=latest.filter(f=>f.vod_pic && !blocked.has(f));
        const picks=candidates.length>=12?candidates:latest.slice();
        // 同一天重返首页保留顺序。每轮走完整个片单再从头开始。
        for (let i=picks.length-1;i>0;i--) {
            seed=(Math.imul(seed,1664525)+1013904223)>>>0;
            const j=seed%(i+1);
            [picks[i],picks[j]]=[picks[j],picks[i]];
        }
        return {picks,latest,added};
    }

    function resume() {
        const box=id('homeResume');
        if (!mounted || !box) return;
        const history=Library.read('viewingHistory',[]);
        const record=Array.isArray(history) && history.find(item=>
            typeof item?.title==='string' && item.title.trim() && /^\/?(?:player|watch)\.html\?/.test(item.url) &&
            Number.isFinite(item.duration) && Number.isFinite(item.playbackPosition) &&
            item.playbackPosition>10 && item.playbackPosition<item.duration*.95);
        box.hidden=!record;
        if (!record) return box.replaceChildren();
        const {url,title,episodeIndex,playbackPosition,duration}=record;
        const index=Number.isInteger(episodeIndex) && episodeIndex>=0?episodeIndex:0;
        const open=button('',async()=>{
            open.disabled=true;
            try { await playFromHistory(url,title,index,playbackPosition,true); }
            finally { open.disabled=false; }
        });
        const label=element('span','继续观看','resume-heading');
        const name=element('strong',title);
        const bar=element('progress');
        bar.max=duration;
        bar.value=playbackPosition;
        bar.setAttribute('aria-label','播放进度');
        const part=record.episodes?.length>1?'第 '+(record.episodeNumber || index+1)+' 集 · ':'';
        open.append(label,name,bar,element('small',part+formatPlaybackTime(playbackPosition)));
        open.title='继续观看 '+title+' · '+formatPlaybackTime(playbackPosition);
        box.replaceChildren(open);
    }

    function displayName(film) {
        const name=film.vod_name;
        return film.vod_year && name.endsWith(film.vod_year) && !/^\d+$/.test(name) ?
            name.slice(0,-4).trim() || name : name;
    }
    function poster(film,ready) {
        const name=displayName(film);
        const item=button('',()=>showSourceChoices(film));
        item.className='pick';
        const frame=element('span',undefined,'jacket');
        const title=element('span',name);
        title.setAttribute('aria-hidden','true');
        frame.append(title);
        if (film.vod_pic) {
            const image=element('img');
            image.alt='';
            image.decoding='async';
            image.referrerPolicy='no-referrer';
            ready.push(new Promise(resolve=>{
                image.onload=()=>{frame.classList.add('has-image');resolve();};
                Library.cover(image,film.vod_pic,undefined,()=>{image.remove();resolve();});
            }));
            frame.append(image);
        }
        const meta=film.vod_year+' · '+film.genre;
        item.append(frame,element('strong',name),element('small',meta));
        item.title=name+' · '+meta;
        return item;
    }

    const width=()=>compact.matches?3:4;
    async function draw() {
        const current=++edition;
        const strip=id('posterRun'),next=id('nextPicks'),ready=[];
        const picks=shelf.picks.slice(offset,offset+width());
        const cards=new Map(picks.map(f=>[f,visiblePicks.get(f) || poster(f,ready)]));
        next.disabled=shelf.picks.length<=width();
        next.firstChild.textContent=offset && offset+width()>=shelf.picks.length?'从头看 ':'换一组 ';
        if (strip.childElementCount && ready.length && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
            let timer;
            await Promise.race([Promise.all(ready),new Promise(resolve=>{timer=setTimeout(resolve,360);})]);
            clearTimeout(timer);
            if (current!==edition) return;
        }
        // 横竖屏切换时保留重叠的海报节点。原生弹窗关闭后仍能回到打开它的那张海报。
        const nodes=Array.from(cards.values());
        for (const child of Array.from(strip.children)) if (!nodes.includes(child)) child.remove();
        nodes.forEach((node,i)=>{
            if (strip.children[i]!==node) strip.insertBefore(node,strip.children[i] || null);
        });
        visiblePicks=cards;
        strip.setAttribute('aria-busy','false');
    }

    function line(film,n) {
        const item=button('',()=>showSourceChoices(film));
        const title=element('strong',displayName(film));
        title.title=film.vod_name+' · '+film.vod_year;
        item.className='film-index';
        const number=element('span',String(n+1).padStart(2,'0'));
        number.setAttribute('aria-hidden','true');
        item.append(number,title,element('small',film.vod_year+' · '+(film.genre||film.kind)));
        return item;
    }

    function renderList(added) {
        showAdded=added;
        id('latestFilms').setAttribute('aria-pressed',String(!added));
        id('addedFilms').setAttribute('aria-pressed',String(added));
        const films=added?shelf.added:shelf.latest;
        const rows=films.slice(0,6).map((film,n)=>{
            const li=element('li');
            li.append(line(film,n));
            return li;
        });
        if (!rows.length) rows.push(element('li',added?'所选来源暂无新收录':'所选来源暂无新片','list-note'));
        id('arrivalList').replaceChildren(...rows);
    }

    async function update() {
        const turn=++revision;
        const strip=id('posterRun');
        strip.setAttribute('aria-busy','true');
        let failed=false;
        try {
            const data=await load();
            if (turn!==revision) return;
            shelf=selection(data,sources());
        } catch {
            if (turn!==revision) return;
            failed=true;
            shelf={latest:[],added:[],picks:[]};
        }
        offset=0;
        try {
            const view=JSON.parse(sessionStorage.getItem(viewKey));
            if (view?.day===day() && shelf.picks[view.offset]?.vod_name===view.first) {
                offset=view.offset;
                showAdded=view.added;
            }
        } catch { /* 不依赖会话存储 */ }
        covers.clear();
        for (const f of shelf.latest) covers.set(f.vod_name+'|'+f.vod_year,f.vod_pic);
        renderList(showAdded);
        if (shelf.picks.length) return draw();
        const box=element('div',undefined,'pick-empty');
        box.append(element('p',failed?'今日片单暂时无法加载':'所选来源暂时没有推荐电影'),
            button(failed?'重新加载':'打开电影片库',failed?update:()=>OpenCatalog.open('电影')));
        id('nextPicks').disabled=true;
        visiblePicks.clear();
        strip.replaceChildren(box);
        strip.setAttribute('aria-busy','false');
    }

    function show() {
        if (!window.isPasswordVerified() || window.isPasswordRequired()) return;
        if (mounted) return resume();
        mounted=true;
        resume();
        window.addEventListener('pageshow',resume);
        window.addEventListener('pagehide',()=>{
            try {
                sessionStorage.setItem(viewKey,JSON.stringify({day:day(),offset,added:showAdded,first:shelf.picks[offset]?.vod_name}));
            } catch { /* 仅在当前页保留选片位置 */ }
        });
        window.addEventListener('storage',e=>{if (!e.key || e.key==='viewingHistory') resume();});
        id('nextPicks').onclick=()=>{
            offset+=width();
            if (offset>=shelf.picks.length) offset=0;
            draw();
        };
        const strip=id('posterRun');
        strip.addEventListener('focusin',event=>{ lastFocused=event.target; });
        compact.addEventListener('change',()=>{
            if (!shelf.picks.length) return;
            const active=document.activeElement;
            const anchor=active?.closest('dialog[open]') ? lastFocused : active;
            const index=Array.from(strip.children).indexOf(anchor);
            if (index>=width()) offset+=index-width()+1;
            draw();
        });
        id('latestFilms').onclick=()=>renderList(false);
        id('addedFilms').onclick=()=>renderList(true);
        return update();
    }

    function refresh() {
        if (!mounted) return;
        clearTimeout(refreshTimer);
        revision++;
        edition++;
        refreshTimer=setTimeout(()=>{
            update();
            const container=id('douban-results');
            if (container.querySelector('.catalog-backup')) {
                container.setAttribute('aria-busy','true');
                fallback(++recommendationRequest,container,doubanCurrentTag,doubanPageStart);
            }
        },250);
    }

    async function fallback(seq,container,tag,offset) {
        const current=()=>seq===recommendationRequest && container.hasAttribute('aria-busy');
        if (!current()) return;
        const kind=doubanMovieTvCurrentSwitch==='movie'?'电影':'剧集';
        let films=[];
        const start=Math.floor(offset/doubanPageSize)*12;
        try {
            if (kind==='电影' && tag==='热门') {
                const active=selection(await load(),sources());
                const shown=new Set(active.picks.slice(0,width()));
                films=active.latest.slice(6).filter(f=>!shown.has(f)).slice(start,start+12);
            } else films=await OpenCatalog.recent(sources(),kind,tag,start,12);
        } catch {}
        if (!current()) return;
        container.removeAttribute('aria-busy');
        const box=element('div',undefined,'catalog-backup');
        const caption=element('div',undefined,'desk-title');
        caption.append(element('p',films.length?'豆瓣暂未返回结果，以下来自站内片库。':'暂时没有匹配的影片。'),
            button('重试',()=>renderRecommend(tag,doubanPageSize,offset)));
        box.append(caption);
        if (films.length) {
            const grid=element('div',undefined,'backup-list');
            grid.append(...films.map(line));
            box.append(grid);
        } else box.append(button('浏览全部'+kind,()=>OpenCatalog.open(kind)));
        container.classList.remove('title-list');
        container.replaceChildren(box);
    }
    return {prepare,showPrepared,show,refresh,resume,fallback,selection,cover:film=>covers.get(film.vod_name+'|'+film.vod_year)};
})();
