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

test('轻点遮罩只返回最上层，内容、拖动、取消和右键不触发返回',()=>{
    const events={},closed=[],dialogs=[];
    const document={
        documentElement:{dataset:{}},getElementById:()=>null,querySelectorAll:()=>dialogs,
        addEventListener(type,handler){(events[type]??=[]).push(handler);}
    };
    const ctx=vm.createContext({document,window:{addEventListener(){}},localStorage:{getItem:()=>null},
        closeModal(){closed.push(dialogs.pop().id);}});
    vm.runInContext(readFileSync(new URL('../js/navigation.js',import.meta.url),'utf8'),ctx);
    function dialog(id) {
        const el={id,tagName:'DIALOG',open:true,close(){this.open=false;closed.push(dialogs.pop().id);},
            getBoundingClientRect:()=>({left:20,top:30,right:600,bottom:400})};
        dialogs.push(el);
        return el;
    }
    const catalog=dialog('catalog'),sources=dialog('sources');
    function send(type,target,x=10,button=0) {
        const event={target,clientX:x,clientY:120,pointerId:1,isPrimary:true,button,
            preventDefault(){},stopPropagation(){}};
        for (const handler of events[type]) handler(event);
    }
    const tap=(target,x,button)=>['pointerdown','pointerup','click'].forEach(type=>send(type,target,x,button));
    tap(catalog);
    tap(sources,110);
    tap(sources,10,2);
    for (const type of ['pointercancel','pointermove']) {
        send('pointerdown',sources);
        send(type,sources,50);
        send('pointerup',sources);
        send('click',sources);
    }
    send('pointerdown',{tagName:'SPAN'});
    send('pointerup',sources);
    send('click',sources);
    assert.deepEqual(closed,[]);
    tap(sources);
    assert.deepEqual(closed,['sources']);
    assert.equal(catalog.open,true);
    const detail=dialog('modal');
    tap(detail);
    assert.deepEqual(closed,['sources','modal']);
    tap(catalog);
    assert.deepEqual(closed,['sources','modal','catalog']);
});

test('方向键按网格当前列数移动，末行不足时保留最接近的列',()=>{
    const {gridStep}=load();
    for (const columns of [2,3,4,5,6,7]) {
        assert.equal(gridStep(1,200,columns,'ArrowDown'),1+columns);
        assert.equal(gridStep(1+columns,200,columns,'ArrowUp'),1);
        assert.equal(gridStep(columns,200,columns,'ArrowLeft'),-1);
        assert.equal(gridStep(columns-1,200,columns,'ArrowRight'),-1);
        assert.equal(gridStep(columns-1,columns+1,columns,'ArrowDown'),columns);
        assert.equal(gridStep(columns,columns+1,columns,'ArrowDown'),-1);
        assert.equal(gridStep(0,1,columns,'ArrowRight'),-1);
    }
});
