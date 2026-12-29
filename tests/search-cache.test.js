import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {publicQuery,searchResponse} from '../js/edge-search.js';
import {onRequest} from '../functions/proxy/[[path]].js';

const base='https://bfzyapi.com/api.php/provide/vod';
const url=base+'?ac=videolist&wd=%E6%B5%B7%E8%BE%B9';
const listing={list:[
    {vod_id:1,vod_name:'海边',vod_year:'2024',vod_play_url:'private-url'},
    {vod_id:2,vod_name:'海边',vod_year:'2025',vod_alias:'其他名字'}
]};

function setup(requestCms) {
    let now=0;
    const ctx=vm.createContext({
        window:{},AbortController,setTimeout,clearTimeout,Date:class extends Date {static now(){return now;}},
        customAPIs:[{name:'测试',url:base+'?key=test'}],console:{warn(){}}
    });
    for (const file of ['config','search'])
        vm.runInContext(readFileSync(new URL('../js/'+file+'.js',import.meta.url),'utf8'),ctx);
    ctx.requestCms=requestCms;
    return {sites:ctx.window.API_SITES,advance:time=>now+=time,
        run:(query='海边',opts={},site='bfzy')=>ctx.searchByAPIAndKeyWord(site,query,{onPage(){},...opts})};
}

test('同片不同年份共用候选列表，重新按年份筛选，刷新和过期后重新请求',async()=>{
    const modes=[];
    const {run,advance}=setup(async (_,path,h)=>{
        modes.push(h['X-LibreTV-Search']);
        return listing;
    });
    const first=await run('海边 2024');
    assert.equal(first[0].vod_id,1);
    first[0].vod_name='已修改';
    const second=await run('《海边》 2025');
    assert.equal(second.length,1);
    assert.equal(second[0].vod_id,2);
    const hit=await run();
    assert.equal(hit[0].vod_name,'海边');
    assert.equal(hit[0].vod_play_url,undefined);
    await run('海边',{refresh:true});
    advance(31000);
    await run();
    assert.deepEqual(modes,['list','refresh','list']);
});

test('两级缓存保留短剧和单片动画的判别信息，不能据栏目名推断整站',async()=>{
    for (const [site,kind,other,raw] of [
        ['yinghua','短剧','剧集',{type_name:'国产剧',vod_remarks:'全集',vod_class:'短剧,女频恋爱'}],
        ['lzi','电影','动漫',{type_name:'欧美动漫',vod_remarks:'HD',vod_total:1,vod_class:'动画,喜剧'}]
    ]) {
        const row={...raw,vod_name:'海边',vod_id:'1'};
        const {read}=edge();
        const listed=await (await read(async()=>({
            responseHeaders:new Headers({'content-type':'application/json'}),
            content:JSON.stringify({list:[{...row,vod_play_url:'private-url'}]})
        }))).json();
        assert.deepEqual(listed.list,[row]);
        let calls=0;
        const {run}=setup(async()=>{calls++;return listed;});
        assert.equal((await run('海边',{},site)).length,1);
        assert.equal((await run('海边 '+kind,{},site)).length,1);
        assert.equal((await run('海边 '+other,{},site)).length,0);
        assert.equal(calls,1);
        const plain=setup(async()=>({list:[{...row,vod_class:''}]}));
        assert.equal((await plain.run('海边 '+other,{},site)).length,1);
    }
});

test('共享请求中取消一个调用不会打断另一个，最后一个调用离开后释放请求',async()=>{
    const requests=[];
    const {run}=setup((_,path,h,signal)=>new Promise(resolve=>requests.push({signal,resolve})));
    const ctrl=new AbortController();
    const one=run('海边',{signal:ctrl.signal});
    const two=run('海边');
    assert.equal(requests.length,1);
    ctrl.abort();
    await one;
    assert.equal(requests[0].signal.aborted,false);
    requests[0].resolve(listing);
    assert.equal((await two).length,2);
    const cancel=new AbortController();
    const last=run('三体',{signal:cancel.signal});
    cancel.abort();
    await last;
    assert.equal(requests[1].signal.aborted,true);
    requests[1].resolve(listing);
});

test('空列表和失败可立即重试，手动源及订阅源独立请求',async()=>{
    const calls=[];
    const {sites,run}=setup(async (endpoint,path,headers)=>{
        calls.push(headers['X-LibreTV-Search']);
        if (calls.length===1) throw Error('暂时失败');
        if (calls.length===2) return {list:[]};
        return listing;
    });
    for (const count of [0,0,2,2]) assert.equal((await run()).length,count);
    sites.feed_a={api:base,name:'测试订阅'};
    for (const site of ['custom_0','feed_a']) {
        await run('海边',{},site);
        await run('海边',{},site);
    }
    assert.deepEqual(calls,['list','list','list',undefined,undefined,undefined,undefined]);
});

test('刷新先完成时，早发的普通查询不能覆盖新列表',async()=>{
    const tasks=[];
    const {run}=setup(()=>new Promise(resolve=>tasks.push(resolve)));
    const old=run();
    const fresh=run('海边',{refresh:true});
    tasks[1]({list:listing.list.slice(1)});
    await fresh;
    tasks[0](listing);
    await old;
    assert.equal((await run()).length,1);
});

