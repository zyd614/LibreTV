import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

function load(network) {
    const ctx=vm.createContext({
        window:{},navigator:{connection:network},
        localStorage:{getItem:()=>'[]'}
    });
    for (const file of ['library','search','navigation'])
        vm.runInContext(readFileSync(new URL('../js/'+file+'.js',import.meta.url),'utf8'),ctx);
    return ctx;
}

test('方向键按当前行列找可选项，不会跳回相反方向',()=>{
    const {directionCost}=load();
    const rect=(x,y)=>({left:x,top:y,right:x+40,bottom:y+40});
    const cost=(x,y,key)=>directionCost(rect(100,100),rect(x,y),key);
    for (const [key,x,y] of [['ArrowRight',1,0],['ArrowLeft',-1,0],['ArrowUp',0,-1],['ArrowDown',0,1]]) {
        const near=cost(100+x*60,100+y*60,key);
        assert.ok(near<cost(100+x*100,100+y*100,key));
        assert.ok(near<cost(100+x*60+y*100,100+y*60+x*100,key));
        assert.equal(cost(100-x*60,100-y*60,key),Infinity);
    }
});

test('同一搜索限制并发，按网络状态降载，同时保留全部站点',async()=>{
    for (const [network,limit] of [[{},12],[{effectiveType:'3g'},6],[{saveData:true},4],[{effectiveType:'slow-2g'},4]]) {
        const {searchSites}=load(network);
        let peak=0,pending=0;
        const seen=new Set();
        await searchSites(Array.from({length:41},(_,i)=>i),new AbortController().signal,async id=>{
            peak=Math.max(peak,++pending);
            seen.add(id);
            await Promise.resolve();
            pending--;
        });
        assert.equal(peak,limit);
        assert.equal(seen.size,41);
    }
});

test('切换关键词后旧查询停止派发排队中的站点',async()=>{
    const {searchSites}=load({saveData:true});
    const req=new AbortController();
    const seen=[];
    await searchSites(Array.from({length:40},(_,i)=>i),req.signal,async id=>{
        seen.push(id);
        await Promise.resolve();
        req.abort();
    });
    assert.deepEqual(seen,[0,1,2,3]);
});
