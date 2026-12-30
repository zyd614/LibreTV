// 同片换源只比较可用的实际尺寸，不按片名中的“高清”“蓝光”等字样猜画质。
const SourceQuality = (() => {
    const year = text => String(text || '').match(/(?:18|19|20)\d{2}/)?.[0] || '';
    function sameTitle(a,b,date) {
        const key=value=>{
            const name=normalizeSearchTitle(String(value));
            return date && name.endsWith(date) && !/^\d+$/.test(name) ? name.slice(0,-4) : name;
        };
        return Boolean(a && b && key(a) && key(a)===key(b));
    }
    const validSize = v => Number.isInteger(v?.width) && v.width > 0 && Number.isInteger(v?.height) && v.height > 0;
    const size = v => v.width + '×' + v.height;
    function label(v) {
        const pixels = size(v);
        if (v.width >= 3840 && v.height >= 2160) return formatVideoResolution(v.width,v.height);
        return [2160,1440,1080,720,480,360].includes(v.height) ? v.height+'P · '+pixels : pixels;
    }

    function matches(film, hit, info = {}) {
        const date=year(film.year);
        if (!(sameTitle(film.title,hit.vod_name,date) ||
            sameTitle(film.title,listingTitle(hit.vod_name,hit.type_name),date)) || !hit.vod_id || !/^[\w.-]+$/.test(hit.vod_id)) return false;
        if (info.title && !sameTitle(film.title,info.title,date) &&
            !sameTitle(film.title,listingTitle(info.title,info.type || hit.type_name),date)) return false;
        const years = new Set([film.year,hit.vod_year,info.year].map(year).filter(Boolean));
        return years.size <= 1 && !/解说|预告|花絮/.test([hit.type_name,info.type].join(' '));
    }

    // 播放清单可能倒序、缺集或混有预告。两边都有集号时必须精确对应。
    function episodeIndex(film, data) {
        const episodes = data.episodes;
        if (!Array.isArray(episodes) || !episodes.length) return -1;
        const numbers = data.videoInfo?.episodeNumbers || [];
        // 剧集换线时只认可明确集号，不能假设另一站也按相同顺序排列。
        if (film.kind==='剧集' && (!film.number || !numbers.includes(film.number))) return -1;
        if (film.count === 1 && episodes.length > 1 && !film.number) return -1;
        if (film.count > 1 && episodes.length === 1 && !numbers[0]) return -1;
        if (numbers.some(n => n > 0)) {
            const wanted = film.number || film.index + 1;
            const index = numbers.indexOf(wanted);
            return index === numbers.lastIndexOf(wanted) && index < episodes.length ? index : -1;
        }
        if (film.number && film.number !== film.index + 1) return -1;
        if (film.count > 1 && film.count !== episodes.length) return -1;
        return film.index < episodes.length ? film.index : -1;
    }

    // 有集号时只前进或后退一集，缺集、重号和未标明的花絮留给用户手动选择。
    function adjacent(numbers,count,index,step) {
        if (numbers?.some(n=>Number.isInteger(n) && n>0)) {
            const current=numbers[index];
            if (numbers.length!==count || !Number.isInteger(current) || current<=0 || current+step<=0 ||
                numbers.indexOf(current)!==numbers.lastIndexOf(current)) return -1;
            const next=numbers.indexOf(current+step);
            return next===numbers.lastIndexOf(current+step) ? next : -1;
        }
        const next=index+step;
        return next>=0 && next<count ? next : -1;
    }

    function compatibleDuration(original, candidate, position) {
        if (!Number.isFinite(candidate) || candidate <= position) return false;
        if (!Number.isFinite(original) || original <= 0) return true;
        // 容许片头片尾略有差别，排除预告片和时长差异明显的剪辑版。
        return Math.abs(original-candidate) <= Math.max(2, Math.min(120, original * 0.04));
    }

    function groups(entries, compare = (a,b)=>a.ms-b.ms) {
        const map = new Map();
        for (const entry of entries) {
            if (entry.failed || entry.embed) continue;
            for (const level of entry.levels || []) {
                if (!validSize(level)) continue;
                const key = size(level);
                if (!map.has(key)) map.set(key,{width:level.width,height:level.height,options:[]});
                const options = map.get(key).options;
                if (!options.some(item=>item.url===entry.url)) options.push(entry);
            }
        }
        for (const group of map.values()) {
            group.options.sort((a,b)=>Number(confirmed(b,group))-Number(confirmed(a,group)) || compare(a,b));
            group.confirmed=group.options.filter(option=>confirmed(option,group)).length;
        }
        return [...map.values()].sort((a,b)=>b.width*b.height-a.width*a.height);
    }

    // 有些站将发行年直接拼在片名后。查其它站时去掉相同的年份，结果仍按原名和年份核验。
    function searchTitle(film) {
        const date=year(film.year);
        const title=film.title.trim();
        if (!date || !title.endsWith(date) || /^\d+$/.test(normalizeSearchTitle(title))) return title;
        const base=title.slice(0,-4).trim();
        return base && !/\d$/.test(base) ? base : title;
    }

    // 试播或换源时按编号查询最新地址，预览取首集，换源严格匹配当前集。
    async function discover(key, film, signal, candidate) {
        const site = candidate || API_SITES[key] || getCustomApiInfo(key.slice(7));
        if (!site) return;
        let hits = key === film.source && film.id
            ? [{vod_id:film.id, vod_name:film.title, vod_year:film.year}]
            : film.matches?.filter(hit=>hit.source_code===key);
        if (!hits?.length) hits = await searchByAPIAndKeyWord(key, searchTitle(film),
            {signal,firstPage:film.recovering});
        // 同名影视可能同时有电影版和剧集版。先排除已知类型不符的记录，再取详情。
        const candidates = hits.filter(hit => {
            if (film.skipId!=null && String(hit.vod_id)===String(film.skipId)) return false;
            if (!matches(film,hit) || /预告|花絮|解说/.test(hit.vod_remarks || '')) return false;
            if (!film.kind || film.kind==='其他') return true;
            const kind=mediaKind(hit);
            return kind==='其他' || kind===film.kind;
        });
        const hit = candidates.find(hit=>year(hit.vod_year) && year(hit.vod_year)===year(film.year)) || candidates[0];
        if (!hit || signal.aborted) return;
        const entry = {key,hit,name:site.name,ms:Infinity};
        const params = new URLSearchParams({id:hit.vod_id,source:key,allLines:'1'});
        if (candidate || key.startsWith('custom_')) {
            params.set('source','custom');
            params.set('customApi',site.url);
            if (site.detail) params.set('customDetail',site.detail);
        }
        const response = await fetch('/api/detail?'+params,{signal});
        if (signal.aborted) return;
        if (!response.ok) {
            if (film.allLines) throw Error('线路详情请求失败');
            return;
        }
        const {code, episodes, videoInfo = {}, extraLines = []} = await response.json();
        if (film.allLines && code>=400) throw Error('线路详情请求失败');
        if (!matches(film,hit,videoInfo) || signal.aborted) return;
        if (film.kind && film.kind!=='其他') {
            const kind=mediaKind({type_name:videoInfo.type || hit.type_name,source_code:key,vod_remarks:videoInfo.remarks});
            if (kind!=='其他' && kind!==film.kind) return;
        }
        const lines = [{episodes, episodeNumbers:videoInfo.episodeNumbers, episodeLabels:videoInfo.episodeLabels,
                sourceIndex:videoInfo.play_source_index, sourceLabel:videoInfo.play_source_name},
            ...extraLines];
        const choices = [];
        for (const [position,line] of lines.entries()) {
            if (!Array.isArray(line?.episodes) || !line.episodes.length) continue;
            const sourceIndex=Number.isInteger(line.sourceIndex) && line.sourceIndex>=0 ? line.sourceIndex : position;
            const data = {episodes:line.episodes, videoInfo:{...videoInfo,
                episodeNumbers:line.episodeNumbers, episodeLabels:line.episodeLabels,
                play_source_index:sourceIndex, play_source_name:line.sourceLabel}};
            let index, missingFirst=false;
            if (film.preview) {
                const numbers=line.episodeNumbers;
                index=numbers?.some(n=>n>0) ? numbers.indexOf(1) : 0;
                if (numbers?.[index]===1 && numbers.lastIndexOf(1)!==index) continue;
                // 手动选集可以看缺首集的线路，智能试播和自动换源仍严格匹配集号。
                if (index<0 && film.allLines && film.kind==='剧集' && numbers.length===data.episodes.length &&
                    numbers.every(n=>Number.isInteger(n) && n>1) && new Set(numbers).size===numbers.length) {
                    index=numbers.reduce((min,n,i)=>n<numbers[min]?i:min,0);
                    missingFirst=true;
                }
            } else index=episodeIndex(film,data);
            if (index < 0) continue;
            const url = data.episodes[index];
            if (!/^https?:\/\//i.test(url) || url===film.url) continue;
            // 两条剧集线路可能只有首集相同。手动展开时由列表按整份剧集地址去重。
            if (!film.allLines && choices.some(item=>item.url===url)) continue;
            const name = lines.length > 1 ? site.name+' · 线路'+(sourceIndex+1) : site.name;
            choices.push({...entry,name,data,index,url,missingFirst});
        }
        return choices;
    }

    // 一条多档 HLS 中，某一档通过试播不等于其它档也已实测。
    function confirmed(entry,level) {
        return !!entry.decoded && !!entry.actual && size(entry.actual)===size(level);
    }
    async function measure(entry,signal) {
        const started=performance.now();
        const dimensions=await probeDecodedResolution(entry.url,7500,signal,{allLevels:true,directOnly:true});
        const raw=dimensions.levels || (validSize(dimensions) ? [dimensions] : []);
        const levels=new Map(raw.filter(validSize).map(v=>[size(v),v]));
        let actual=dimensions.decoded && validSize(dimensions) ? dimensions : undefined;
        const target=raw.find(isUHD);
        if (!actual && target && !signal.aborted && !globalThis.navigator?.connection?.saveData) {
            // 只为声称有 4K 的多档源额外试一次。无法解码时保留原标注供手动重试。
            const probe=await probeDecodedResolution(entry.url,8000,signal,{
                directOnly:true,verify:true,sample:true,crossOrigin:true,target
            });
            if (probe.decoded && probe.playing && validSize(probe) && !signal.aborted) {
                actual={width:probe.width,height:probe.height};
                levels.delete(size(target));
                levels.set(size(actual),actual);
            }
        }
        return {...entry,levels:[...levels.values()],actual,decoded:!!actual,
            ms:levels.size ? Math.round(performance.now()-started) : Infinity};
    }

    async function verify(entries, target, signal, check) {
        for (const entry of entries) {
            if (signal.aborted) return;
            let actual;
            try { actual = await check(entry,target,signal); } catch {}
            if (signal.aborted) return;
            if (validSize(actual) && (!target || size(actual)===size(target))) return {entry,actual};
            // 多档源中某档失效，仍保留其他档位。
            if (target) entry.levels = entry.levels.filter(level=>size(level)!==size(target));
            if (!target || !entry.levels.length) entry.failed=true;
        }
    }

    function destination(href, title, entry, position, requested) {
        const current = new URL(href);
        const next = new URL('player.html',current);
        next.search = new URLSearchParams({
            id:entry.hit.vod_id, source:entry.key, url:entry.url, index:entry.index, title,
            position:Math.max(0,Number(position)||0)
        });
        next.searchParams.set('quality',requested ? requested.width+'x'+requested.height : 'auto');
        const back = current.searchParams.get('returnUrl');
        if (back) next.searchParams.set('returnUrl',back);
        return next.href;
    }
    return {label, size, matches, searchTitle, episodeIndex, adjacent, compatibleDuration, groups, discover, measure, verify, destination};
})();