test('边缘复用只允许已配置的公开 HTTPS 搜索接口和预期参数',()=>{
    const {sites}=setup();
    for (const s of Object.values(sites)) {
        if (s.qualitySource || s.indexOnly || s.adult) continue;
        for (const endpoint of [s.api,s.mirror].filter(Boolean)) {
            assert.equal(publicQuery(endpoint+'?ac=videolist&wd=abc&pg=2'),endpoint.startsWith('https:'),endpoint);
        }
    }
    for (const target of [url+'&token=a',url+'&pg=1&pg=2',url+'&wd=abc',url+'#a',base+'?ac=videolist&ids=3',
        url.replace('bfzyapi.com','example.org'),url.replace('https://','https://name@'),url.replace('https:','http:')])
        assert.equal(publicQuery(target),false);
});

function edge() {
    const db=new Map(),writes=[];
    const cache={match:async key=>db.get(key)?.clone(),put:async (key,entry)=>db.set(key,entry),delete:key=>db.delete(key)};
    const read=async(get,mode='list',target=url)=>{
        const request=new Request('https://tv.example/proxy/unused?auth=not-cached&t=1',
            {headers:{'X-LibreTV-Search':mode}});
        const result=await searchResponse({request,waitUntil:task=>writes.push(task)},target,get,cache);
        await Promise.all(writes);
        return result;
    };
    return {db,read,cache};
}

test('边缘缓存只保存列表字段并保留长编号，不共享鉴权或播放地址，手动更新绕过旧值',async()=>{
    const {read,db}=edge();
    let calls=0;
    const load=async()=>({
        responseHeaders:new Headers({'content-type':'application/json'}),
        content:'{"pagecount":2,"list":[{"vod_id":9223372036854775837,"vod_name":"电影'+(++calls)+'","vod_play_url":"private-url"}]}'
    });
    const first=await read(load);
    assert.equal(first.headers.get('cache-control'),'private, no-store');
    const hit=await read(load);
    assert.deepEqual(await hit.json(),{pagecount:2,list:[{vod_id:'9223372036854775837',vod_name:'电影1'}]});
    assert.equal(calls,1);
    assert.equal(db.size,1);
    const [[key,item]]=db;
    assert.doesNotMatch(key,/auth|wd=|not-cached/);
    assert.match(item.headers.get('cache-control'),/max-age=30/);
    const updated=await read(load,'refresh');
    assert.equal((await updated.json()).list[0].vod_name,'电影2');
    await read(load,'list',url+'&pg=2');
    assert.equal(calls,3);
});

test('边缘层不缓存空结果、错误和私有响应，缓存读写异常时仍可查询',async()=>{
    const {read,db,cache}=edge();
    for (const entry of [{'Set-Cookie':'a=1'},{Vary:'Authorization'},{'Cache-Control':'private'},{'Cache-Control':'no-store'}]) {
        const response=await read(async()=>({content:JSON.stringify(listing),responseHeaders:new Headers(entry)}));
        assert.ok(response.ok);
    }
    for (const content of ['{"list":[]}', '<html>error</html>', '{"list":[{}]}'])
        await read(async()=>({content,responseHeaders:new Headers()}));
    assert.equal(db.size,0);
    cache.match=cache.put=()=>{throw Error('cache not available');};
    const result=await read(async()=>({content:JSON.stringify(listing),responseHeaders:new Headers()}));
    assert.equal((await result.json()).list.length,2);
});

test('代理拒绝未鉴权的搜索请求',async()=>{
    const request=new Request('https://tv.example/proxy/'+encodeURIComponent(url),{headers:{'X-LibreTV-Search':'list'}});
    assert.equal((await onRequest({request,env:{PASSWORD:'local-test'}})).status,401);
});

test('完整代理只在验证后复用公开片目，切换请求时间戳仍命中，手动刷新重新取片单',async t=>{
    const {sha256}=await import('../js/sha256.js');
    const {cache,db}=edge();
    const previous=globalThis.caches;
    globalThis.caches={default:cache};
    t.after(()=>{ if (previous===undefined) delete globalThis.caches; else globalThis.caches=previous; });
    let called=0;
    t.mock.method(globalThis,'fetch',async (target,options)=>{
        assert.equal(target,url);
        assert.equal(options.headers.get('Referer'),'https://bfzyapi.com');
        called++;
        return Response.json(listing);
    });
    const env={PASSWORD:'local-test'};
    const auth=await sha256(env.PASSWORD);
    async function query(mode,when,valid=true) {
        const path='https://tv.example/proxy/'+encodeURIComponent(url)+'?t='+when+'&auth='+(valid?auth:'missing');
        const request=new Request(path,{headers:{'X-LibreTV-Search':mode,Referer:'https://tv.example/s=test'}});
        const writes=[];
        const response=await onRequest({request,env,waitUntil:p=>writes.push(p)});
        await Promise.all(writes);
        return response;
    }
    const now=Date.now()-100;
    assert.equal((await query('list',now)).status,200);
    assert.equal(db.size,1);
    assert.equal((await query('list',now+1,false)).status,401);
    const reused=await query('list',now+2);
    assert.doesNotMatch(await reused.text(),/private-url|vod_play_url/);
    assert.equal(called,1);
    assert.equal((await query('refresh',now+3)).status,200);
    assert.equal(called,2);
});

test('自动补源只取首个列表，随后完整搜索可复用该页并继续分页',async()=>{
    const calls=[];
    const {run}=setup(async (_,path)=>{
        calls.push(path);
        return {...listing,pagecount:2};
    });
    await run('海边',{firstPage:true});
    assert.equal(calls.length,1);
    await run();
    assert.equal(calls.length,2);
    assert.match(calls[1],/pg=2$/);
});
