import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function page(start = '/') {
    const location = new URL(start, 'https://local.test');
    const entries = [{state:null, url:location.href}];
    let index = 0;
    const events = {};
    const history = {
        get state() { return entries[index].state; },
        pushState(state, _, path) {
            location.href = new URL(path,location).href;
            entries.splice(++index, Infinity, {state, url:location.href});
        },
        replaceState(state, _, path) {
            location.href = new URL(path,location).href;
            entries[index] = {state, url:location.href};
        },
        back() { return go(-1); }
    };
    function go(offset) {
        index += offset;
        location.href = entries[index].url;
        return events.popstate();
    }
    const elements = {};
    function el(id) {
        return elements[id] ??= {
            classList:new Set(), addEventListener(){}, querySelector(){return el(id+'-label');},
            children:[], replaceChildren(){this.children=[];}, insertBefore(card){this.children.push(card);}
        };
    }
    el('resultsArea').classList.remove = el('doubanArea').classList.remove = Set.prototype.delete;
    const saved = [], calls = [];
    const ctx = vm.createContext({
        URL, URLSearchParams, location, history, AbortController, setTimeout, clearTimeout,
        window:{addEventListener(name,fn){events[name]=fn;}, scrollTo(){},
            isPasswordVerified:()=>true, isPasswordRequired:()=>false},
        document:{addEventListener(){}, getElementById:el, querySelector:()=>null, querySelectorAll:()=>[]},
        localStorage:{getItem:key=>({hasSeenDisclaimer:'true',selectedAPIs:'["bfzy"]'})[key]},
        closeModal(){}, hideLoading(){}, saveSearchHistory:q=>saved.push(q)
    });
    for (const file of ['config','library','search','app']) {
        vm.runInContext(readFileSync(new URL('../js/'+file+'.js',import.meta.url),'utf8'),ctx);
    }
    ctx.createSearchCard = hit=>({name:hit.vod_name, querySelector:()=>({})});
    ctx.searchByAPIAndKeyWord = async (id,q,opts)=>{
        calls.push(q);
        opts.onPage([{vod_name:q,source_code:id}]);
    };
    ctx.setupEventListeners();
    const submit = q=>{ el('searchInput').value=q; return ctx.search(); };
    return {ctx,el,entries,location,submit,saved,calls,go,back:()=>el('searchBack').onclick()};
}

test('连续搜索可逐步回到首页，前进复用结果，不重复入栈或改写最近搜索',async()=>{
    const {el,entries,submit,saved,calls,back,go,location}=page();
    await submit('抓娃娃');
    await submit('好东西');
    assert.equal(el('searchBack-label').textContent,'返回上一步');
    await back();
    assert.equal(el('searchInput').value,'抓娃娃');
    assert.equal(el('results').children[0].name,'抓娃娃');
    assert.equal(el('searchBack-label').textContent,'返回首页');
    await back();
    assert.equal(location.pathname,'/');
    assert.ok(el('resultsArea').classList.has('hidden'));
    assert.equal(el('searchInput').value,'');
    await go(1);
    await go(1);
    assert.equal(el('results').children[0].name,'好东西');
    assert.deepEqual(calls,['抓娃娃','好东西']);
    assert.deepEqual(saved,calls);
    await submit('好东西');
    assert.equal(entries.length,3);
    assert.equal(calls.length,3);
});

test('同站编号被复用时采用最新信息，避免把剧集塞进电影的线路组',async()=>{
    for (const first of [true,false]) {
        const {ctx,el,submit}=page();
        ctx.createSearchCard=hit=>hit;
        const indexed={vod_name:'同名',vod_year:'2025',type_name:'剧情片',vod_id:'1',source_code:'bfzy',
            source_name:'甲',searchRank:0,kind:'电影',indexed:true};
        const online={vod_id:1,source_code:'bfzy',source_name:'甲',vod_name:'同名',vod_year:'2025',
            type_name:'国产剧',searchRank:0};
        const other={...indexed,source_code:'wujin',source_name:'乙'};
        ctx.searchByAPIAndKeyWord=async (id,q,{onPage})=>{
            if (first) onPage([indexed,other]);
            onPage([online]);
            if (!first) onPage([indexed,other]);
        };
        await submit('同名');
        const rows=el('results').children;
        assert.equal(rows.length,2);
        assert.ok(rows.every(row=>row.alternatives.length===1));
        assert.equal(rows.find(row=>row.source_code==='bfzy').type_name,'国产剧');
    }
});

test('直接打开两种分享地址时返回本站首页，不会退到外部网页',async()=>{
    for (const prefix of ['/s=','/?s=']) {
        const {ctx,submit,back,location,entries}=page(prefix+encodeURIComponent('三体 & 2'));
        assert.equal(ctx.searchQueryFromUrl(),'三体 & 2');
        await submit(ctx.searchQueryFromUrl());
        assert.equal(entries.length,1);
        await back();
        assert.equal(location.href,'https://local.test/');
    }
});

test('返回时取消还在等待的查询，迟到的结果不会覆盖已恢复的列表',async()=>{
    const {ctx,el,submit,back}=page();
    await submit('抓娃娃');
    let finish;
    ctx.searchByAPIAndKeyWord=(_,q,{signal,onPage})=>new Promise(resolve=>{
        finish=()=>{
            assert.equal(signal.aborted,true);
            onPage([{vod_name:q}]);
            resolve();
        };
    });
    const pending=submit('慢查询');
    await back();
    finish();
    await pending;
    assert.equal(el('searchProgress').textContent,'“抓娃娃”');
    assert.equal(el('results').children[0].name,'抓娃娃');
});

test('重复提交同一片名只启动一次查询，重新搜索按钮允许强制刷新',async()=>{
    const {ctx,submit,el,saved}=page();
    let release;
    const calls=[];
    ctx.searchByAPIAndKeyWord=(_,q,opts)=>{
        calls.push({q,refresh:opts.refresh});
        return new Promise(resolve=>{ release=resolve; });
    };
    const first=submit('海边');
    await submit('海边');
    assert.equal(el('refreshSearch').disabled,true);
    assert.equal(calls.length,1);
    release();
    await first;
    assert.equal(el('refreshSearch').disabled,false);
    ctx.toggleClearButton=()=>{};
    el('refreshSearch').onclick();
    assert.deepEqual(calls,[{q:'海边',refresh:false},{q:'海边',refresh:true}]);
    assert.deepEqual(saved,['海边']);
    release();
});
