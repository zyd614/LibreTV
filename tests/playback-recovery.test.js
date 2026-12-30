import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const scripts=['library','search','quality','source-quality','playback-recovery'].map(name=>
    readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8')).join('\n');

function setup(overrides={}) {
    const document=Object.assign(new EventTarget(),{hidden:false});
    const video=Object.assign(new EventTarget(),{readyState:0,paused:true,currentTime:0,duration:120});
    const timers=new Map(),calls=[];
    let next=0,now=0,onError;
    const hls={
        levels:[],autoLevelEnabled:true,
        on(_,fn){ onError=fn; },off(){ onError=null; },
        startLoad(t){ calls.push(['start',t]); },loadSource(url){ calls.push(['reload',url]); },
        recoverMediaError(){ calls.push(['recover']); }
    };
    const ctx=vm.createContext({
        document,window:new EventTarget(),navigator:{onLine:true},AbortController,AbortSignal,
        localStorage:{getItem(){return null;}},performance:{now:()=>now},
        Hls:{Events:{ERROR:'error'},ErrorTypes:{NETWORK_ERROR:'network',MEDIA_ERROR:'media'},
            ErrorDetails:{MANIFEST_INCOMPATIBLE_CODECS_ERROR:'codec'}},
        setTimeout(fn,ms){ timers.set(++next,{fn,at:now+ms}); return next; },
        clearTimeout(id){ timers.delete(id); },
        API_SITES:{a:{},b:{},c:{},d:{adult:true},archive:{qualitySource:true},index:{indexOnly:true}},
        SourceTrial:{order:()=>0}
    });
    const api=vm.runInContext(scripts+'\nPlaybackRecovery',ctx);
    const watch=api.watch({
        video,hls,url:'film.m3u8',enabled:()=>true,busy:()=>false,status:()=>{},
        failure:message=>{ if (message) calls.push(['fail']); },
        find:async (signal,info)=>{ calls.push(['find',info.duration]); return {key:'b'}; },
        switchTo:(entry,t)=>calls.push(['switch',entry.key,t]),...overrides
    });
    const emit=type=>video.dispatchEvent(new Event(type));
    function play() {
        hls.levels=[{},{}];
        Object.assign(video,{readyState:4,currentTime:27,paused:false});
        for (const type of ['durationchange','playing','timeupdate']) emit(type);
    }
    function wait() { video.readyState=2; emit('waiting'); }
    async function tick(ms) {
        const end=now+ms;
        while (timers.size) {
            const [id,{fn,at}]=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];
            if (at>end) break;
            now=at; timers.delete(id); fn();
        }
        now=end;
        await new Promise(resolve=>setImmediate(resolve));
    }
    const error=(type='network',details='fragment',fatal=true)=>onError?.(null,{type,details,fatal});
    function online(value) {
        ctx.navigator.onLine=value;
        ctx.window.dispatchEvent(new Event(value?'online':'offline'));
    }
    return {ctx,api,watch,video,hls,calls,emit,play,wait,tick,error,document,online};
}

test('清单 404 先重试本源，恢复后没有额外搜索或换源',async()=>{
    const t=setup();
    t.error('network','manifestLoadError');
    t.play();
    await t.tick(20000);
    assert.deepEqual(t.calls,[['reload','film.m3u8']]);
});

test('卡顿不重复计时，自动模式先降档，再保留进度换源',async()=>{
    const t=setup();
    t.play();t.wait();
    await t.tick(4000);t.wait();
    await t.tick(1000);
    assert.deepEqual(t.calls,[['start',27]]);
    assert.equal(t.hls.nextAutoLevel,0);
    await t.tick(7000);
    assert.deepEqual(t.calls.slice(1),[['find',120],['switch','b',27]]);
    t.error();
    await t.tick(20000);
    assert.equal(t.calls.length,3);
});

test('进度恢复会撤销候选请求，慢响应不能打断原来的画面',async()=>{
    let finish,job;
    const t=setup({find:signal=>{job=signal;return new Promise(resolve=>{finish=resolve;});}});
    t.play();t.wait();await t.tick(12000);
    assert.equal(job.aborted,false);
    t.video.currentTime=27.3;
    t.emit('timeupdate');
    assert.equal(job.aborted,true);
    finish({key:'b'});
    await t.tick(10000);
    assert.deepEqual(t.calls,[['start',27]]);
});

test('暂停、拖动、后台、浏览器限制自动播放、换集和正常结束都取消检测',async()=>{
    for (const reason of ['pause','seeking','hidden','blocked','destroy','ended']) {
        const t=setup();
        if (reason==='blocked') t.watch.blocked();
        else {
            t.play();t.wait();
            if (reason==='hidden') {
                t.document.hidden=true;
                t.document.dispatchEvent(new Event('visibilitychange'));
            } else if (reason==='destroy') t.watch.destroy();
            else t.emit(reason);
        }
        await t.tick(30000);
        assert.deepEqual(t.calls,[],reason);
    }
});

