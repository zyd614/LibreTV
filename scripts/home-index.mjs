// 采集后运行。复用站内的片名和版本规则，仅打包首页需要的电影和线路编号。
import {execFileSync} from 'node:child_process';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import vm from 'node:vm';

const read=file=>readFileSync(file,'utf8');
const {sites,listingTitle,searchGroupKey,normalizeSearchTitle}=vm.runInNewContext(
    read('js/config.js')+'\n'+read('js/search.js')+
    '\n({sites:API_SITES,listingTitle,searchGroupKey,normalizeSearchTitle})',{window:{}});
const movieKey=(name,year,type)=>searchGroupKey({vod_name:listingTitle(name,type),vod_year:year,indexed:true,kind:'电影'});

function movies(data) {
    const groups=new Map();
    for (const [site,rows] of Object.entries(data)) {
        if (!Array.isArray(rows) || !sites[site] || sites[site].adult || sites[site].qualitySource) continue;
        for (const row of rows) {
            const [,name,year,kind,type]=row;
            if (kind!=='电影') continue;
            const key=movieKey(name,year,type);
            if (!groups.has(key)) groups.set(key,[]);
            groups.get(key).push([site,row]);
        }
    }
    return groups;
}

export function buildHome(data,cards,previous,prior={}) {
    const before=movies(previous);
    const added=new Set(prior.added || []);
    const titles=[];
    for (const [key,group] of movies(data)) {
        const refs=group.filter(([,r])=>!/抢先|枪版|预告|花絮|解说|演唱会|音乐会|写真|(?:^|\W)(?:TS|TC)|更新(?:TS|TC)/i.test(r[1]+' '+r[6]));
        if (!refs.length) continue;
        // 同一部电影有多个栏目时，优先用常规电影栏目提供类型和片名。
        refs.sort((a,b)=>Number(a[1][4]==='4K电影')-Number(b[1][4]==='4K电影'));
        const [,raw,year,,type]=refs[0][1];
        const name=listingTitle(raw,type);
        const info=refs.map(([,r])=>cards[r.slice(1,4).join('\t')]).filter(Boolean);
        const image=info.find(row=>row[0])?.[0] || '';
        const sources=[...new Set(refs.map(([s])=>s))];
        const genre=type==='4K电影'?'电影':/动画|动漫/.test(type)?'动画':type.replace(/^(.{2,})片$/,'$1');
        const lines=refs.map(([site,[id,title,,,category,area,remarks]])=>
            [site,id,category,area,remarks,...(title===raw?[]:[title])]);
        const hits=Math.max(0,...info.map(r=>Number(r[3])||0));
        const score=Math.max(0,...info.map(r=>Number(r[2])||0));
        titles.push({key,name,year,genre,sources,hits,score,image,lines,raw});
    }
    // 只有此前没有这部作品才计作新收录。换源或重排列表不会重置收录次序。
    const order=(a,b)=>b.year-a.year || b.sources.length-a.sources.length || b.score-a.score || b.hits-a.hits;
    titles.sort(order);
    const fresh=titles.filter(f=>!before.has(f.key));
    const byKey=new Map(titles.map(f=>[f.key,f]));
    const arrivals=[...new Set([...fresh,...[...added].map(k=>byKey.get(k)).filter(Boolean)])].slice(0,40);
    const selected=new Set(arrivals);
    const seen=new Map();
    const year=Number(data._meta.updated.slice(0,4));
    const pool=titles.filter(f=>f.image && Number(f.year)>=year-2);
    const ranked=pool.sort((a,b)=>b.sources.length-a.sources.length || b.score-a.score || b.hits-a.hits);
    // 让只勾选少数来源的访客也能拿到候选。普通用户优先看到有备用线路的作品。
    for (const f of [...titles.slice(0,30),...ranked.slice(0,80)]) selected.add(f);
    for (const f of ranked) {
        if (f.sources.some(s=>(seen.get(s)||0)<12)) selected.add(f);
        for (const s of f.sources) seen.set(s,(seen.get(s)||0)+1);
    }
    const films=titles.filter(f=>selected.has(f)).map(f=>[f.name,f.year,f.genre,f.image,f.lines,
        normalizeSearchTitle(f.name)===normalizeSearchTitle(f.raw)?'':f.raw]);
    return {updated:data._meta.updated,added:arrivals.map(f=>f.key),films};
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
    const path='js/home-catalog.json';
    const snapshot=JSON.parse(read('js/catalog.json'));
    const old=JSON.parse(execFileSync('git',['show',(process.argv[2]||'HEAD')+':js/catalog.json'],{maxBuffer:32*1024*1024}));
    const home=buildHome(snapshot,JSON.parse(read('js/catalog-cards.json')),old,existsSync(path)?JSON.parse(read(path)):{});
    if (!home.films.length) throw Error('首页片单为空');
    writeFileSync(path,JSON.stringify(home));
    console.log('首页候选',home.films.length,'最近收录',home.added.length);
}
