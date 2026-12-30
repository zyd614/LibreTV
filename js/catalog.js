// 索引只含条目编号。站内播放始终重新取详情，外部分享不参与自动选源。
const OpenCatalog = (() => {
    const {element,button}=Library;
    const nav=document.querySelector('.catalog-links');
    const feeds=['Quark_Movies','Aliyun_4K_Movies','bdwpzhpd','yunpanuc','ucwpzy'];
    const drives=new Map([
        ['pan.quark.cn','夸克'],['pan.baidu.com','百度网盘'],['www.alipan.com','阿里云盘'],
        ['www.aliyundrive.com','阿里云盘'],['drive.uc.cn','UC 网盘']
    ]);
    const kinds=['电影','剧集','动漫','综艺','纪录','短剧'];
    const typeNames=new Map(Object.entries({
        日本剧:'日剧',韩国剧:'韩剧',泰国剧:'泰剧',台湾剧:'台剧',香港剧:'港剧',
        大陆剧:'国产剧',内地剧:'国产剧',记录片:'纪录片',内地综艺:'大陆综艺',
        中国动漫:'国产动漫',短剧大全:'短剧'
    }));
    const areaNames=new Map(Object.entries({
        内地:'中国大陆',大陆:'中国大陆',香港:'中国香港',台湾:'中国台湾',其它:'其他',
        中国:'中国大陆',这中国大陆:'中国大陆',普通话:'',俄语:'',
        china:'中国大陆', 'united states of america':'美国','united states':'美国',usa:'美国',
        uk:'英国','united kingdom':'英国','south korea':'韩国',canada:'加拿大',
        philippines:'菲律宾',malaysia:'马来西亚',thailand:'泰国',finland:'芬兰',
        mexico:'墨西哥',france:'法国',japan:'日本',germany:'德国',italy:'意大利'
    }));
    function genreOf(item) {
        const name=String(item.type_name||'').trim();
        if (item.kind==='电影') {
            if (name==='4K电影') return '其他电影';
            if (/动画|动漫/.test(name)) return '动画电影';
            if (/^(动作|喜剧|爱情|科幻|剧情|奇幻|悬疑|惊悚|恐怖|战争|冒险|犯罪|武侠|家庭|古装|历史|灾难|西部)$/.test(name)) return name+'片';
        }
        if (item.kind==='剧集' && /片$/.test(name)) return '其他剧集';
        if (item.kind==='动漫' && /动画片?$|动漫电影|动画电影/.test(name)) return '动画剧集';
        return typeNames.get(name)||name;
    }
    function regionOf(item) {
        const raw=String(item.vod_area||'').replace(/^[:：\s]+/,'').split(/[\\/,，、|]/,1)[0].trim();
        const area=raw.match(/^[\u4e00-\u9fff]+/)?.[0]||raw;
        return areaNames.get(area.toLowerCase())??area;
    }
    let pending,loadedAt=0,stamp='',loadedEntries;
    // 只复用已经加载的片库。打开单片详情或试播失败时不额外下载完整索引。
    function cachedLines(film) {
        if (!loadedAt || Date.now()-loadedAt>15*60*1000 || !film?.year) return [];
        const title=normalizeSearchTitle(film.title);
        const base=title.endsWith(film.year) && !/^\d+$/.test(title) ? title.slice(0,-4) : title;
        const dated=/^\d+$/.test(base) ? base : base+film.year;
        return loadedEntries.filter(item=>item.vod_year===film.year && item.kind===film.kind &&
            (item.searchTitle===base || item.searchTitle===dated) &&
            !/预告|花絮|解说|抢先|枪版/.test(item.vod_remarks));
    }
    async function load() {
        if (loadedAt && Date.now()-loadedAt>15*60*1000) pending=null;
        if (!pending) {
            // 版本随每日索引更新。页面首次打开可复用浏览器缓存，长时间停留则重新验证。
            const cache=!loadedAt && nav.dataset.catalog.includes('?v=') ? 'default' : 'no-cache';
            loadedAt=0;
            loadedEntries=undefined;
            pending=fetch('/'+nav.dataset.catalog,{signal:AbortSignal.timeout(12000),cache})
            .then(async response=>{
                if (!response.ok) throw Error('片库加载失败');
                const data=await response.json();
                const entries=[],bySource=new Map();
                const regions=new Map(),noAliases=[];
                let sliceStart=Date.now();
                for (const [source,rows] of Object.entries(data)) {
                    const site=API_SITES[source];
                    if (!site || site.adult || !Array.isArray(rows)) continue;
                    const sourceRows=[];
                    bySource.set(source,sourceRows);
                    for (const [id,name,year,kind,type,area,remarks,alias] of rows) {
                        if (!name || !kinds.includes(kind) || !/^[\w-]+$/.test(id)) continue;
                        const title=listingTitle(name,type);
                        const item={vod_id:id,originalTitle:name,vod_name:title,vod_year:year,kind,type_name:type,vod_sub:alias,
                            vod_area:area,vod_remarks:remarks,source_code:source,source_name:site.name,indexed:true,
                            searchTitle:normalizeSearchTitle(title),searchSpelling:searchSpelling(title),
                            searchAliases:alias?searchAliases(alias):noAliases,
                            genre:'',region:''};
                        if (!regions.has(area)) regions.set(area,regionOf(item));
                        item.region=regions.get(area);
                        item.genre=genreOf(item);
                        entries.push(item);
                        sourceRows.push(item);
                        // 大片库分段整理，让出主线程供输入、滚动和播放控件响应。
                        if (entries.length%1024===0 && Date.now()-sliceStart>=10) {
                            if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
                            else if (globalThis.setTimeout) await new Promise(resolve=>setTimeout(resolve,0));
                            sliceStart=Date.now();
                        }
                    }
                }
                const updated=Date.parse(data?._meta?.updated);
                stamp=updated ? new Date(updated+8*3600000).toISOString().slice(0,16).replace('T',' ') : '';
                loadedEntries=entries;
                loadedAt=Date.now();
                return {entries,bySource};
            }).catch(error=>{ pending=null; throw error; });
        }
        return pending;
    }
    async function lookup(sources,query) {
        const enabled=new Set(sources);
        const {keyword:term,year,kind}=filmQuery(query);
        if (!term) return [];
        const hits=[];
        const {bySource}=await load();
        for (const [source,items] of bySource) {
            if (!enabled.has(source)) continue;
            for (const item of items) {
                const searchRank=getSearchMatchRank(item,term,year,kind);
                if (searchRank>=0) hits.push({...item,searchRank});
            }
        }
        return hits;
    }
    // 指定年份时，只有同名前缀（如语言版或续集）仍需在线查找原片。
    function needsOnline(query,rows) {
        const {keyword,year}=filmQuery(query);
        if (!keyword) return false;
        return !rows.length || (!!year && !rows.some(v=>v.searchRank===SEARCH_RANK.EXACT));
    }
    function mergeFilms(index,online) {
        const key=v=>JSON.stringify([v.source_code,String(v.vod_id)]);
        const fresh=new Map(online.map(v=>[key(v),v]));
        const rest=[];
        for (const item of index) {
            const id=key(item),row=fresh.get(id);
            if (!row) rest.push(item);
            else if (!row.vod_sub && item.vod_sub && row.vod_name===item.vod_name && row.vod_year===item.vod_year && row.kind===item.kind)
                fresh.set(id,{...row,vod_sub:item.vod_sub});
        }
        return [...fresh.values(),...rest];
    }

    function group(items,kind,term,year,type,region='') {
        const map=new Map(),results=[];
        const {keyword,year:queryYear,kind:queryKind}=filmQuery(term);
        if (!keyword && term.trim()) return results;
        for (const v of items) {
            if ((kind!=='全部' && v.kind!==kind) || (year && v.vod_year!==year) ||
                (type && (v.genre??genreOf(v))!==type) || (region && (v.region??regionOf(v))!==region)) continue;
            const rank=keyword ? getSearchMatchRank(v,keyword,queryYear,queryKind) : 0;
            if (rank<0) continue;
            const row=addSearchHit(map,results,v,true);
            row.searchRank=Math.min(row.searchRank??rank,rank);
        }
        return results.sort((a,b)=>a.searchRank-b.searchRank || b.vod_year-a.vod_year || b.alternatives.length-a.alternatives.length);
    }

    // 缓存只属于当前弹窗和本次启用的片源。在线结果与筛选后的列表都不写回分类。
    function catalogView(items) {
        const sections=new Map();
        let query,indexHits;
        function browse(kind,term,year,type,region,online) {
            const text=term.trim();
            if (!text && !year && !type && !region && !online.length) {
                if (!sections.has(kind)) {
                    const all=sections.get('全部');
                    if (kind==='全部') sections.clear();
                    sections.set(kind,all ? all.filter(row=>row.kind===kind) : group(items,kind,'','',''));
                }
                return sections.get(kind);
            }
            if (!online.length) return group(items,kind,text,year,type,region);
            // 各个站点分批返回时，只针对命中的索引条目做去重和实时替换。
            if (query!==text) {
                const {keyword,year:queryYear,kind:queryKind}=filmQuery(text);
                indexHits=keyword ? items.filter(item=>getSearchMatchRank(item,keyword,queryYear,queryKind)>=0) : items;
                query=text;
            }
            return group(mergeFilms(indexHits,online),kind,text,year,type,region);
        }
        return browse;
    }

    function filterOptions(items,kind) {
        const years=new Set(),types=new Set(),counts=new Map();
        for (const item of items) {
            if (kind!=='全部' && item.kind!==kind) continue;
            if (item.vod_year) years.add(item.vod_year);
            const genre=item.genre??genreOf(item);
            if (genre) types.add(genre);
            const name=item.region??regionOf(item);
            if (name) counts.set(name,(counts.get(name)||0)+1);
        }
        return {
            years:[...years].sort().reverse(),
            types:[...types].sort((a,b)=>a.localeCompare(b,'zh-CN')),
            regions:[...counts.keys()].sort((a,b)=>counts.get(b)-counts.get(a))
        };
    }

    function dailyShares(data,query) {
        const term=normalizeSearchTitle(query);
        const allowed=new Set(drives.values());
        const seen=new Map();
        let updated=0,stale=0;
        for (const feed of feeds) {
            const source=data?.[feed];
            const time=Date.parse(source?.updated);
            if (!time || !Array.isArray(source.items)) { stale++;continue; }
            updated=Math.max(updated,time);
            if (Date.now()-time>36*3600000) stale++;
            for (const {id,name,date,drive,key} of source.items) {
                if (!/^[1-9]\d{0,12}$/.test(id) || !/^[a-f0-9]{24}$/.test(key) || !allowed.has(drive) ||
                    !/^\d{4}-\d\d-\d\d$/.test(date) || typeof name!=='string' || !name || name.length>130 ||
                    !normalizeSearchTitle(name).includes(term)) continue;
                if (!seen.has(key) || date>seen.get(key).date)
                    seen.set(key,{name,drive,date,key,feed,id,original:'https://t.me/'+feed+'/'+id});
            }
        }
        if (!updated) throw Error('暂无每日收录');
        const stamp=new Date(updated+8*3600000).toISOString().slice(0,16).replace('T',' ');
        const items=[...seen.values()].sort((a,b)=>b.date.localeCompare(a.date) || b.id-a.id);
        return {items,stamp,stale};
    }

    // 只在点开时请求原帖。相同帖子可能同时含多条同网盘的分享。
    async function resolveShare(item,signal) {
        const page=await readFeed(item.feed,'',Number(item.id)+1,signal);
        const matches=page.items.filter(v=>v.original===item.original && v.drive===item.drive);
        for (const candidate of matches) {
            const bytes=new TextEncoder().encode(candidate.key);
            const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
            const key=Array.from(digest.slice(0,12),b=>b.toString(16).padStart(2,'0')).join('');
            if (key===item.key) return candidate;
        }
        throw Error('原帖链接已变更');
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

    // 仅用帖子标题提取检索词。排除清晰度、集数和演员说明，年份仍交给片库匹配。
    function shareQuery(name) {
        const text=name.normalize('NFKC').trim().replace(/^(?:[【\[](?:(?:更(?:新|至)?|全|共|第)\s*\d+|更新|完结|电影|剧集|4K|蓝光|1080p)[^】\]]{0,18}[】\]]\s*)+/i,'');
        const year=text.match(/[(【\[]\s*((?:19|20)\d{2})(?!\d)/);
        const title=(text.match(/^[《【\[]([^》】\]]+)[》】\]]/)?.[1] || text.split(/[(【\[|丨/]|(?:^|\s)(?:4K|2160P|1080P|720P|蓝光|更新|更至|全\d+集|S\d{2}E\d+)/i,1)[0]).trim();
        return title ? title+(year?' '+year[1]:'') : '';
    }

    function shareQuality(name,mark) {
        if (!mark) return true;
        const tags=getQualityTags({vod_name:name.normalize('NFKC')});
        if (mark==='disc') return tags.includes('BD') || tags.includes('BDRemux');
        return tags.includes(mark);
    }

    function shareFacts(name) {
        const text=name.normalize('NFKC');
        const episode=text.match(/(?:更新(?:至)?|更至?|全|第)\s*(?:EP)?\s*\d{1,4}(?!\d)(?:集|期|话)?|S\d{1,2}E\d{1,4}(?:\s*-\s*E?\d{1,4})?|\d{8}期/i)?.[0];
        const tags=getQualityTags({vod_name:text});
        if (!tags.includes('4K') && /1080p/i.test(text)) tags.unshift('1080P');
        return [episode,...tags].filter(Boolean).join(' · ');
    }

    // 展示资料按原始片名、年份、类别匹配，搜索和播放不依赖这个文件。
    let cardRequest,cardIndex={},cardStamp=0;
    function loadCards() {
        if (!nav.dataset.cards) return;
        if (!cardRequest || Date.now()-cardStamp>900000) {
            const cache=cardStamp ? 'no-cache' : 'default';
            cardStamp=Date.now();
            cardRequest=fetch('/'+nav.dataset.cards,{signal:AbortSignal.timeout(10000),cache})
                .then(r=>{ if (!r.ok) throw Error(); return r.json(); })
                .then(data=>{if (data && typeof data==='object') cardIndex=data;})
                .catch(()=>{cardRequest=null;});
        }
        return cardRequest;
    }
    function cardKey(entry) {
        return [entry.originalTitle || entry.vod_name,entry.vod_year,entry.kind].join('\t');
    }
    function cardData(item,index=cardIndex) {
        let image='',actors='',score=0,hits=0;
        for (const entry of item.alternatives || [item]) {
            const row=index[cardKey(entry)] || [];
            image ||= Library.web(entry.vod_pic) || Library.web(row[0]);
            actors ||= Library.plain(entry.vod_actor || row[1],54);
            const rating=Number(entry.vod_douban_score) || Number(row[2]);
            if (!score && rating>0 && rating<=10) score=rating;
            hits=Math.max(hits,Number(entry.vod_hits)||0,Number(row[3])||0);
        }
        return {image,actors,score,hits};
    }
    function arrange(rows,order,index=cardIndex) {
        if (order==='最新') return rows;
        const ranks=new Map();
        const key=order==='高分好评'?'score':'hits';
        for (const row of rows) {
            let rank=0;
            for (const entry of row.alternatives || [row]) {
                const data=index[cardKey(entry)];
                if (key==='hits') rank=Math.max(rank,Number(entry.vod_hits)||0,Number(data?.[3])||0);
                else {
                    const score=Number(entry.vod_douban_score)||Number(data?.[2]);
                    if (score>0 && score<=10) { rank=score;break; }
                }
            }
            ranks.set(row,rank);
        }
        return rows.filter(row=>key!=='score' || ranks.get(row)>=7)
            .sort((a,b)=>a.searchRank-b.searchRank || ranks.get(b)-ranks.get(a));
    }

    function open(initial,initialTerm='') {
        window.ensurePasswordProtection();
        const external=initial==='网盘';
        const {modal,content}=featureDialog(external?'网盘资源库':'影视资源库',initialTerm?'返回网盘':'关闭');
        modal.classList.add('catalog-dialog',external?'share-catalog':'poster-catalog');
        const tabs=element('nav',undefined,'feature-tabs');
        const form=element('form',undefined,'catalog-query');
        const input=element('input');
        input.type='search';
        input.placeholder=external?'搜索网盘资源':'片名或别名，可加年份和分类';
        input.setAttribute('aria-label',external?'网盘搜索':'片库搜索');
        input.value=external?document.getElementById('searchInput').value.trim():initialTerm;
        const submit=element('button',external?'查找':'全站搜');
        submit.type='submit';
        form.append(input,submit);
        const filters=element('div',undefined,'catalog-filters');
        const year=element('select'),type=element('select'),region=element('select'),drive=element('select'),channel=element('select');
        for (const [select,label] of [[year,'年份'],[type,'类型'],[region,'地区'],[channel,'分享范围'],[drive,'网盘']]) {
            select.setAttribute('aria-label',label);
            if (select===channel || select===drive) filters.append(select);
        }
        drive.append(new Option('所有网盘',''),...[...new Set(drives.values())].map(v=>new Option(v,v)));
        channel.append(new Option('每日收录','daily'),new Option('实时查询','live'));
        const quality=element('select');
        quality.setAttribute('aria-label','原帖画质标注');
        quality.append(new Option('全部标注',''),new Option('标注 4K','4K'),new Option('标注蓝光','disc'),new Option('标注 HDR','HDR'));
        filters.append(quality);
        const info=element('p',undefined,'feature-help');
        const toolbar=element('div',undefined,'catalog-status');
        toolbar.append(info);
        info.setAttribute('role','status');
        const list=element('div',undefined,'catalog-list');
        const more=button('加载更多',()=>{
            if (external && channel.value==='live' && used>=visible.length) queryLive(false);
            else render(false);
        });
        const note=element('p',undefined,'feature-help');
        let order='最热',expanded=false;
        const head=element('div',undefined,'catalog-head');
        const choices=element('div',undefined,'catalog-choices');
        const toggle=button('展开',()=>{expanded=!expanded;drawFilters();});
        toggle.className='catalog-expand';
        if (external) {
            const play=button('播放文件或直链',async()=>{
                if (play.getAttribute('aria-busy')==='true') return;
                play.setAttribute('aria-busy','true');
                play.textContent='正在加载播放器…';
                try {
                    const {tracks,drive,playback}=nav.dataset;
                    await Promise.all([tracks,drive,playback].map(Library.loadScript));
                    const dialogs=document.querySelectorAll('dialog[open]');
                    if (modal.open && dialogs[dialogs.length-1]===modal) DrivePlayback.open();
                } catch {
                    if (modal.open) showToast('播放器加载失败，请重试','error');
                } finally {
                    play.removeAttribute('aria-busy');
                    play.textContent='播放文件或直链';
                }
            });
            toolbar.append(play);
            note.textContent='北京时间 06:17 开始更新。画质和提取码见原帖。';
            content.append(form,filters,toolbar,list,more,note);
        } else {
            toolbar.append(toggle);
            head.append(tabs,form);
            content.append(head,choices,toolbar,list,more,note);
        }
        const enabled=external?[]:TVSettings.active(selectedAPIs);
        const active=new Set(enabled);
        let mode,items=[],entries=[],visible=[],used=0,request,query='',cursors=new Map();
        const filterCache=new Map();
        let browse=catalogView(items);
        let daily,shareStatus='',status='',timer,online=[],loaded=false;
        function cancel() {
            clearTimeout(timer);
            request?.abort();
            request=null;
        }
        modal.addEventListener('close',()=>{
            cancel();
            if (!initialTerm && location.hash===(external?'#shares':'#library')) history.replaceState(history.state,'',location.pathname+location.search);
        },{once:true});
        function shareRow(item) {
            const row=element('div',undefined,'catalog-entry');
            const link=(label,url)=>{
                const a=element('a',label);
                a.href=url;
                a.target='_blank';
                a.rel='noopener noreferrer nofollow';
                return a;
            };
            const term=shareQuery(item.name);
            const label=term || item.name;
            const resource=item.url ? link(label,item.url) : button(label,async()=>{
                resource.disabled=true;
                detail.textContent='正在读取原帖…';
                try {
                    const result=await resolveShare(item,AbortSignal.any([request.signal,AbortSignal.timeout(10000)]));
                    Object.assign(item,result);
                    row.replaceWith(shareRow(item));
                } catch {
                    resource.disabled=false;
                    detail.textContent='暂时无法获取，点此重试或查看原帖';
                }
            });
            const detail=element('small',[(item.url?'打开':'获取')+item.drive+(item.url?' ↗':'链接'),item.date].filter(Boolean).join(' · '));
            resource.title=item.name;
            const facts=shareFacts(item.name);
            if (facts) resource.append(element('small',facts,'share-facts'));
            resource.append(detail);
            const actions=element('div',undefined,'share-actions');
            if (term) actions.append(button('搜同名',()=>open('全部',term)));
            actions.append(link('原帖 ↗',item.original));
            row.append(resource,actions);
            return row;
        }
        function filmRow(item) {
            const view=button('',()=>showSourceChoices(item,modal,paint));
            view.className='catalog-film';
            view.dataset.film=JSON.stringify([item.vod_name,item.vod_year,item.kind]);
            const data=cardData(item);
            const poster=element('span',undefined,'catalog-poster');
            const title=element('strong',item.vod_name);
            const fallback=element('span',item.vod_name,'catalog-initial');
            fallback.setAttribute('aria-hidden','true');
            poster.append(fallback);
            const url=data.image || window.HomeFilms?.cover(item);
            if (url) {
                const image=element('img');
                image.alt='';
                image.loading='lazy';
                image.decoding='async';
                image.referrerPolicy='no-referrer';
                image.onload=()=>poster.classList.add('loaded');
                Library.cover(image,url,undefined,()=>image.remove());
                poster.append(image);
            }
            if (item.vod_year) poster.append(element('span',item.vod_year,'catalog-date'));
            if (data.score) {
                const score=element('span',data.score.toFixed(1),'catalog-score');
                score.title='片源提供的评分';
                poster.append(score);
            }
            const quality=element('span',undefined,'catalog-badge');
            poster.append(quality);
            function paint() {
                const measured=SourceTrial.measured(item);
                quality.textContent=measured ? '实测 '+SourceQuality.size(measured)
                    : item.alternatives.some(v=>getQualityTags(v).includes('4K'))?'源标 4K':'';
                quality.hidden=!quality.textContent;
            }
            paint();
            const genre=genreOf(item);
            const area=regionOf(item);
            const label=genre && genre!=='其他电影'?genre:item.kind;
            const remarks=listingRemarks(item);
            const subtitle=data.actors || [area,label,remarks].filter(Boolean).join(' · ');
            const meta=element('span',subtitle,'catalog-cast');
            const facts=element('span',undefined,'catalog-facts');
            const sites=item.alternatives.map(v=>v.source_name);
            facts.append(element('span',label),element('span',sites.length+' 条线路'));
            view.append(poster,title,meta,facts);
            view.title=[item.vod_name,item.vod_year,area,label,remarks,data.actors,sites.join('、')].filter(Boolean).join(' · ');
            return view;
        }

        function render(reset=true) {
            if (reset) {
                list.replaceChildren();
                list.scrollTop=used=0;
                if (external) visible=entries.filter(x=>(!drive.value || x.drive===drive.value) && shareQuality(x.name,quality.value));
                else visible=arrange(browse(mode,input.value,year.value,type.value,region.value,online),order);
            }
            const page=visible.slice(used,used+45);
            list.append(...page.map(external?shareRow:filmRow));
            used+=page.length;
            more.hidden=used>=visible.length && !(external && channel.value==='live' && [...cursors.values()].some(Boolean));
            if (!visible.length) {
                const filtered=external ? drive.value || quality.value : year.value || type.value || region.value || order==='高分好评';
                const empty=element('div',undefined,'catalog-empty');
                empty.append(element('p',filtered?'没有符合筛选条件的结果':external?'未找到相关分享':'片库中暂无匹配结果'));
                if (filtered) empty.append(button('清除筛选',()=>{
                    year.value=type.value=region.value=drive.value=quality.value='';
                    if (!external) { order='最热';drawFilters(); }
                    render();
                }));
                list.replaceChildren(empty);
            }
            if (external) info.textContent=visible.length+' 个分享'+shareStatus;
            else info.textContent=visible.length+' 部'+status;
        }
        async function queryLive(reset) {
            cancel();
            const job=request=new AbortController();
            if (reset) {
                query=input.value.trim();
                cursors=new Map(feeds.map(feed=>[feed,undefined]));
                entries=[];
                list.replaceChildren();
            }
            const targets=[...cursors].filter(([,v])=>v!==null);
            const timeout=setTimeout(()=>job.abort(),15000);
            more.hidden=true;
            info.textContent='正在查询公开社区…';
            const results=await Promise.allSettled(targets.map(([feed,before])=>readFeed(feed,query,before,job.signal)));
            clearTimeout(timeout);
            if (request!==job || !modal.open) return;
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
            shareStatus=' · 实时查询'+(failed?' · '+failed+' 个社区暂未响应':'');
            entries.sort((a,b)=>b.date.localeCompare(a.date));
            const scroll=reset?0:list.scrollTop,limit=reset?45:used+45;
            render();
            while (used<Math.min(limit,visible.length)) render(false);
            list.scrollTop=scroll;
        }
        async function queryShares(reload=false) {
            if (channel.value==='live') return queryLive(true);
            cancel();
            const job=request=new AbortController();
            info.textContent='正在读取每日收录…';
            more.hidden=true;
            try {
                if (reload || !daily) {
                    const signal=AbortSignal.any([job.signal,AbortSignal.timeout(8000)]);
                    const response=await fetch('/js/shares.json',{signal,cache:'no-store'});
                    const data=JSON.parse(await Library.readText(response,2*1024*1024));
                    if (request!==job) return;
                    daily=data;
                }
                const {items,stamp,stale}=dailyShares(daily,input.value.trim());
                entries=items;
                shareStatus=' · '+stamp.slice(5)+(stale?' · '+stale+' 个社区未更新':'');
                render();
            } catch {
                if (request!==job) return;
                channel.value='live';
                return queryLive(true);
            }
        }
        function drawFilters() {
            choices.replaceChildren();
            const sortRow=element('div',undefined,'catalog-sort');
            for (const name of ['最热','最新','高分好评']) {
                const option=button(name,()=>{
                    order=name;
                    drawFilters();
                    render();
                    sortFocus(name);
                });
                option.setAttribute('aria-pressed',String(order===name));
                option.title=name==='最热'?'按片源报告的点击量排序':name==='最新'?'按上映年份排序':'片源提供的评分达到 7 分，按分数排序';
                sortRow.append(option);
            }
            function sortFocus(name) {
                Array.from(choices.querySelectorAll('.catalog-sort button')).find(b=>b.textContent===name)?.focus({preventScroll:true});
            }
            const clear=button('重置',()=>{
                type.value=year.value=region.value='';
                order='最热';
                drawFilters();render();
                sortFocus(order);
            });
            clear.className='catalog-clear';
            clear.hidden=!(type.value || year.value || region.value || order!=='最热');
            sortRow.append(clear);
            choices.append(sortRow);
            for (const [name,select] of [['类型',type],['地区',region],['年份',year]]) {
                const line=element('div',undefined,'catalog-facet');
                line.setAttribute('role','group');
                line.setAttribute('aria-label',name);
                line.hidden=name==='年份' && !expanded && !year.value;
                const options=element('div',undefined,'catalog-values');
                function option(value,label) {
                    const b=button(label,()=>{
                        select.value=select.value===value?'':value;
                        drawFilters();
                        render();
                        const current=choices.querySelector('[aria-label="'+name+'"] [aria-pressed=true]');
                        current?.focus({preventScroll:true});
                    });
                    b.setAttribute('aria-pressed',String(select.value===value));
                    if (!value) b.title='全部'+name;
                    return b;
                }
                const all=Array.from(select.options).slice(1);
                if (name==='类型' && mode==='电影') {
                    const priority=['动作片','喜剧片','爱情片','科幻片','犯罪片','剧情片','恐怖片','动画电影','战争片','悬疑片','灾难片','奇幻片'];
                    const rank=v=>priority.includes(v.value)?priority.indexOf(v.value):priority.length;
                    all.sort((a,b)=>rank(a)-rank(b));
                }
                const shown=expanded?all:all.slice(0,18);
                if (select.value && !shown.includes(select.selectedOptions[0])) shown.push(select.selectedOptions[0]);
                for (const {value} of shown) {
                    const label=name==='类型' && mode==='电影' ? value.replace(/^(.{2,})片$/,'$1').replace(/^动画电影$/,'动画') :
                        value==='中国大陆'?'内地':value;
                    options.append(option(value,label));
                }
                line.append(option('',name),options);
                if (all.length) choices.append(line);
            }
            choices.classList.toggle('expanded',expanded);
            for (const selected of choices.querySelectorAll('.catalog-values [aria-pressed=true]')) {
                if (!expanded) selected.parentNode.scrollLeft=selected.offsetLeft-8;
            }
            toggle.textContent=expanded?'收起':'展开';
            toggle.setAttribute('aria-expanded',String(expanded));
        }

        function markTabs() {
            for (const tab of tabs.children) tab.setAttribute('aria-pressed',String(tab.dataset.kind===mode));
        }
        function resetFilters(preserve=false) {
            const oldYear=year.value,oldType=type.value,oldRegion=region.value;
            let options;
            if (online.length) options=filterOptions(items.concat(online),mode);
            else {
                options=filterCache.get(mode) || filterOptions(items,mode);
                if (loaded) filterCache.set(mode,options);
            }
            const {years,types,regions}=options;
            year.replaceChildren(new Option('全部年份',''),...years.map(v=>new Option(v,v)));
            type.replaceChildren(new Option('全部类型',''),...types.map(v=>new Option(v,v)));
            region.replaceChildren(new Option('全部地区',''),...regions.map(v=>new Option(v,v)));
            if (preserve && years.includes(oldYear)) year.value=oldYear;
            if (preserve && types.includes(oldType)) type.value=oldType;
            if (preserve && regions.includes(oldRegion)) region.value=oldRegion;
            drawFilters();
        }
        async function switchTo(target,term='') {
            clearTimeout(timer);
            mode=target;
            order='最热';
            expanded=false;
            modal.scrollTop=0;
            markTabs();
            list.replaceChildren();
            more.hidden=true;
            if (!loaded) {
                info.textContent='正在加载片库…';
                try {
                    const cards=loadCards();
                    const {entries:all}=await load();
                    if (!modal.open || loaded) return;
                    items=all.filter(x=>active.has(x.source_code));
                    browse=catalogView(items);
                    loaded=true;
                    // 即使海报服务很慢，也可先查片名、选来源。资料到达后保留浏览位置。
                    const before=cardIndex;
                    cards?.then(()=>{
                        if (modal.open && cardIndex!==before) refreshFilms();
                    });
                } catch { if (!request) status=' · 片库暂不可用，可使用全站搜'; }
            }
            if (!modal.open) return;
            note.textContent=(loaded && stamp?'片库更新于 '+stamp+'（北京时间）。':'')+'点“全站搜”可查更多片源。';
            resetFilters();
            render();
            if (term && term===input.value && mode==='全部') {
                note.textContent='已按片名查找站内片源，画质以实际播放为准。';
                if (needsOnline(term,visible)) querySites();
            } else if (!request && mode==='全部' && needsOnline(input.value,visible)) {
                // 用户可能在首次片库加载完成前就已经输入了片名。
                clearTimeout(timer);
                timer=setTimeout(querySites,650);
            }
        }
        function refreshFilms() {
            const scroll=modal.scrollTop,limit=used;
            const selected=list.contains(document.activeElement) && document.activeElement.dataset.film;
            render();
            while (used<Math.min(limit,visible.length)) render(false);
            modal.scrollTop=scroll;
            if (selected) {
                const match=Array.from(list.querySelectorAll('[data-film]')).find(b=>b.dataset.film===selected);
                (match || list.querySelector('button') || input).focus({preventScroll:true});
                match?.scrollIntoView({block:'nearest'});
            }
        }
        async function querySites() {
            const term=input.value.trim();
            if (request?.pendingTerm===term && !request.signal.aborted) return;
            cancel();
            if (!normalizeSearchTitle(term)) return;
            mode='全部';
            markTabs();
            online=[];
            resetFilters();
            const sources=enabled.filter(k=>!API_SITES[k]?.adult && !API_SITES[k]?.qualitySource && !API_SITES[k]?.indexOnly &&
                (!k.startsWith('custom_') || !getCustomApiInfo(k.slice(7))?.isAdult));
            const job=request=new AbortController();
            job.pendingTerm=term;
            let done=0,answered=0,redraw;
            const update=()=>{
                if (job.signal.aborted) return;
                status=done===sources.length?' · '+answered+' 个站点响应':' · 查询中 '+done+'/'+sources.length;
                refreshFilms();
            };
            update();
            await searchSites(sources,job.signal,async key=>{
                await searchByAPIAndKeyWord(key,term,{signal:job.signal,onStatus:ok=>{if(ok) answered++;},onPage:rows=>{
                    if (job.signal.aborted) return;
                    for (const row of rows) {
                        if (/解说|预告|花絮|成人|伦理|倫理|福利|情色|色情|写真|无码|有码|网红|里番/.test(row.type_name)) continue;
                        online.push({...row,kind:mediaKind(row),vod_year:String(row.vod_year||'').match(/(?:19|20)\d{2}/)?.[0]||''});
                    }
                }});
                if (job.signal.aborted) return;
                done++;
                redraw??=setTimeout(()=>{redraw=null;update();},180);
            });
            clearTimeout(redraw);
            job.pendingTerm=null;
            if (!job.signal.aborted) resetFilters(true);
            update();
        }
        if (external) {
            form.onsubmit=e=>{e.preventDefault();queryShares(true);};
            input.oninput=event=>{
                if (!event.isComposing && channel.value==='daily' && daily) queryShares();
            };
            input.oncompositionend=()=>input.oninput({});
            channel.onchange=()=>queryShares(true);
            drive.onchange=quality.onchange=()=>render();
            return queryShares(true);
        }
        for (const kind of ['全部',...kinds]) {
            const tab=button(kind,()=>switchTo(kind));
            tab.dataset.kind=kind;
            tabs.append(tab);
        }
        form.onsubmit=e=>{e.preventDefault();querySites();};
        // 输入法组词期间不请求站点。若最后一个 input 已在组词内触发，结束后补一次查询。
        input.addEventListener('compositionstart',()=>clearTimeout(timer));
        input.addEventListener('compositionend',()=>{ clearTimeout(timer); timer=setTimeout(typed,0); });
        input.oninput=event=>{
            if (event.isComposing) return;
            clearTimeout(timer);
            typed();
        };
        function typed() {
            cancel();
            const previous=mode,hadOnline=online.length>0;
            online=[];status='';
            mode=input.value.trim()?'全部':initial;
            markTabs();
            const reset=order!=='最热' || year.value || type.value || region.value;
            order='最热';
            if (previous!==mode || hadOnline) resetFilters();
            else if (reset) {
                year.value=type.value=region.value='';
                drawFilters();
            }
            render();
            if (loaded && needsOnline(input.value,visible)) timer=setTimeout(querySites,650);
        }
        year.onchange=type.onchange=region.onchange=()=>{
            clearTimeout(timer);
            render();
        };
        switchTo(initial,initialTerm);
    }
    for (const tab of nav.querySelectorAll('button')) tab.onclick=()=>open(tab.dataset.shelf);
    // 站内片单按上映年份和可选来源数排列，不把收录量称作播放量。
    async function recent(sources,kind,tag='',offset=0,limit=6) {
        const active=new Set(sources);
        const {entries}=await load();
        const region={华语:'中国',欧美:'美国|英国|法国|德国|加拿大|意大利|西班牙',韩国:'韩国',日本:'日本',
            韩剧:'韩国',美剧:'美国',日剧:'日本',国产剧:'中国大陆',英剧:'英国',港剧:'中国香港'}[tag];
        const genre=['动作','喜剧','爱情','科幻','悬疑','恐怖'].includes(tag)?tag:'';
        const rows=entries.filter(row=>active.has(row.source_code) && row.kind===kind &&
            !/抢先|枪版|预告|TS版|TC/i.test(row.vod_remarks) &&
            (!region || region.split('|').some(value=>row.region.startsWith(value))) &&
            (!genre || row.genre.startsWith(genre)) && (tag!=='经典' || Number(row.vod_year)<2010));
        const films=group(rows,kind,'','','');
        const start=offset<films.length?offset:0;
        return films.slice(start,start+limit);
    }

    async function sample(source,title) {
        const rows=(await load()).bySource.get(source)||[];
        const term=normalizeSearchTitle(title);
        return rows.find(row=>normalizeSearchTitle(row.vod_name)===term) ||
            rows.find(row=>row.kind==='电影' && !/TC|预告/.test(row.vod_remarks)) || rows[0];
    }
    return {lookup,cachedLines,open,group,cardData,arrange,recent,needsOnline,catalogView,shareLink,parseShares,dailyShares,shareQuery,shareQuality,shareFacts,mergeFilms,sample};
})();