test('关闭自动换源仍允许一次恢复，不改手动档位，失败给出可操作提示',async()=>{
    const t=setup({enabled:()=>false});
    t.play();t.hls.autoLevelEnabled=false;t.wait();
    await t.tick(12000);
    assert.equal(t.hls.nextAutoLevel,undefined);
    assert.deepEqual(t.calls,[['start',27],['fail']]);
});

test('播放中的解码错误只恢复一次，普通告警不触发换源',async()=>{
    const t=setup();
    t.play();t.error('media','append',false);t.error('media');t.error('media');
    await t.tick(1);
    assert.deepEqual(t.calls,[['recover'],['find',120],['switch','b',27]]);
});

test('起播无响应时先重载，达到等待上限才尝试其他线路',async()=>{
    const t=setup({find:async()=>undefined});
    await t.tick(7999);
    assert.deepEqual(t.calls,[]);
    await t.tick(1);
    assert.deepEqual(t.calls,[['reload','film.m3u8']]);
    await t.tick(7000);
    assert.deepEqual(t.calls,[['reload','film.m3u8'],['fail']]);
});

test('手动选择片源期间不自动切换，关闭面板后仍能恢复',async()=>{
    let busy=false;
    const t=setup({busy:()=>busy});
    t.play();t.wait();busy=true;t.watch.recheck();
    await t.tick(30000);
    assert.deepEqual(t.calls,[]);
    busy=false;t.watch.recheck();
    await t.tick(12000);
    assert.deepEqual(t.calls.at(-1),['switch','b',27]);
});

test('勾选源、年份、已访问线路和两次上限约束自动候选',()=>{
    const {api}=setup();
    const film={source:'a',title:'电影',year:'2020',matches:[{source_code:'b'}]};
    const keys=['c','d','a','archive','index','b'];
    assert.deepEqual([...api.candidates(film,keys,[])],['b','c']);
    assert.deepEqual([...api.candidates({...film,multipleLines:true},keys,['b'])],['a','c']);
    assert.equal(api.candidates(film,keys,['c','b']).length,0);
    assert.equal(api.candidates({...film,year:''},keys,[]).length,0);
    assert.deepEqual([...api.candidates(film,['c'],[])],['c']);
});

const film={title:'海边',year:'2024',kind:'剧集',number:2,count:2,index:1,url:'current'};
function candidate(key,changes={}) {
    return {url:key,key,hit:{vod_id:2,vod_name:'海边',vod_year:'2024'},
        index:0,data:{episodes:[key,key+'1'],videoInfo:{title:'海边',year:'2024',
            type:'国产剧',episodeNumbers:[2,1],...changes}}};
}
test('备用源必须是同片、同年、同类、同集，排除缺集、错片和预告',()=>{
    const {api}=setup();
    assert.ok(api.compatible(film,candidate('b')));
    for (const values of [{title:'海边2'},{year:'2001'},{title:''},{type:'剧情片'},
        {remarks:'预告'},{episodeNumbers:[2,2]},{episodeNumbers:[1,2]},{episodeNumbers:[]}]) {
        assert.equal(api.compatible(film,candidate('b',values)),false);
    }
    assert.equal(api.compatible({...film,number:null},candidate('b')),false);
});

test('并发试播排除重复地址，第一条合格即取消另一条，取消后不再换源',async()=>{
    const {api,ctx}=setup();
    vm.runInContext("SourceQuality.discover=async key=>mock(key)",ctx);
    ctx.mock=key=>[candidate('current'),candidate('wrong',{year:'2000'}),candidate(key)];
    const calls=[];
    const job=new AbortController();
    const result=await api.find(['a','b','c'],film,job.signal,(entry,signal)=>{
        calls.push(entry.url);
        if (entry.key==='b') return true;
        return new Promise(resolve=>signal.addEventListener('abort',()=>resolve(false)));
    });
    assert.equal(result.key,'b');
    assert.deepEqual(calls,['a','b']);
    job.abort();
    assert.equal(await api.find(['a'],film,job.signal,()=>true),undefined);
});

test('仅首次致命媒体错误尝试兼容档，普通网络重试不改编码',async()=>{
    const logs=[];
    let attempts=0;
    const t=setup({compatible:()=>{attempts++;return true;},status:text=>logs.push(text)});
    t.play();
    t.error('network');
    t.error('media','buffer',false);
    assert.equal(attempts,0);
    t.error('media');
    assert.equal(attempts,1);
    assert.ok(logs.some(text=>text.includes('H.264')));
    assert.ok(t.calls.some(call=>call[0]==='recover'));
    t.error('media');
    await t.tick(1);
    assert.equal(attempts,1);
    t.watch.destroy();
});

