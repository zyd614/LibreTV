// 电影片库。内置片目按影片补充分类，实测版本只存编号和解码信息。
const Cinema = (() => {
    const cacheKey = 'cinemaVerified';
    const ttl = 7*86400000;
    const groups = ['全部','4K','2160p','蓝光','短片','原始文件'];
    const genres = {
        喜剧:'九叔归来2 抓娃娃 好东西 飞驰人生2 火锅艺术家 冰雪猴 一起过家家 断魂剑 女友礼拜五 谜中谜 将军号 马戏团 上帝小园地 一桶血 犯罪的都市 飞天两条友 从汤到坚果 天生一对 罪恶假期',
        动作:'伏虎武松 白发魔女传 有匪·破雪斩 狄仁杰：长安变 狄仁杰之迷雾神都 重装机甲4巨兽来袭 蓬莱龙棺之徐福宝藏 奇门暗刃 狙击英雄 夺命狙击3破晓 狼蛇行动 血战到底 破毒行动 猎魔行动 紧箍咒之不法山 蛛仙 飞驰人生2 龙骨遗冢 缉毒使命 雷霆营救 八面埋伏 斩毒行动 断魂剑 绝命狙击 狙击精英之纳米危机 铁血女枪手 关中诡事之雾隐藏棺 战无不胜 除恶：飞车党 将军号',
        剧情:'双塔英雄 好东西 生还 洛桑的家事 时间旅馆 冰雪猴 一个明星的诞生 潜艇 红色街道 红衣女郎 最卑贱的人 金钱 上帝小园地 壮志千秋 蓝天使 弃妇怨 摩洛哥 雨 人生的枷锁 安娜·克里斯蒂 我们的小镇 琼斯皇 动物王国 圣女贞德蒙难记 南方人 银色鱼群',
        犯罪:'破毒行动 猎魔行动 战无不胜 缉毒使命 斩毒行动 除恶：飞车党 绕道 红色街道 玩家马布斯博士 大爵士乐队 金钱 追逐 堪萨斯城机密 午夜鲍厄里',
        悬疑:'狄仁杰之夺魂梦魇 狄仁杰：长安变 狄仁杰之迷雾神都 狄仁杰之飞头罗刹 碟仙怪谈 千鹤先生 黑金村传说 八面埋伏 蝙蝠 卡里加里博士的小屋 谜中谜 谋杀 追逐 淑女拒绝',
        战争:'狙击英雄 夺命狙击3破晓 狼蛇行动 血战到底 双塔英雄 生还 铁血女枪手 将军号 全力以赴 永别了，武器',
        爱情:'蛛仙 时间旅馆 梁祝传说 一个明星的诞生 女友礼拜五 红衣女郎 蓝天使 摩洛哥 人生的枷锁 永别了，武器 天堂鸟',
        冒险:'楼兰传说：幽灵军队 蓬莱龙棺之徐福宝藏 楚幽秘境 龙骨遗冢 关中诡事之雾隐藏棺 雷霆营救 绝命狙击 海盗船长 失落的世界 银色鱼群',
        奇幻:'九叔归来2 楼兰传说：幽灵军队 狄仁杰之飞头罗刹 楚幽秘境 紧箍咒之不法山 蛛仙 梁祝传说 关中诡事之雾隐藏棺 浮士德 冰雪女王',
        科幻:'重装机甲4巨兽来袭 狙击精英之纳米危机 地球上最后一个人 大都会 失落的世界 黄蜂女',
        恐怖:'碟仙怪谈 千鹤先生 活死人之夜 卡里加里博士的小屋 狂欢节惊魂 地球上最后一个人 一桶血 吸血蝙蝠 黄蜂女',
        西部:'独眼龙 不法之徒 大追踪 壮志千秋',
        动画:'冰雪女王',
        武侠:'狄仁杰之夺魂梦魇 伏虎武松 白发魔女传 有匪·破雪斩 奇门暗刃 八面埋伏 断魂剑'
    };
    const catalogTags = new Map();
    for (const [tag,titles] of Object.entries(genres)) {
        for (const title of titles.split(' ')) {
            if (!catalogTags.has(title)) catalogTags.set(title,[]);
            catalogTags.get(title).push(tag);
        }
    }
    const regions = {
        德国:'卡里加里博士的小屋 浮士德 玩家马布斯博士 最卑贱的人 大都会 蓝天使',
        法国:'金钱 圣女贞德蒙难记', 英国:'谋杀', 苏联:'冰雪女王', 意大利:'地球上最后一个人'
    };
    const normalize = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[\s’'《》·-]/g,'');
    function describe(film) {
        if (film.source==='blender') return {areas:[],genres:[]};
        const title=film.name.split(' ')[0];
        const areas=Object.keys(regions).filter(area=>regions[area].split(' ').includes(title));
        if (film.source==='youtube') areas.push('中国大陆');
        if (!areas.length || title==='地球上最后一个人') areas.push('美国');
        return {areas,genres:catalogTags.get(title) || []};
    }

    function source(key) {
        if (typeof key!=='string') return;
        const site=Object.hasOwn(API_SITES,key) ? API_SITES[key] :
            /^custom_\d+$/.test(key) ? getCustomApiInfo(key.slice(7)) : null;
        if (site && !site.qualitySource && !site.isAdult && !site.adult) return site;
    }
    const featureType = type => /电影|剧情|喜剧|爱情|动作|科幻|奇幻|惊悚|冒险|悬疑|武侠|犯罪|恐怖|战争|动画片|动漫电影|纪录片|西部|历史片|家庭片/.test(type) &&
        !/电视剧|连续剧|短剧|短片|网红|剧集|解说|花絮|预告|伦理|综艺|体育|写真|福利|成人|情色|三级片|无码|有码|日韩AV|国产AV/.test(type);
    function eligible(hit) {
        return typeof hit?.vod_name==='string' && !!hit.vod_name.trim() && /^[\w-]+$/.test(String(hit.vod_id || '')) && featureType(hit.type_name) &&
            !/解说|预告|花絮|抢先|枪版|样片|演示片|合集|第\s*\d+\s*集/.test(hit.vod_name+' '+(hit.vod_remarks || ''));
    }
    function quality({width,height}) {
        if (!Number.isInteger(width) || !Number.isInteger(height) || width<2000 || height<1400) return;
        if (width>=3840) return '4K';
        if (height===2160) return '2160p';
    }
    function records() {
        const saved=Library.read(cacheKey,[]);
        return Array.isArray(saved) ? saved.filter(v=>v?.at>Date.now()-ttl && quality(v) && typeof v.name==='string' &&
            /^[\w-]+$/.test(v.id) && typeof v.source==='string' && Array.isArray(v.genres) && Array.isArray(v.areas)) : [];
    }
    function remember(hit, count, actual) {
        if (count!==1 || !actual?.playing || !quality(actual) || !Number.isFinite(actual.duration) ||
            actual.duration<3600 || !eligible(hit) || !source(hit.source_code)) return false;
        const year=String(hit.vod_year || '').match(/(?:18|19|20)\d{2}/)?.[0];
        if (!year) return false;
        const areas=Library.plain(hit.vod_area).split(/[,，、/ ]+/).filter(Boolean)
            .map(v=>['大陆','中国内地','内地'].includes(v)?'中国大陆':v);
        const tags=Object.keys(genres).filter(g=>String(hit.type_name+' '+(hit.vod_class || '')).includes(g));
        if (!tags.length) tags.push(Library.plain(hit.type_name,20));
        const record={name:Library.plain(hit.vod_name),source:hit.source_code,id:String(hit.vod_id),year,
            width:actual.width,height:actual.height,duration:Math.round(actual.duration),genres:tags,areas,at:Date.now()};
        const rest=records().filter(v=>v.source!==record.source || v.id!==record.id);
        try { Library.save(cacheKey,[record,...rest].slice(0,150)); } catch { return false; }
        return true;
    }

    function catalog(enabled) {
        const films=QualitySources.originals().map(f=>({...f,...describe(f),
            variants:f.variants?.map(v=>({...v,...describe(v)})) || []}));
        for (const v of records()) {
            const site=source(v.source);
            if (!site || !enabled.includes(v.source)) continue;
            for (const group of ['全部',quality(v)]) {
                const row={...v,group,local:true,variants:[],files:[v.width+'×'+v.height,
                    site.name,'实测',Math.round(v.duration/60)+' 分钟'].join(' · ')};
                const same=films.find(f=>f.group===group && f.year===v.year && normalize(f.name)===normalize(v.name));
                if (same) same.variants.push(row);
                else films.push(row);
            }
        }
        return films;
    }

    function select(films, {group,query,area,genre,year,lossless,sort}) {
        const term=normalize(query);
        const matches=v=>(!lossless || v.lossless) && (!year || v.year===year) &&
            (!genre || v.genres.includes(genre)) && (!area || v.areas.includes(area)) &&
            (!term || [v.name,v.year,v.files,...v.genres,...v.areas,...(v.terms||[])].some(t=>normalize(t).includes(term)));
        const items=[];
        for (const film of films) {
            if (film.group!==group) continue;
            const [first,...variants]=[film,...film.variants].filter(matches);
            if (first) items.push({...first,variants});
        }
        if (sort==='new') items.sort((a,b)=>Number(b.year)-Number(a.year));
        if (sort==='old') items.sort((a,b)=>Number(a.year)-Number(b.year));
        return items;
    }

    function capture(trial) {
        const {hit,data}=trial;
        const meta=data.videoInfo || {};
        return remember({...hit,type_name:meta.type || hit.type_name,vod_year:meta.year || hit.vod_year,
            vod_area:meta.area || hit.vod_area},data.episodes.length,trial);
    }

    // 片名往往不含画质。另查最近更新页，把备注或播放线路标了超高清的影片排在前面。
    const tagged=hit=>getQualityTags(hit).includes('4K');
    async function candidatesFor(key,title,signal,genre) {
        if (title) {
            let answered=false;
            const hits=await searchByAPIAndKeyWord(key,title,{signal,onStatus:ok=>{answered=ok;}});
            if (!answered && !hits.length) return;
            return hits.filter(hit=>eligible(hit) && normalizeSearchTitle(hit.vod_name)===normalizeSearchTitle(title));
        }
        const site=source(key);
        const controller=new AbortController();
        const cancel=()=>controller.abort();
        const timeout=setTimeout(cancel,Math.min(10000,TVSettings.timeout()));
        signal.addEventListener('abort',cancel,{once:true});
        const matches=new Map();
        let answered=false;
        async function read(path) {
            if (controller.signal.aborted) return;
            try {
                const data=await requestCms(site.api || site.url,'?ac='+path,
                    API_CONFIG.search.headers,controller.signal,site.mirror);
                answered=true;
                return data;
            } catch { /* 个别接口不支持分类或关键词，继续尝试其余接口。 */ }
        }
        function add(data,requireTag=false) {
            for (const hit of data?.list || []) {
                if (!eligible(hit) || (requireTag && !tagged(hit))) continue;
                const id=String(hit.vod_id);
                if (!matches.has(id)) matches.set(id,{...hit,source_code:key});
            }
        }
        try {
            add(await read('videolist&wd=4K'),true);
            if (matches.size<2) {
                const recent=await read('list&pg=1');
                add(recent);
                // 最新页常被更新中的剧集占满。只用本站返回的具体电影类编号，不猜各站的分类。
                const types=Array.isArray(recent?.class) ? recent.class.filter(t=>
                    /^\d+$/.test(t?.type_id) && featureType(t.type_name)) : [];
                const category=types.find(t=>tagged({vod_name:t.type_name})) ||
                    types.find(t=>t.type_name.includes(genre)) ||
                    types.find(t=>/动作|科幻|喜剧|剧情/.test(t.type_name));
                if (category) add(await read('videolist&t='+category.type_id+'&pg=1'));
                else if (!recent) add(await read('videolist&pg=1'));
            }
        } finally {
            clearTimeout(timeout);
            signal.removeEventListener('abort',cancel);
        }
        if (!answered) return;
        return [...matches.values()].sort((a,b)=>Number(tagged(b))-Number(tagged(a)) ||
            Number(b.type_name.includes(genre))-Number(a.type_name.includes(genre)) ||
            (parseInt(b.vod_year,10)||0)-(parseInt(a.vod_year,10)||0));
    }

    async function scan(keys, query, signal, report, genre) {
        if (signal.aborted) return;
        const sites=keys.filter(key=>source(key) && !TVSettings.paused(key));
        if (!sites.length) return report('没有可用的点播源，请先在设置里选择。');
        const title=query.trim();
        const candidates=[];
        let checked=0, answered=0, tested=0, found=0;
        const categories=['动作','科幻','剧情','喜剧'];
        report('正在查询 '+sites.length+' 个片源…');
        await Library.pool(sites,4,async (key,index)=>{
            try {
                const matches=await candidatesFor(key,title,signal,genre || categories[index%categories.length]);
                if (matches) {
                    answered++;
                    candidates.push(...matches.slice(0,2));
                }
            } catch {}
            if (!signal.aborted) report('已查询 '+(++checked)+' / '+sites.length+' 个片源');
        },signal);
        if (signal.aborted) return;
        const batch=candidates.sort((a,b)=>Number(tagged(b))-Number(tagged(a))).slice(0,12);
        await Library.pool(batch,2,async hit=>{
            try {
                const result=await SourceTrial.testFilm(hit,signal,undefined,true);
                if (result?.saved) found++;
            } catch {}
            if (!signal.aborted) report('已试播 '+(++tested)+' / '+batch.length+' 条，确认 '+found+' 条超高清线路');
        },signal);
        if (!signal.aborted) {
            const help=found?'已存入「全部」，搜“实测”可查看。':title?'':'输入完整片名可指定电影。';
            const failed=answered<sites.length?'其中 '+(sites.length-answered)+' 个未响应，':'';
            report('查过 '+sites.length+' 个源，'+failed+'试播 '+tested+' 条，确认 '+found+' 条超高清线路。'+help);
        }
    }

    return {groups,catalog,select,eligible,source,remember,capture,quality,scan,clear:()=>Library.save(cacheKey,[])};
})();
