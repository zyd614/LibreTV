import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function page() {
    const store=new Map([['viewingHistory','[]']]);
    const tab=vm.createContext({
        URL,URLSearchParams,window:{},console,Date,AbortController,setTimeout,clearTimeout,
        localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)}
    });
    for (const name of ['config','library','film-catalog','quality-sources','search','cinema']) {
        const source=readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8');
        vm.runInContext(source,tab,{filename:name});
    }
    return {store,tab,cinema:vm.runInContext('Cinema',tab)};
}
const hit={vod_name:'示例电影',type_name:'动作片',vod_area:'大陆',vod_year:2026,vod_id:11,source_code:'xigua'};
const fourK={width:3840,height:2160,playing:true,duration:4950};

test('片库按影片去重并对同一版本应用全部筛选条件',()=>{
    const {cinema}=page();
    const films=cinema.catalog([]);
    const all=cinema.select(films,{group:'全部',sort:'new'});
    assert.equal(all.length,104);
    assert.equal(all.flatMap(f=>[f,...f.variants]).length,112);
    assert.equal(all[0].year,'2026');
    assert.deepEqual(Array.from(all.filter(f=>!f.areas.length || !f.genres.length),f=>f.name),[]);
    assert.equal(cinema.select(films,{group:'4K',lossless:true}).length,8);
    const items=cinema.select(films,{group:'2160p',area:'中国大陆',year:'2026',genre:'武侠',query:'《断魂剑》'});
    assert.equal(items.length,1);
    assert.equal(items[0].source,'youtube');
    assert.equal(cinema.select(films,{group:'4K',query:'断魂剑'}).length,0);
});

test('只有实测可播且达到一小时的单集电影进入本机片库',()=>{
    const {cinema}=page();
    for (const type_name of ['体育','短剧','综艺','电影解说','电视剧','预告片']) {
        assert.equal(cinema.eligible({...hit,type_name}),false);
    }
    for (const change of [{duration:3599},{duration:Infinity},{playing:false},{width:1920,height:1080}]) {
        assert.equal(cinema.remember(hit,1,{...fourK,...change}),false);
    }
    assert.equal(cinema.remember(hit,2,fourK),false);
    assert.equal(cinema.remember({...hit,source_code:'youtube'},1,fourK),false);
    assert.equal(cinema.quality({...fourK,width:3838}),'2160p');
    assert.equal(cinema.quality({...fourK,height:1600}),'4K');
    assert.equal(cinema.capture({...fourK,hit,data:{episodes:['a'],videoInfo:{type:'综艺'}}}),false);
});

test('实测结果只保留已启用来源，重测覆盖，七天过期，不保存播放地址',()=>{
    const {cinema,store}=page();
    const read=()=>cinema.select(cinema.catalog(['xigua']),{group:'全部',query:hit.vod_name});
    for (const width of [3838,3840]) assert.ok(cinema.remember(hit,1,{...fourK,width,url:'https://media.test/secret'}));
    assert.equal(read().length,1);
    assert.equal(read()[0].width,3840);
    assert.equal(read()[0].variants.length,0);
    assert.equal(read()[0].areas[0],'中国大陆');
    assert.ok(!store.get('cinemaVerified').includes('secret'));
    assert.equal(cinema.catalog([]).some(f=>f.local),false);
    const records=JSON.parse(store.get('cinemaVerified'));
    records[0].at-=7*86400000;
    store.set('cinemaVerified',JSON.stringify(records));
    assert.equal(read().length,0);
});

test('新增同名同年电影作为可独立筛选的版本，翻拍片单独列出',()=>{
    const {cinema}=page();
    for (const year of ['2024','2026']) {
        cinema.remember({...hit,vod_name:'绝命狙击',vod_id:year,vod_year:year},1,fourK);
    }
    const films=cinema.catalog(['xigua']);
    const options={group:'4K',query:'绝命狙击',sort:'old'};
    const list=cinema.select(films,options);
    assert.equal(list.length,2);
    assert.equal(list[0].variants.length,1);
    assert.equal(list[0].variants[0].source,'xigua');
    assert.equal(cinema.select(films,{...options,query:'实测'}).length,2);
    cinema.clear();
    assert.equal(cinema.select(cinema.catalog(['xigua']),options).length,1);
});

test('按完整片名扫描已选源，只试播匹配电影，支持中止',async()=>{
    const {tab,cinema}=page();
    const requests=[],tests=[],messages=[];
    tab.searchByAPIAndKeyWord=async (key,title)=>{
        requests.push([key,title]);
        return [{...hit,vod_name:hit.vod_name+'2'},{...hit,type_name:'综艺'},hit];
    };
    tab.SourceTrial={testFilm:async (item,signal,candidate,findUhd)=>{
        tests.push([item.vod_name,findUhd]);
        return {saved:true};
    }};
    const controller=new AbortController();
    const run=()=>cinema.scan(['youtube','xigua','archive'],hit.vod_name,controller.signal,t=>messages.push(t));
    await run();
    controller.abort();
    await run();
    assert.deepEqual(requests,[['xigua',hit.vod_name]]);
    assert.deepEqual(tests,[[hit.vod_name,true]]);
    assert.ok(messages.some(t=>t.includes('确认 1 条')));
});

test('空查询按画质备注和最近更新发现长片，过滤无关结果并限制每个源的试播数量',async()=>{
    const {tab,cinema}=page();
    const ids=[];
    tab.requestCms=async (api,path)=>({list:path.includes('wd=') ? [
        {...hit,vod_id:1,vod_name:'我的24K氪金神眼'},
        {...hit,vod_id:2,type_name:'综艺',vod_remarks:'4K'}
    ] : [
        {...hit,vod_id:3,vod_year:2023},
        {...hit,vod_id:4,vod_year:2026},
        {...hit,vod_id:5,vod_year:2024,vod_remarks:'UHD'}
    ]});
    tab.SourceTrial={testFilm:async item=>{ids.push(item.vod_id);}};
    await cinema.scan(['xigua'],'',new AbortController().signal,()=>{});
    assert.deepEqual(ids,[5,4]);
});

test('最新页全是电视剧时按站点自己的电影分类查找，接口失败单独提示',async()=>{
    const {tab,cinema}=page();
    const tests=[],messages=[];
    tab.requestCms=async (api,path)=>{
        if (api.includes('bfzyapi')) throw Error('timeout');
        if (path==='?ac=list&pg=1') return {list:[{...hit,type_name:'国产剧'}],class:[
            {type_id:12,type_name:'电影'},{type_id:58,type_name:'动作片'},{type_id:82,type_name:'科幻片'}
        ]};
        return {list:path==='?ac=videolist&t=82&pg=1'?[{...hit,type_name:'科幻片'}]:[]};
    };
    tab.SourceTrial={testFilm:async item=>{tests.push(item.type_name);}};
    await cinema.scan(['xigua','bfzy'],'',new AbortController().signal,t=>messages.push(t),'科幻');
    assert.deepEqual(tests,['科幻片']);
    assert.match(messages.at(-1),/1 个未响应/);
});

test('按片名搜索得到空列表时不误报接口故障',async()=>{
    const {tab,cinema}=page();
    tab.requestCms=async()=>({list:[]});
    const messages=[];
    await cinema.scan(['xigua'],'不存在的电影',new AbortController().signal,t=>messages.push(t));
    assert.doesNotMatch(messages.at(-1),/未响应/);
    assert.match(messages.at(-1),/试播 0 条/);
});
