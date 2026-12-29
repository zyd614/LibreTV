// 获取自定义API信息
function getCustomApiInfo(customApiIndex) {
    const index = parseInt(customApiIndex);
    if (isNaN(index) || index < 0 || index >= customAPIs.length) {
        return null;
    }
    return customAPIs[index];
}

// 资源站有时会忽略 wd，返回最新更新列表。只按片名或明确的别名判断相关性。
const SEARCH_RANK = { EXACT: 0, PREFIX: 1, CONTAINS: 2, ALIAS: 3 };

function getQualityTags(item = {}) {
    if (API_SITES[item.source_code]?.qualitySource) return item.qualityTags || [];
    const text = [item.vod_name, item.type_name, item.vod_remarks, item.vod_play_from, item.vod_play_note].filter(Boolean).join(' ');
    const tags = [];
    const add = (label, pattern) => { if (pattern.test(text) && !tags.includes(label)) tags.push(label); };
    add('BD', /(?:blu[- ]?ray|bdrip|bdmv|蓝光)/i);
    add('BDRemux', /(?:bd[- ]?remux|bdremux|remux)/i);
    add('WEB-DL', /(?:web[- ]?dl|web\.?rip)/i);
    add('HDR', /(?:hdr10\+?|dolby[ -]?vision|杜比视界|\bhdr\b)/i);
    add('无损音频', /(?:truehd|dts[- .]?hd|flac|无损音频)/i);
    add('4K', /(?:^|[^0-9])(?:2160p?|4k)(?![0-9])|uhd|超高清/i);
    if (Array.isArray(item.qualityTags)) for (const tag of item.qualityTags) if (tag && !tags.includes(tag)) tags.push(String(tag));
    return tags.slice(0, 6);
}

// 只剥离已知电影栏目附加的清晰度尾标，保留续集数字、语言和版本信息。
function listingTitle(name,type) {
    if (type!=='4K电影' || typeof name!=='string') return name;
    return name.replace(/\s*(?:【4K】|\[4K\]|（4K）|\(4K\)|4K)\s*$/i,'').trim() || name;
}

function listingRemarks(item) {
    const text=String(item.vod_remarks||'').trim();
    return /^(?:更新|更新至)?(?:4K|2160p?|超高清|UHD|0)$/i.test(text)?'':text;
}