test('片库补源只对已知年份的电影和剧集开放，按明确集号试播第 1 集',()=>{
    const {api}=setup();
    const hit={source_code:'a',vod_name:'海边',type_name:'国产剧',vod_year:'2024'};
    const series=api.preview(hit);
    const reversed=candidate('b');
    assert.equal(series.number,1);
    assert.equal(api.compatible(series,reversed),false);
    reversed.index=1;
    assert.equal(api.compatible(series,reversed),true);
    for (const change of [{type_name:'综艺'},{vod_year:''},{source_code:'d'},{source_code:'archive'},
        {vod_remarks:'预告片'},{source_code:'missing'}]) assert.equal(api.preview({...hit,...change}),undefined);
    const movie=api.preview({...hit,type_name:'剧情片'});
    assert.equal(api.compatible(movie,reversed),false);
    const versions=candidate('b',{type:'动作片',episodeNumbers:[1,2]});
    assert.equal(api.compatible(movie,versions),false);
    versions.data.episodes.length=1;
    assert.equal(api.compatible(movie,versions),true);
});

test('单集清单也必须能确认集号，禁止把同一集的备用源切成其他集',()=>{
    const {api}=setup();
    const single={...film,index:0,count:1};
    const row=candidate('b',{episodeNumbers:[null]});
    row.data.episodes.length=1;
    assert.equal(api.compatible(single,row),false);
    row.data.videoInfo.episodeNumbers=[1];
    assert.equal(api.compatible(single,row),false);
    row.data.videoInfo.episodeNumbers=[2];
    assert.equal(api.compatible(single,row),true);
    assert.equal(api.compatible({...single,number:null},row),false);
});

test('已知编号优先，试播成功的站点排在未测站点前，排除已有和未选站点',()=>{
    const {api,ctx}=setup();
    const sources=Array.from({length:12},(_,i)=>'station'+i);
    for (const key of sources) ctx.API_SITES[key]={api:'https://'+key+'.example'};
    vm.runInContext('TVSettings.health.station11={play:{at:Date.now(),width:1920,failed:[]}}',ctx);
    const options=api.candidates({...film,source:'a',matches:[{source_code:'b'}]},[...sources,'b','a','d','index'],[]);
    const unused=api.unused({...film,source:'a'},[{source_code:'b'}],['a','b','c','d','index']);
    assert.deepEqual([...unused],['c']);
    assert.equal(options.length,10);
    assert.deepEqual([...options.slice(0,2)],['b','station11']);
    for (const key of ['a','c','d','index']) assert.equal(options.includes(key),false);
});

test('已有地址即使换站名也不重复试播，跳过重复地址后仍可补源',async()=>{
    const {api,ctx}=setup();
    vm.runInContext("SourceQuality.discover=async (key,film)=>mock(key,film)",ctx);
    const visited=[];
    ctx.mock=(key,item)=>item.recovering ? [candidate('known'),candidate(key)] : [];
    const result=await api.find(['b'],film,new AbortController().signal,async entry=>{
        visited.push(entry.url);
        return true;
    },['known']);
    assert.equal(result.key,'b');
    assert.deepEqual(visited,['b']);
});

test('断网不耗尽换线次数，联网后只从当前进度重连一次',async()=>{
    const messages=[];
    const t=setup({status:text=>messages.push(text)});
    t.play();
    t.wait();
    t.online(false);
    t.error(); t.error();
    await t.tick(90000);
    assert.deepEqual(t.calls,[]);
    assert.ok(messages.at(-1).includes('断开'));
    t.online(true);t.online(true);
    assert.deepEqual(t.calls,[['start',27]]);
    t.play();
    await t.tick(90000);
    assert.equal(messages.at(-1),'');
    assert.equal(t.calls.length,1);
});

test('有缓存时瞬时离线不打断播放，暂停和后台时延后重连，销毁后不再接管',async()=>{
    const t=setup();
    t.play();t.online(false);t.online(true);
    assert.deepEqual(t.calls,[]);
    t.wait();t.online(false);t.video.paused=true;t.emit('pause');t.online(true);
    await t.tick(30000);
    assert.deepEqual(t.calls,[]);
    t.video.paused=false;t.emit('play');
    assert.deepEqual(t.calls,[['start',27]]);
    t.play();t.wait();t.online(false);t.document.hidden=true;t.online(true);
    assert.equal(t.calls.length,1);
    t.document.hidden=false;t.document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(t.calls.length,2);
    t.online(false);t.watch.destroy();t.online(true);
    await t.tick(30000);
    assert.equal(t.calls.length,2);
});

