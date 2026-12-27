// 离线压测，虚拟访客使用独立的脚本环境。禁止向实际片源发压测请求。
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';

const sources=['config','library','search','app'].map(name=>
    readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8'));
const titles=['奥特曼','三体','飞驰人生2','沙丘2 2024','《抓娃娃》 2024'];
const stats={requests:0,failed:0,pending:0,peak:0};
const clients=8, sites=18;
const samples=[];

function createVisitor() {
    let first,started;
    const elements={};
    const location=new URL('https://example.test/');
    const history={
        state:null,
        pushState(state,_,path){this.state=state; location.href=new URL(path,location).href;},
        replaceState(state,_,path){this.pushState(state,_,path);}
    };
    function el(id) {
        return elements[id]??={
            children:[],classList:{add(){},remove(){}},addEventListener(){},
            querySelector(){return el(id+'-child');},
            replaceChildren(){this.children=[];},
            get childElementCount(){return this.children.length;},
            insertBefore(card,ref){
                if (id==='results') first??=performance.now()-started;
                const i=this.children.indexOf(card);
                if (i>=0) this.children.splice(i,1);
                this.children.splice(ref?this.children.indexOf(ref):this.children.length,0,card);
            }
        };
    }
    const ctx=vm.createContext({
        location,history,URL,URLSearchParams,AbortController,AbortSignal,setTimeout,clearTimeout,
        window:{scrollTo(){}},console:{warn(){}},
        document:{addEventListener(){},getElementById:el},
        localStorage:{getItem:k=>k==='viewingHistory'?'[]':null,setItem(){}},
        saveSearchHistory(){}, toggleClearButton(){},
    });
    for (const script of sources) vm.runInContext(script,ctx);
    const ids=vm.runInContext('Object.keys(API_SITES).filter(k=>!API_SITES[k].qualitySource && !API_SITES[k].indexOnly && !API_SITES[k].adult).slice(0,18)',ctx);
    assert.equal(ids.length,sites);
    vm.runInContext('selectedAPIs='+JSON.stringify(ids),ctx);
    const hosts=ids.map(id=>ctx.window.API_SITES[id].api);
    assert.equal(vm.runInContext('TVSettings.active(selectedAPIs).length',ctx),sites);
    ctx.createSearchCard=hit=>({hit});
    ctx.requestCms=async(base,path)=>{
        assert.ok(hosts.includes(base));
        const index=hosts.indexOf(base);
        stats.requests++;
        stats.peak=Math.max(stats.peak,++stats.pending);
        await sleep(20+(index%5)*12+Math.floor(stats.pending/24)*5);
        stats.pending--;
        if (index===sites-1) {
            stats.failed++;
            throw Error('模拟临时故障');
        }
        const name=new URLSearchParams(path).get('wd');
        const list=[{vod_id:'9',vod_name:'与查询无关',vod_year:'2024',type_name:'电影'}];
        if (index<sites-2) list.push({vod_id:'1',vod_name:name,vod_year:'2024',type_name:'电影'});
        return {list};
    };
    return async (name,phase)=>{
        el('searchInput').value=name;
        const before=performance.now();
        first=undefined;
        started=before;
        await ctx.search();
        const total=performance.now()-before;
        const hits=el('results').children;
        assert.equal(hits.length,1);
        assert.equal(hits[0].hit.vod_name,ctx.titleQuery(name).title);
        assert.deepEqual(Array.from(hits[0].hit.alternatives,v=>v.source_code).sort(),Array.from(ids).slice(0,-2).sort());
        assert.ok(Number.isFinite(first));
        samples.push({phase,first,total});
    };
}
const visitors=Array.from({length:clients},createVisitor);
for (const title of titles) {
    for (const phase of ['initial','repeat']) await Promise.all(visitors.map(v=>v(title,phase)));
}
function percent(rows,key,p) {
    return +rows.map(r=>r[key]).sort((a,b)=>a-b)[Math.ceil(rows.length*p)-1].toFixed(1);
}
const summary={};
for (const phase of ['initial','repeat','all']) {
    const rows=samples.filter(r=>phase==='all'||r.phase===phase);
    summary[phase]={n:rows.length,firstP50:percent(rows,'first',.5),firstP95:percent(rows,'first',.95),
        completeP95:percent(rows,'total',.95)};
}
console.log(JSON.stringify({clients,sites,...stats,...summary,matched:samples.length}));