function normalizeSearchTitle(title) {
    return title.normalize('NFKC').toLowerCase().replace(/[\s\u200b-\u200d\ufeff·•:《》“”‘’"'!?,，。()【】\[\]\-_.]+/g, '');
}

function splitYear(title) {
    const match=title.match(/^(.+?)(?:\s+|\s*[\[(【])((?:19|20)\d{2})年?[\])】]?$/);
    let year='';
    if (match && Number(match[2])<=new Date().getFullYear() && normalizeSearchTitle(match[1])) {
        title=match[1].trim();
        year=match[2];
    }
    return {title,year};
}

function titleQuery(raw) {
    const parsed=splitYear(raw.normalize('NFKC').trim());
    const title=parsed.title.replace(/^[《“"](.+)[》”"]$/,'$1').trim();
    const year=parsed.year;
    return {title,keyword:normalizeSearchTitle(title),year};
}

// 只放宽查找时的写法。合并影片、切换来源仍核对原片名，国语和粤语不能互换。
function searchSpelling(text) {
    const title=normalizeSearchTitle(text);
    return title.replace(/(国语|普通话|粤语|日语|英语)版?$/,(all,language)=>language==='普通话'?'国语':language)
        .replace(/第([一二三四五六七八九]?十[一二三四五六七八九]?|[一二三四五六七八九])(季|部)/g,(_,number,unit)=>{
            const value=s=>'一二三四五六七八九'.indexOf(s)+1;
            const [tens,ones]=number.split('十');
            return '第'+(ones===undefined?value(tens):(tens?value(tens):1)*10+(ones?value(ones):0))+unit;
        });
}

function filmQuery(raw) {
    const text=raw.normalize('NFKC').trim();
    // 只有用空格单独写在末尾的类别才作为筛选，保留《扯淡电影史》等片名。
    const suffix=/^(.+?)\s+(电影|电视剧|剧集|动漫|纪录片|纪录|综艺|短剧)$/;
    const first=splitYear(text);
    const match=first.title.match(suffix);
    const query=titleQuery(match?match[1]:text);
    const kind=match ? ({电视剧:'剧集',纪录片:'纪录'}[match[2]] || match[2]) : '';
    const keyword=searchSpelling(query.title);
    const base=query.title.replace(/\s*(?:[(]?(?:国语|普通话|粤语|日语|英语)版?[)]?|第[\d一二三四五六七八九十]{1,3}(?:季|部))$/,'').trim();
    return {title:base || query.title,keyword,year:first.year || query.year,kind};
}

function searchAliases(aliases) {
    return typeof aliases==='string' && aliases
        ? aliases.split(/[/,，、;；|]/).map(searchSpelling).filter(Boolean) : [];
}

function getSearchMatchRank(item, keyword, year='', kind='') {
    if (typeof item?.vod_name !== 'string' || !item.vod_name.trim()) return -1;
    if (!keyword || (year && String(item.vod_year||'').match(/(?:19|20)\d{2}/)?.[0]!==year)) return -1;

    if (kind && (item.kind || mediaKind(item))!==kind) return -1;
    const title = item.indexed && item.searchSpelling || searchSpelling(item.vod_name);
    if (title === keyword) return SEARCH_RANK.EXACT;
    if (item.vod_year && title===keyword+item.vod_year) return SEARCH_RANK.EXACT;
    // 片名中的数字要完整匹配，避免把“飞驰人生2004”当作“飞驰人生2”。
    let pos=title.indexOf(keyword);
    while (pos>=0 && keyword) {
        const partialStart=/^\d/.test(keyword) && /\d/.test(title[pos-1] || '');
        const partialEnd=/\d$/.test(keyword) && /\d/.test(title[pos+keyword.length] || '');
        if (!partialStart && !partialEnd) return pos===0 ? SEARCH_RANK.PREFIX : SEARCH_RANK.CONTAINS;
        pos=title.indexOf(keyword,pos+1);
    }

    // 别名只接受完整匹配，避免短关键词命中无关副标题。
    if (item.indexed && Array.isArray(item.searchAliases)) {
        return item.searchAliases.includes(keyword) ? SEARCH_RANK.ALIAS : -1;
    }
    for (const aliases of [item.vod_sub, item.vod_alias]) {
        if (typeof aliases === 'string' && aliases.split(/[/,，、;；|]/).some(alias =>
            searchSpelling(alias) === keyword
        )) return SEARCH_RANK.ALIAS;
    }
    return -1;
}

function compareSearchResults(a, b) {
    return a.searchRank - b.searchRank ||
        a.vod_name.localeCompare(b.vod_name, 'zh-CN') ||
        a.source_name.localeCompare(b.source_name, 'zh-CN');
}

// 索引查询独立运行，不排在慢站点后面。
function searchSites(sources, signal, run) {
    const network=globalThis.navigator?.connection;
    const limit=network?.saveData || /^(slow-)?2g$/.test(network?.effectiveType) ? 4 :
        network?.effectiveType==='3g' ? 6 : 12;
    return Library.pool(sources,limit,run,signal);
}

// 只在当前页复用普通内置源的搜索列表。详情、播放地址、自定义接口和画质探测独立处理。
const SearchPages = (() => {
    const active=new Map(), recent=new Map();
    const ttl=30000;
    function remember(key,data) {
        if (!data.list.length || data.list.length>100 || key.length>2048 || data.code===0 || data.code==='0') return;
        const list=data.list.map(item=>{
            if (!item) return null;
            const {vod_id,vod_name,vod_year,vod_sub,vod_alias,vod_pic,vod_area,vod_remarks,
                vod_play_from,vod_play_note,type_id,type_name,vod_class,vod_total,qualityTags}=item;
            return {vod_id,vod_name,vod_year,vod_sub,vod_alias,vod_pic,vod_area,vod_remarks,
                vod_play_from,vod_play_note,type_id,type_name,vod_class,vod_total,qualityTags};
        });
        const json=JSON.stringify({pagecount:data.pagecount,list});
        if (json.length>32768) return;
        recent.delete(key);
        recent.set(key,{at:Date.now(),json});
        if (recent.size>160) recent.delete(recent.keys().next().value);
    }

    async function read(site,path,headers,signal,refresh,markNetwork) {
        const key=JSON.stringify([site.api,site.mirror,path]);
        const cached=recent.get(key);
        if (cached && !refresh && Date.now()-cached.at<ttl) return JSON.parse(cached.json);
        recent.delete(key);
        let task=active.get(key);
        if (!task || (refresh && !task.refresh)) {
            const controller=new AbortController();
            task={controller,readers:0,refresh};
            active.set(key,task);
            markNetwork();
            const options={...headers,'X-LibreTV-Search':refresh?'refresh':'list'};
            task.result=requestCms(site.api,path,options,controller.signal,site.mirror)
                .then(data=>{
                    if (active.get(key)===task && !controller.signal.aborted) remember(key,data);
                    return data;
                }).finally(()=>{ if (active.get(key)===task) active.delete(key); });
        }
        // 片库和首页可同时等待同一页。最后一个等待者离开时才取消底层请求。
        task.readers++;
        let stop;
        const aborted=new Promise((_,reject)=>{stop=()=>reject(Error('查询已取消'));});
        signal.addEventListener('abort',stop,{once:true});
        try {
            if (signal.aborted) stop();
            return await Promise.race([task.result,aborted]);
        } finally {
            signal.removeEventListener('abort',stop);
            task.readers--;
            if (task.readers===0) {
                if (active.get(key)===task) active.delete(key);
                task.controller.abort();
            }
        }
    }
    return {read};
})();

async function searchByAPIAndKeyWord(apiId, query, { signal, onPage, onStatus, refresh=false, firstPage=false, reusePages=false } = {}) {
    if (signal?.aborted) return [];
    if (API_SITES[apiId]?.indexOnly) {
        if (typeof OpenCatalog==='undefined') return [];
        const hits=await OpenCatalog.lookup([apiId],query).catch(()=>[]);
        if (signal?.aborted) return [];
        onPage?.(hits);
        return hits;
    }
    const results = [];
    const seenIds = new Set();
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    // 同一数据源的所有分页共用超时，后续页失败时保留已找到的结果。
    let answered = false, network = false;
    const timeoutId = setTimeout(() => controller.abort(), window.TVSettings?.timeout() ?? 15000);
    const started = Date.now();

    try {
        const {title,keyword,year,kind} = filmQuery(query);
        if (!keyword) return [];

        const isCustom = apiId.startsWith('custom_');
        const site = isCustom ? getCustomApiInfo(apiId.slice('custom_'.length)) : API_SITES[apiId];
        const baseUrl = isCustom ? site?.url : site?.api;
        if (!baseUrl) return [];

        if (site.qualitySource && window.QualitySources) {
            network=true;
            const sourceResults = await window.QualitySources.search(apiId, title, { signal: controller.signal });
            const matchedResults = sourceResults.map(item => ({
                ...item,
                searchRank: getSearchMatchRank(item, keyword, year,kind)
            })).filter(item => item.searchRank >= 0);
            onPage?.(matchedResults);
            answered = true;
            return matchedResults;
        }

        const config = API_CONFIG.search;
        const encodedQuery = encodeURIComponent(title);
        let pageCount = 1;
        for (let page = 1; page <= pageCount && !controller.signal.aborted; page++) {
            const path = page === 1
                ? config.path + encodedQuery
                : config.pagePath.replace('{query}', encodedQuery).replace('{page}', page);
            const share=!isCustom && !apiId.startsWith('feed_') && !site.adult && !site.qualitySource && !site.custom &&
                (!!onPage || firstPage || reusePages);
            if (!share) network=true;
            const data = share
                ? await SearchPages.read(site,path,config.headers,controller.signal,refresh,()=>{network=true;})
                : await requestCms(baseUrl,path,config.headers,controller.signal,isCustom ? undefined : site.mirror);
            if (controller.signal.aborted) break;
            answered = true;
            if (page === 1 && !firstPage) {
                pageCount = Math.min(Number(data.pagecount) || 1, window.TVSettings?.pages() ?? config.maxPages);
            }

            const previousCount = results.length;
            let skippedFilter=false;
            for (const raw of data.list) {
                if (!raw) continue;
                const type_name=listingType(apiId,raw);
                const item={...raw,type_name,vod_name:listingTitle(raw.vod_name,type_name),source_code:apiId};
                const searchRank = getSearchMatchRank(item, keyword);
                if (searchRank < 0) continue;

                const id = String(item.vod_id ?? '');
                if (!id || seenIds.has(id)) continue;
                seenIds.add(id);
                if ((year && String(item.vod_year||'').match(/(?:19|20)\d{2}/)?.[0]!==year) ||
                    (kind && mediaKind(item)!==kind)) {
                    skippedFilter=true;
                    continue;
                }
                results.push({
                    ...item,
                    searchRank,
                    source_name: String(site.name || apiId),
                    api_url: isCustom ? baseUrl : undefined
                });
            }

            // 空页、整页不相关或重复返回同一页时，不再请求后续页。
            if (controller.signal.aborted || (results.length === previousCount && !skippedFilter)) break;
            if (results.length>previousCount) onPage?.(results.slice(previousCount));
        }
    } catch (error) {
        if (!controller.signal.aborted) console.warn('API 搜索失败:', apiId, error);
    } finally {
        if (!signal?.aborted && (onPage || firstPage) && network) window.TVSettings?.record(apiId, answered, Date.now() - started);
        clearTimeout(timeoutId);
        signal?.removeEventListener('abort', cancel);
        if (!signal?.aborted) onStatus?.(answered);
    }
    return results;
}

// 同一个题材可用于电影和短剧，原站的父分类和集数比题材更可靠。
function mediaKind(item) {
    const type = String(item.type_name || '').trim();
    const remarks = String(item.vod_remarks || '');
    if (/解说|预告|花絮/.test(type)) return '解说预告';
    if (/短剧|爽剧|反转|古装仙侠|现代都市|言情总裁|脑洞|重生民国|穿越现代|女频恋爱|年代穿越|成长逆袭|穿越年代|现代言情|女恋总裁|闪婚离婚|悬疑烧脑/.test(type) ||
        (item.source_code==='yzzy' && (/^(?:动作|喜剧|爱情|科幻|剧情|奇幻|悬疑|惊悚|恐怖|战争|冒险|犯罪|武侠|家庭|古装|历史|灾难|西部)$/.test(type) ||
        (Number(item.type_id)>=96 && Number(item.type_id)<=116)))) return '短剧';
    if (/纪[录实]|记录片/.test(type)) return '纪录';
    if (/综艺/.test(type)) return '综艺';
    const serial = /\d+\s*集|全集完结/.test(remarks);
    if (/动漫|动画|漫剧/.test(type)) {
        const oneOff=/电影/.test(type) || (/^动画片?$/.test(type) && /正片|HD|BD|高清|超清/i.test(remarks));
        return !serial && oneOff ? '电影' : '动漫';
    }
    if (serial || /剧$/.test(type) && type!=='喜剧') return '剧集';
    if (/电影|片$|^(动作|喜剧|爱情|科幻|剧情|奇幻|悬疑|惊悚|恐怖|战争|冒险|犯罪|武侠|家庭|古装|历史|灾难|西部)$/.test(type)) return '电影';
    return item.kind || '其他';
}

// 不合并同年同名的电影、剧集和解说。保留各站原始编号。
function searchGroupKey(hit) {
    let title = hit.indexed && hit.searchTitle || normalizeSearchTitle(hit.vod_name);
    const year = String(hit.vod_year || '').match(/(?:19|20)\d{2}/)?.[0] || '';
    if (year && title.length>4 && title.endsWith(year) && !/^\d+$/.test(title)) title=title.slice(0,-4);
    return JSON.stringify([title || hit.vod_name, year, hit.indexed && hit.kind || mediaKind(hit)]);
}

function addSearchHit(groups, results, hit, merge) {
    const key=searchGroupKey(hit);
    const group = merge && groups.get(key);
    if (group) {
        group.alternatives.push(hit);
        if (hit.searchRank<group.searchRank) group.searchRank=hit.searchRank;
        if (!group.vod_pic && hit.vod_pic) group.vod_pic = hit.vod_pic;
        return group;
    }
    const entry = { ...hit, alternatives: [hit] };
    groups.set(key, entry);
    results.push(entry);
    return entry;
}