test('离线时取消正在试播的备用源，迟到的结果不会触发换线',async()=>{
    let signal,finish;
    const t=setup({find:s=>{signal=s;return new Promise(resolve=>{finish=resolve;});}});
    t.play();t.wait();await t.tick(12000);
    t.online(false);
    assert.equal(signal.aborted,true);
    finish({key:'late'});
    await t.tick(20000);
    assert.deepEqual(t.calls,[['start',27]]);
    t.online(true);
    assert.deepEqual(t.calls.at(-1),['start',27]);
});

test('多档线路连续缓冲三秒才降档，稳定播放二十秒后解除临时限制',async()=>{
    const t=setup();
    t.play();t.hls.autoLevelCapping=3;t.wait();
    await t.tick(2999);
    assert.equal(t.calls.length,0);
    await t.tick(1);
    assert.equal(t.hls.autoLevelCapping,0);
    t.play();
    await t.tick(19000);t.emit('timeupdate');
    assert.equal(t.hls.autoLevelCapping,0);
    await t.tick(1000);t.emit('timeupdate');
    assert.equal(t.hls.autoLevelCapping,3);
    t.wait();await t.tick(3000);
    t.watch.changeQuality();
    assert.equal(t.hls.autoLevelCapping,3);
});

test('锁档后不偷偷换源或降档，明确选择自动后从原位置恢复',async()=>{
    const offers=[];
    const t=setup({offerAuto:visible=>offers.push(visible)});
    t.play();t.hls.autoLevelEnabled=false;
    Object.defineProperty(t.hls,'loadLevel',{set(n){this.autoLevelEnabled=n===-1;}});
    t.video.play=async()=>{};
    t.wait();await t.tick(12000);
    assert.deepEqual(t.calls,[['start',27],['fail']]);
    assert.equal(t.hls.nextAutoLevel,undefined);
    assert.equal(offers.at(-1),true);
    t.watch.useAuto();
    assert.equal(offers.at(-1),false);
    assert.equal(t.hls.autoLevelEnabled,true);
    assert.equal(t.hls.nextAutoLevel,0);
    assert.deepEqual(t.calls.at(-1),['start',27]);
});

test('起播重试沿用目标分片，编码不支持时直接核验其他线路',async()=>{
    const t=setup({startPosition:123});
    t.hls.levels=[{},{}];
    t.error();
    assert.deepEqual(t.calls,[['start',123]]);
    t.error('media','codec');
    await t.tick(1);
    assert.deepEqual(t.calls.slice(1),[['find',0],['switch','b',0]]);
});

test('自动尝试 H.264 失败后仍可换源，不误判为用户手动锁档',async()=>{
    const t=setup({compatible:()=>{
        t.hls.autoLevelEnabled=false;
        t.hls.loadLevel=0;
        return true;
    }});
    t.play();
    t.error('media');
    t.error('media');
    await t.tick(1);
    assert.deepEqual(t.calls,[['recover'],['find',120],['switch','b',27]]);
});

test('离线时首次加载失败，联网后重新请求清单，重复通知不会再次刷新',async()=>{
    const t=setup();
    t.online(false);
    t.error('network','manifestLoadError');
    await t.tick(40000);
    assert.deepEqual(t.calls,[]);
    t.online(true);t.online(true);
    assert.deepEqual(t.calls,[['reload','film.m3u8']]);
    t.play();
    await t.tick(40000);
    assert.equal(t.calls.length,1);
});

test('自动高档卡住 1.4 秒后从当前位置降档，手动档不抢切',async()=>{
    for (const auto of [true,false]) {
        const t=setup();
        t.play();
        t.hls.loadLevel=1;
        t.hls.autoLevelEnabled=auto;
        t.wait();
        await t.tick(1399);
        assert.deepEqual(t.calls,[]);
        await t.tick(1);
        assert.deepEqual(t.calls,auto?[['start',27]]:[]);
        assert.equal(t.hls.nextAutoLevel,auto?0:undefined);
    }
});

test('普通续播校验存档和实际片长，换线保留精确位置',()=>{
    const {api}=setup();
    const saved={position:28,duration:80};
    const at=(query,duration)=>api.startAt(new URLSearchParams(query),saved,duration);
    assert.equal(at(''),28);
    assert.equal(at('',30),-1);
    assert.equal(at('position=1'),28);
    assert.equal(at('position=32'),32);
    assert.equal(at('position=91',80),28);
    assert.equal(at('position=0&quality=auto'),0);
    assert.equal(at('position=79&quality=1080',80),79);
    assert.equal(api.startAt(new URLSearchParams(),{position:9,duration:80}),-1);
});
