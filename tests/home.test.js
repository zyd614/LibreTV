import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {buildHome} from '../scripts/home-index.mjs';

const read=file=>readFileSync(new URL('../js/'+file,import.meta.url),'utf8');
const data=JSON.parse(read('home-catalog.json'));
const catalog=JSON.parse(read('catalog.json'));
function setup() {
    const storage=new Map([['viewingHistory','[]']]);
    const page=vm.createContext({window:{},URL,URLSearchParams,AbortSignal,matchMedia:()=>({}),
        document:{addEventListener(){}},localStorage:{getItem:key=>storage.get(key)??null,setItem:(k,v)=>storage.set(k,v)}});
    for (const file of ['config','library','search','source-quality','ui','home']) vm.runInContext(read(file+'.js'),page,{filename:file});
    return {page,home:page.window.HomeFilms,storage};
}

test('首页同步片库版本和线路，重复构建不改收录顺序，片单不含视频地址',()=>{
    assert.equal(data.updated,catalog._meta.updated);
    assert.deepEqual(buildHome(catalog,JSON.parse(read('catalog-cards.json')),catalog,data),data);
    assert.doesNotMatch(read('home-catalog.json'),/\.m3u8|\.mp4|vod_play_url|[?&]token=/i);
    assert.ok(data.films.length>=16);
    const {page}=setup();
    for (const [name,year,,image,refs] of data.films) {
        assert.ok(!image || image.startsWith('https://'));
        for (const [site,id,type,area,remarks] of refs) {
            const r=catalog[site].find(row=>row[0]===id);
            assert.ok(r && r[3]==='电影');
            assert.deepEqual([year,type,area,remarks],[r[2],r[4],r[5],r[6]]);
            const key=t=>page.searchGroupKey({vod_name:t,vod_year:year,kind:'电影',indexed:true});
            assert.equal(key(name),key(page.listingTitle(r[1],type)));
        }
    }
});

test('最近收录只追踪新增影片，重新采集、更换编号及补源不把旧片顶上去',()=>{
    const row=(id,name,year='2026',remarks='HD',type='剧情片')=>[id,name,year,'电影',type,'中国大陆',remarks];
    const old={bfzy:[row('1','海边')],_meta:{updated:'2026-12-30'}};
    const current={...old,bfzy:[row('2','海边'),row('3','旧时光','1997'),row('4','测试','2026','更新TC')],
        ruyi:[row('5','海边4K','2026','更新4K','4K电影')]};
    const first=buildHome(current,{},old);
    const {home}=setup();
    const list=home.selection(first,['bfzy','ruyi']);
    assert.deepEqual(Array.from(list.latest,x=>x.vod_name),['海边','旧时光']);
    assert.deepEqual(Array.from(list.added,x=>x.vod_name),['旧时光']);
    assert.equal(list.latest[0].alternatives.length,2);
    const second=buildHome({...current,mdzy:[row('7','新电影')]},{},current,first);
    assert.deepEqual(Array.from(home.selection(second,['mdzy','bfzy']).added,x=>x.vod_name),['新电影','旧时光']);
    assert.equal(home.selection(second,['ruyi']).added.length,0);
    assert.equal(home.selection(second,[]).picks.length,0);
});

test('每日片单同一天顺序不变，下一天换序，连续四组不重复，关闭的来源不进入候选',()=>{
    const {home}=setup();
    const keys=Object.keys(catalog);
    const titles=day=>Array.from(home.selection(data,keys,day).picks,f=>f.vod_name);
    assert.equal(new Set(titles(1).slice(0,16)).size,16);
    assert.deepEqual(titles(101),titles(101));
    assert.notDeepEqual(titles(101),titles(102));
    const site=data.films[0][4][0][0];
    const single=home.selection(data,[site]);
    assert.ok(single.picks.length && single.latest.every(f=>f.alternatives.every(a=>a.source_code===site)));
});

test('续播按实际集号处理倒序和缺集，拒绝换片、年份和类型不符的详情',()=>{
    const {page}=setup();
    const record={sourceCode:'bfzy',vod_id:'1',title:'海边',year:'2025',kind:'剧集',episodeNumber:2,
        episodeIndex:1,episodes:['old1','old2','old3']};
    const videoInfo={title:'海边',type:'国产剧',year:2025,episodeNumbers:[2,1]};
    const episodes=['new2','new1'];
    const match=change=>page.historyLine(record,{videoInfo:{...videoInfo,...change},episodes});
    assert.equal(match({}).index,0);
    for (const change of [{title:'同名续作'},{year:2026},{type:'剧情片'},{episodeNumbers:[3,1]},{episodeNumbers:[2,2]}]) {
        assert.equal(match(change),undefined);
    }
    assert.equal(page.historyLine({...record,episodeNumber:undefined},{videoInfo,episodes}),undefined);
});

test('继续观看把更新后的地址、正确集号和上次进度一起传给播放器',async()=>{
    const {page,storage}=setup();
    const url='player.html?url=https%3A%2F%2Ftest.example%2Fold.m3u8';
    const item={sourceCode:'bfzy',sourceName:'暴风资源',vod_id:'1',title:'海边',year:'2025',kind:'剧集',
        episodeNumber:2,episodeIndex:1,url,episodes:['old1','old2']};
    storage.set('viewingHistory',JSON.stringify([item]));
    page.window.location=page.location=new URL('https://local.test/');
    page.FilmInfo={save(){}};
    const episodes=['https://test.example/new2.m3u8','https://test.example/new1.m3u8'];
    page.fetch=async()=>({ok:true,json:async()=>({episodes,videoInfo:{title:item.title,year:2025,type:'国产剧',episodeNumbers:[2,1]}})});
    await page.playFromHistory(url,item.title,1,128,true);
    const q=page.location.searchParams;
    assert.equal(q.get('position'),'128');
    assert.equal(q.get('url'),episodes[0]);
    assert.equal(q.get('index'),'0');
    assert.deepEqual(JSON.parse(storage.get('currentEpisodes')),episodes);
});

test('只有启用推荐、已验证的普通首页提前加载，初始化和回退共享请求',async()=>{
    const {page,home,storage}=setup();
    const calls=[];
    page.location=new URL('https://example.org/');
    page.document.getElementById=()=>({dataset:{index:'js/home-catalog.json?v=123'}});
    page.window.isPasswordRequired=()=>false;
    page.window.isPasswordVerified=()=>false;
    page.fetch=async (path,options)=>{
        calls.push([path,options.priority]);
        return {ok:true,json:async()=>data};
    };
    storage.set('doubanEnabled','true');
    home.prepare();
    page.window.isPasswordVerified=()=>true;
    storage.set('doubanEnabled','false');
    home.prepare();
    storage.set('doubanEnabled','true');
    for (const path of ['/s=abc','/?s=abc','/#live','/#shares','/#library']) {
        page.location=new URL(path,page.location);
        home.prepare();
    }
    assert.equal(calls.length,0);
    page.location=new URL('/',page.location);
    home.prepare();home.prepare();
    assert.deepEqual(calls,[['/js/home-catalog.json?v=123','high']]);
    page.recommendationRequest=1;
    page.doubanMovieTvCurrentSwitch='movie';
    page.doubanPageSize=10;
    page.selectedAPIs=Object.keys(catalog);
    let first=true;
    await home.fallback(1,{hasAttribute:()=>{const check=first;first=false;return check;}},'热门',0);
    assert.equal(calls.length,1);
});
