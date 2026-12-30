import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

function page() {
    const storage=new Map([['viewingHistory','[]']]);
    const tab=vm.createContext({
        console, URL, URLSearchParams, setTimeout, clearTimeout, performance, AbortController,
        localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},
        window:{fetch(){},ProxyAuth:{proxifyUrl:async u=>u}},
        document:{getElementById:()=>null}
    });
    for (const name of ['config','library','feeds','api','search','quality','source-quality','source-trial']) {
        vm.runInContext(readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8'),tab,{filename:name});
    }
    return {trial:vm.runInContext('SourceTrial',tab),tab,storage};
}

const site={name:'新片',url:'https://a.example/api.php/provide/vod'};
const title='影片';
const hit={vod_id:'123',vod_name:title,vod_year:2025};
const sample={playing:true,width:1920,height:1080,duration:7200,ms:950,stalls:0};
const reply=data=>({ok:true,json:async()=>data});

test('批量接入支持纯文本、LunaTV、TVBox 与 LibreTV，过滤重复、内网和成人源',()=>{
    const {trial}=page();
    const entry={name:'新片',api:site.url};
    const items=[entry,{...entry,api:site.url+'/'},{name:'🔞',api:'https://b.example/api'},
        {url:'https://c.example/api',adult:true},{url:'https://127.0.0.1/api'}];
    for (const input of [site.name+' '+site.url,JSON.stringify({api_site:{...items}}),
        JSON.stringify({sources:items}),JSON.stringify({sites:items})]) {
        const result=trial.candidates(input,[]);
        assert.equal(result.length,1);
        assert.equal(result[0].url,site.url);
        assert.equal(trial.candidates(input,[entry]).length,0);
    }
});

test('批量接入识别 apis 格式，主站镜像和重复地址均不能重复入库',()=>{
    const {trial}=page();
    const mirror='https://mirror.example/vod';
    const data={apis:[site,{api:mirror+'/'},{api:site.url+'/#a'},{api:'https://b.example/vod',is_adult:true}]};
    assert.equal(trial.candidates(JSON.stringify(data),[{...site,mirror}]).length,0);
});

test('按编号请求详情时忽略接口夹带的其他条目，缺少目标时不播放',async()=>{
    const {tab}=page();
    const item=(vod_id)=>({vod_id,vod_name:'电影'+vod_id,vod_play_url:'正片$https://example.org/'+vod_id+'.m3u8'});
    const list=[item(2),item(1)];
    tab.fetch=async()=>reply({list});
    tab.console={error(){}};
    const get=async()=>JSON.parse(await tab.handleApiRequest(new URL('https://test.example/api/detail?id=1&source=suoni')));
    assert.deepEqual((await get()).episodes,['https://example.org/1.m3u8']);
    list.pop();
    assert.deepEqual((await get()).episodes,[]);
});

test('空列表和无关结果不会进入详情和试播阶段',async()=>{
    const {tab,trial}=page();
    for(const list of [[],[{...hit,vod_name:title+'2'}],[{...hit,type_name:'电影解说'}]]) {
        let calls=0;
        tab.fetch=async()=>{calls++;return reply({list});};
        const result=await trial.check(site,title,new AbortController().signal);
        assert.equal(result.reason,'未匹配片名');
        assert.equal(calls,1);
    }
});

test('试播验证详情年份、实际推进进度和时长，静止首帧及过短片段不会入选',async()=>{
    const {tab,trial}=page();
    let year=1995, actual=sample, probes=0;
    tab.fetch=async path=>path.startsWith('/api/detail?')
        ?reply({videoInfo:{title,year},episodes:['https://media.example/a.m3u8']}):reply({list:[hit]});
    tab.probeDecodedResolution=async()=>{probes++;return actual;};
    const check=()=>trial.check(site,title,new AbortController().signal);
    assert.ok(!(await check()).playing);
    assert.equal(probes,0);
    year=2025;
    actual={...sample,playing:false};
    assert.ok(!(await check()).playing);
    actual={...sample,duration:28};
    assert.ok(!(await check()).playing);
    actual=sample;
    assert.equal((await check()).height,1080);
});

test('首选线路无画面时试播备用，保留验证通过的同站地址',async()=>{
    const {tab,trial}=page();
    tab.fetch=async path=>path.startsWith('/api/detail?')
        ?reply({episodes:['https://media.example/x'],videoInfo:{title,year:2025,play_source_index:0},
            extraLines:[{sourceIndex:1,episodes:['https://media.example/y']}]})
        :reply({list:[hit]});
    tab.probeDecodedResolution=async url=>url.endsWith('y')?sample:{};
    const result=await trial.check(site,title,new AbortController().signal);
    assert.equal(result.url,'https://media.example/y');
    assert.equal(result.data.episodes[0],result.url);
});

test('取消试播后不接受迟到的成功结果',async()=>{
    const {tab,trial}=page();
    tab.fetch=async path=>path.startsWith('/api/detail?')
        ?reply({videoInfo:{title},episodes:['https://media.example/a']}):reply({list:[hit]});
    const c=new AbortController();
    tab.probeDecodedResolution=async()=>{c.abort();return sample;};
    assert.ok(!(await trial.check(site,title,c.signal)).playing);
});

test('优选兼顾实际像素、首帧延迟与缓冲，未试播的清单不能得分',()=>{
    const {trial}=page();
    const hd={...sample,width:1280,height:720,ms:500};
    assert.ok(trial.score(sample)>trial.score(hd));
    assert.ok(trial.score({...sample,ms:6400})<trial.score(hd));
    assert.ok(trial.score({...sample,stalls:2})<trial.score(hd));
    assert.equal(trial.score({...sample,playing:false}),-Infinity);
});

test('实测 4K 优先于先就绪的 1080p，保留手动档位、省流量和关闭偏好',()=>{
    const {trial,tab,storage}=page();
    const slow={...sample,width:3840,height:2160,ms:7600};
    assert.ok(trial.compare(slow,sample)<0);
    assert.ok(trial.compare({...slow,playing:false},sample)>0);
    assert.ok(trial.compare({...slow,width:1920},sample)>0);
    assert.equal(tab.preferredUHDLevel([sample,{width:7680,height:4320},slow]),2);
    storage.set('preferredQualityHeight','1080');
    assert.ok(trial.compare(slow,sample)>0);
    storage.set('preferredQualityHeight','auto');
    assert.ok(trial.compare(slow,sample)<0);
    storage.set('prefer4K','false');
    assert.ok(trial.compare(slow,sample)>0);
    storage.set('prefer4K','true');
    tab.navigator={connection:{saveData:true}};
    assert.ok(trial.compare(slow,sample)>0);
});

test('同站可用的普通线路可先作保底，随后验证通过的 4K 替换首选',async()=>{
    const {trial,tab,storage}=page();
    tab.fetch=async()=>reply({episodes:['https://media.example/base'],videoInfo:{title,year:2025},
        extraLines:[{sourceIndex:1,episodes:['https://media.example/uhd']} ]});
    const results=[];
    tab.probeDecodedResolution=async (url,timeout,signal,opts)=>{
        assert.equal(opts.prefer4K,storage.get('prefer4K')!=='false');
        return url.endsWith('uhd') ? {...sample,width:3840,height:2160,ms:6800} : sample;
    };
    const play=()=>trial.testFilm({...hit,source_code:'bfzy'},new AbortController().signal,undefined,
        result=>results.push(result.height));
    assert.equal((await play()).height,2160);
    assert.deepEqual(results,[1080,2160]);
    storage.set('prefer4K','false');
    assert.equal((await play()).height,1080);
    assert.deepEqual(results,[1080,2160,1080]);
});

test('标注 4K 的清单被拒绝时重试自动档，按实际解码结果报告 1080p',async()=>{
    const {tab}=page();
    const starts=[];
    tab.document.createElement=()=>{
        const events={};
        return {addEventListener(k,fn){events[k]=fn;},removeEventListener(){},pause(){},load(){},
            play(){return Promise.resolve();},removeAttribute(){},emit(k){events[k]();}};
    };
    tab.window.Hls=class {
        static isSupported(){return true;}
        static Events={ERROR:'error',MANIFEST_PARSED:'parsed'};
        levels=[{width:1920,height:1080},{width:3840,height:2160}];
        on(name,fn){this[name]=fn;}
        attachMedia(video){this.video=video;}
        loadSource(){this.parsed();}
        startLoad(){
            starts.push(this.startLevel);
            if (this.startLevel===1) return this.error(null,{fatal:true});
            Object.assign(this.video,{videoWidth:1920,videoHeight:1080,readyState:4,duration:3600});
            this.video.emit('loadeddata');
        }
        destroy(){}
    };
    const result=await tab.probeDecodedResolution('https://media.example/master.m3u8',500,undefined,
        {prefer4K:true,verify:true,directOnly:true});
    assert.deepEqual(starts,[1,undefined]);
    assert.equal(result.height,1080);
    assert.equal(result.decoded,true);
});

test('真实播放遇到持续卡顿会调整同档优先级，拖动进度和暂停不计入',()=>{
    const {tab,trial,storage}=page();
    const video=new EventTarget();
    let clock=0;
    tab.performance={now:()=>clock};
    const send=name=>video.dispatchEvent(new Event(name));
    const fast={key:'xigua',ms:650}, slow={key:'bfzy',ms:990};
    trial.observe(video,fast.key,new AbortController().signal);
    send('playing');send('waiting');send('seeking');clock+=3000;send('playing');
    send('waiting');send('pause');clock+=3000;send('playing');
    assert.ok(trial.order(fast,slow)<0);
    send('waiting');clock+=2400;send('playing');
    assert.ok(trial.order(fast,slow)>0);
    assert.deepEqual(Object.keys(JSON.parse(storage.get('sourcePlaybackStats')).xigua),['at','penalty']);
});

test('仅展示近期实际试播尺寸，忽略标注、静止画面和其他来源编号，不持久化播放链接',async()=>{
    const {trial,tab,storage}=page();
    let now=1000;
    tab.Date={now:()=>now};
    const entry={...hit,source_code:'bfzy',type_name:'4K电影',vod_remarks:'4K'};
    const url='https://media.example/test.m3u8?private=abc';
    tab.fetch=async()=>reply({episodes:[url],videoInfo:{title:title+'4K',type:'4K电影',year:2025}});
    let actual=sample;
    tab.probeDecodedResolution=async()=>actual;
    const check=()=>trial.testFilm(entry,new AbortController().signal);
    await check();
    assert.equal(trial.measured(entry),undefined);
    actual={...sample,decoded:true};
    await check();
    assert.equal(trial.measured(entry).height,1080);
    assert.equal(trial.measured({...entry,source_code:'wsy'}),undefined);
    assert.equal(trial.measured({...entry,vod_year:2008}),undefined);
    assert.equal(trial.measured({alternatives:[entry]}).width,1920);
    assert.doesNotMatch([...storage.values()].join(' '),/private=abc/);
    now+=900000;
    assert.equal(trial.measured(entry),undefined);
    await check();
    actual={...actual,playing:false};
    await check();
    assert.equal(trial.measured(entry),undefined);
});

test('一行一部试播片单按片名及年份去重，不合并续集',()=>{
    const {trial}=page();
    assert.deepEqual(Array.from(trial.titles('星际穿越 2014\r\n《星际穿越》（2014）\n\n星际穿越 2019\n海边2\n海边2 ')),
        ['星际穿越 2014','星际穿越 2019','海边2']);
});

test('批量试播按裸片名搜索，严格筛选年份，不用另一年或未标年份的同名影片代替',async()=>{
    const {trial,tab}=page();
    let requested,details=0;
    tab.fetch=async path=>{
        if (path.startsWith('/api/detail?')) {
            details++;
            assert.equal(new URL(path,'https://test.example').searchParams.get('id'),'4');
            return reply({episodes:['https://media.example/b'],videoInfo:{title:'海边24K',type:'4K电影',year:2025}});
        }
        requested=decodeURIComponent(decodeURIComponent(path));
        const list=[2004,'',2025,2025].map((vod_year,i)=>({
            vod_year,vod_name:i===3?'海边24K':'海边2',type_name:i===3?'4K电影':'剧情片',vod_id:i+1
        }));
        return reply({list});
    };
    tab.probeDecodedResolution=async()=>({...sample,decoded:true});
    const result=await trial.check(site,'海边2 2025',new AbortController().signal);
    assert.ok(result.matched && result.playing && result.declared);
    assert.equal(result.width,1920);
    assert.ok(requested.endsWith('wd=海边2'));
    const absent=await trial.check(site,'海边2 2022',new AbortController().signal);
    assert.equal(absent.matched,false);
    assert.equal(details,1);
});

test('目录和馆藏仅用指定条目试播，空结果不请求样片、不惩罚片源',async()=>{
    const {trial,tab,storage}=page();
    let network=0;
    tab.OpenCatalog={lookup:async()=>[],sample:()=>{throw Error('不能替换片名');}};
    tab.QualitySources={search:async()=>[{...hit,vod_name:'其他片名'}]};
    tab.fetch=async()=>{network++;return reply({});};
    for (const [key,s] of [['suoni',{indexOnly:true}],['loc',{qualitySource:true}]]) {
        const result=await trial.check(s,title,new AbortController().signal,key);
        assert.equal(result.matched,false);
        assert.equal(result.reason,'未匹配片名');
    }
    assert.equal(network,0);
    assert.equal(storage.has('sourceHealth'),false);
});

test('关键词接口无匹配时允许用同一来源、同片名和年份的目录编号试播',async()=>{
    const {trial,tab}=page();
    tab.OpenCatalog={lookup:async(keys,q)=>{
        assert.equal(keys.join(','),'ruyi');
        assert.equal(q,title+' 2025');
        return [{...hit,indexed:true}];
    }};
    tab.fetch=async path=>path.startsWith('/api/detail?')
        ? reply({episodes:['https://media.example/film'],videoInfo:{title,year:2025}}):reply({list:[]});
    tab.probeDecodedResolution=async()=>({...sample,decoded:true});
    const result=await trial.check(site,title+' 2025',new AbortController().signal,'ruyi');
    assert.ok(result.indexed && result.matched && result.playing);
});

test('极速优先使用有编号和片名校验的结构化详情',async()=>{
    const {tab}=page();
    tab.fetch=async path=>{
        assert.match(decodeURIComponent(path),/videolist&ids=123/);
        return reply({list:[{...hit,vod_play_url:'正片$https://media.example/t.m3u8'}]});
    };
    const result=JSON.parse(await tab.handleApiRequest(new URL('https://test.example/api/detail?id=123&source=jisu')));
    assert.equal(result.videoInfo.title,title);
    assert.deepEqual(result.episodes,['https://media.example/t.m3u8']);
});

test('倒序剧集按第 1 集试播，不用其他集代替缺失或重复的首集',async()=>{
    const {trial,tab}=page();
    let numbers=[3,2,1];
    tab.fetch=async()=>reply({episodes:['https://media.example/3','https://media.example/2','https://media.example/1'],
        videoInfo:{title,year:2025,type:'国产剧',episodeNumbers:numbers}});
    const urls=[];
    tab.probeDecodedResolution=async url=>{urls.push(url);return sample;};
    const play=()=>trial.testFilm({...hit,source_code:'bfzy'},new AbortController().signal);
    assert.equal((await play()).index,2);
    numbers=[4,3,2];
    assert.equal(await play(),undefined);
    numbers=[3,1,1];
    assert.equal(await play(),undefined);
    assert.deepEqual(urls,['https://media.example/1']);
});

function choicePage() {
    const {tab,trial,storage}=page();
    const state={};
    const node=()=>({
        children:[],classList:{toggle(){}},setAttribute(){},addEventListener(){},
        append(...children){
            this.children.push(...children);
            for (const child of children) {
                if (typeof child==='object') child.remove=()=>this.children.splice(this.children.indexOf(child),1);
            }
        },
        replaceChildren(...children){this.children=children;}
    });
    tab.document.createElement=node;
    tab.featureDialog=()=>({modal:{...node(),open:true,close(){this.open=false;}},content:state.content=node()});
    tab.showDetails=(...args)=>{state.choice=args;};
    tab.navigator={};
    tab.selectedAPIs=['bfzy','ruyi'];
    tab.AbortSignal=AbortSignal;
    vm.runInContext(readFileSync(new URL('../js/playback-recovery.js',import.meta.url),'utf8'),tab);
    const manager=readFileSync(new URL('../js/manager.js',import.meta.url),'utf8');
    vm.runInContext(manager.slice(0,manager.indexOf('\n(() => {')),tab);
    return {tab,trial,state,storage};
}

test('单源试播失败后补一条已解码的备用线路，选择结果保留两个编号',async()=>{
    const {tab,trial,state}=choicePage();
    const primary={...hit,type_name:'动作片',source_code:'bfzy'};
    const alternate={...primary,source_code:'ruyi',vod_id:'88'};
    const group={...primary,alternatives:[primary]};
    tab.searchByAPIAndKeyWord=async key=>key==='ruyi' ? [alternate] : [];
    tab.fetch=async path=>path.includes('source=bfzy') ? reply({episodes:[]}) :
        reply({episodes:['https://media.example/vod.m3u8'],videoInfo:{title,year:2025,type:'动作片'}});
    tab.probeDecodedResolution=async()=>({...sample,decoded:true});
    tab.showSourceChoices(group);
    await new Promise(resolve=>setImmediate(resolve));
    const [,status,list]=state.content.children;
    assert.match(status.textContent,/试播通过/);
    assert.equal(list.children.length,2);
    assert.equal(group.alternatives.length,1);
    assert.equal(trial.measured(alternate).width,1920);
    list.children[0].children[0].onclick();
    assert.equal(state.choice[0],'88');
    assert.deepEqual(Array.from(state.choice[3].alternatives,v=>v.vod_id),['123','88']);
});

test('全部线路保留同站多条地址，排除错年与重复链接，按指定线路测画质和选片',async()=>{
    const {tab,state,storage}=choicePage();
    storage.set('autoTestSources','false');
    tab.selectedAPIs=['bfzy','ruyi','hongniu','mdzy'];
    const primary={...hit,type_name:'动作片',source_code:'bfzy'};
    const film={...primary,alternatives:[primary]};
    const queries=[],probes=[];
    tab.searchByAPIAndKeyWord=async key=>{
        queries.push(key);
        return [{...primary,source_code:key,vod_id:'22'}];
    };
    tab.fetch=async path=>{
        const source=new URL(path,'https://example.org').searchParams.get('source');
        return reply({
            episodes:['https://media.example/'+(source==='hongniu'?'ruyi':source)],
            videoInfo:{title,year:source==='mdzy'?2024:2025,type:'动作片',play_source_index:0},
            extraLines:source==='bfzy'?[{episodes:['https://media.example/second'],sourceIndex:1}]:[]
        });
    };
    tab.probeDecodedResolution=async url=>{probes.push(url);return {...sample,decoded:true};};
    tab.showSourceChoices(film);
    const [bar, ,list]=state.content.children;
    const more=bar.children[1];
    assert.equal(more.textContent,'全部线路');
    await more.onclick();
    assert.deepEqual(queries.sort(),['bfzy','hongniu','mdzy','ruyi']);
    assert.equal(list.children.length,3);
    assert.deepEqual(probes,[]);
    const second=list.children.find(row=>row.children[0].children[0].endsWith('线路2'));
    await second.children[1].onclick();
    assert.deepEqual(probes,['https://media.example/second']);
    second.children[0].onclick();
    assert.equal(state.choice[4].episodes[0],'https://media.example/second');
    assert.equal(state.choice[3].alternatives.length,2);
    assert.equal(film.alternatives.length,1);
});

test('展开全部线路时取消自动试播，迟到的结果不能改掉所选线路',async()=>{
    const {tab,state}=choicePage();
    const primary={...hit,type_name:'动作片',source_code:'bfzy'};
    tab.selectedAPIs=['bfzy'];
    tab.searchByAPIAndKeyWord=async()=>[primary];
    tab.fetch=async()=>reply({
        episodes:['https://media.example/first'],
        videoInfo:{title,year:2025,type:'动作片',play_source_index:0},
        extraLines:[{episodes:['https://media.example/second'],sourceIndex:1}]
    });
    let finish,probeSignal;
    tab.probeDecodedResolution=(url,ms,signal)=>{
        probeSignal=signal;
        return new Promise(resolve=>{finish=resolve;});
    };
    tab.showSourceChoices({...primary,alternatives:[primary]});
    await new Promise(resolve=>setImmediate(resolve));
    const [bar, ,list]=state.content.children;
    const more=bar.children[1];
    await more.onclick();
    assert.equal(probeSignal.aborted,true);
    finish({...sample,decoded:true});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(list.children.length,2);
    assert.equal(list.children[1].children[1].disabled,false);
    list.children[1].children[0].onclick();
    assert.equal(state.choice[4].episodes[0],'https://media.example/second');
});

test('全部线路核对已知站和新站的所有同片编号，跳过失效编号、重复编号、错年、剧集和续作',async()=>{
    const {tab,state}=choicePage();
    const primary={...hit,type_name:'动作片',source_code:'bfzy'};
    const edition=(key,id)=>({...primary,source_code:key,vod_id:id});
    tab.searchByAPIAndKeyWord=async key=>key==='bfzy' ? [primary,edition(key,'55'),edition(key,55)] :
        [edition(key,'60'),edition(key,'61'),edition(key,'62'),{...edition(key,'63'),vod_year:'2003'},
            {...edition(key,'64'),type_name:'国产剧'},{...edition(key,'65'),vod_name:title+'2'},edition(key,'66')];
    const requested=[];
    tab.fetch=async path=>{
        const id=new URL(path,'https://test').searchParams.get('id');
        requested.push(id);
        if (id==='60') throw Error('超时');
        return reply({episodes:['https://media.example/'+id],videoInfo:{
            title:id==='66'?title+'外传':title,type:'动作片',year:2025
        }});
    };
    await tab.showSourceChoices({...primary,alternatives:[primary,{...primary}]},null,null,{allLines:true});
    const [,status,list]=state.content.children;
    assert.deepEqual(requested.sort(),['123','55','60','61','62','66']);
    assert.match(status.textContent,/1 个未查全/);
    assert.equal(list.children.length,4);
    const last=list.children.filter(row=>row.children[0].children[0]==='如意资源').at(-1);
    last.children[0].onclick();
    assert.equal(state.choice[0],'62');
    assert.equal(state.choice[4].episodes[0],'https://media.example/62');
    assert.deepEqual(Array.from(state.choice[3].alternatives,r=>r.vod_id).sort(),['123','55','61','62']);
});

test('慢返回的已知站仍优先于重复线路，同一站内多条线路共用一个影片编号',async()=>{
    const {tab,state}=choicePage();
    const primary={...hit,type_name:'动作片',source_code:'bfzy'};
    const other={...primary,source_code:'hongniu'};
    tab.selectedAPIs=['bfzy','hongniu','ruyi'];
    tab.searchByAPIAndKeyWord=async key=>[{...primary,source_code:key}];
    tab.fetch=async path=>{
        const key=new URL(path,'https://test').searchParams.get('source');
        if (key==='bfzy') await new Promise(resolve=>setImmediate(resolve));
        return reply({episodes:['https://media.example/same'],videoInfo:{title,type:'动作片',year:2025},
            extraLines:[{episodes:['https://media.example/other'],sourceIndex:1}]});
    };
    await tab.showSourceChoices({...primary,alternatives:[primary,other]},null,null,{allLines:true});
    const [bar,,list]=state.content.children;
    assert.equal(bar.children[0].textContent,'2 条线路');
    assert.equal(list.children.length,2);
    list.children[1].children[0].onclick();
    assert.equal(state.choice[2],'bfzy');
    assert.equal(state.choice[3].alternatives.length,1);
    assert.equal(state.choice[4].episodes[0],'https://media.example/other');
    assert.equal(state.choice[4].videoInfo.source_name,'暴风资源 · 线路2');
});

test('首集相同但后续地址不同的线路可以独立选集，缺首集只允许手选',async()=>{
    const {tab,state}=choicePage();
    const primary={...hit,type_name:'国产剧',source_code:'bfzy'};
    tab.selectedAPIs=['bfzy'];
    tab.searchByAPIAndKeyWord=async()=>[primary];
    const [a,b,c,d]=['1','2','2b','3'].map(id=>'https://media.example/'+id);
    tab.fetch=async()=>reply({episodes:[a,b],videoInfo:{title,type:'国产剧',year:2025,episodeNumbers:[1,2]},
        extraLines:[{episodes:[a,c],episodeNumbers:[1,2]},{episodes:[d,c],episodeNumbers:[3,2]}]});
    const probes=[];
    tab.probeDecodedResolution=async url=>{probes.push(url);return {...sample,decoded:true};};
    const open=()=>tab.showSourceChoices({...primary,alternatives:[primary]},null,null,{allLines:true});
    await open();
    const [bar,,list]=state.content.children;
    assert.equal(list.children.length,3);
    const partial=list.children[2];
    assert.match(partial.children[0].children[1].textContent,/缺首集 · 从第 2 集起/);
    await partial.children[1].onclick();
    assert.deepEqual(probes,[c]);
    await bar.children[3].onclick();
    assert.deepEqual(Array.from(state.choice[4].episodes),[a,b]);
    await open();
    state.content.children[2].children[1].children[0].onclick();
    assert.deepEqual(Array.from(state.choice[4].episodes),[a,c]);
});

test('同编号两条线路的画质分开记忆，重测失败不抹去另一路的解码尺寸',async()=>{
    const {tab,trial,state}=choicePage();
    const primary={...hit,type_name:'动作片',source_code:'bfzy'};
    tab.selectedAPIs=['bfzy'];
    tab.searchByAPIAndKeyWord=async()=>[primary];
    const hd='https://media.example/hd',uhd='https://media.example/uhd';
    tab.fetch=async()=>reply({episodes:[hd],videoInfo:{title,year:2025,type:'动作片'},
        extraLines:[{episodes:[uhd],sourceIndex:1}]});
    tab.probeDecodedResolution=async url=>({...sample,decoded:true,...(url===uhd?{width:3840,height:2160}:{})});
    const open=()=>tab.showSourceChoices({...primary,alternatives:[primary]},null,null,{allLines:true});
    await open();
    const [row1,row2]=state.content.children[2].children;
    await row2.children[1].onclick();
    await row1.children[1].onclick();
    assert.equal(trial.measured(primary).height,2160);
    await open();
    const [first,second]=state.content.children[2].children;
    assert.equal(first.children[1].textContent,'上次 1920×1080');
    assert.equal(second.children[1].textContent,'上次 3840×2160');
    tab.probeDecodedResolution=async()=>({playing:false});
    await second.children[1].onclick();
    assert.equal(trial.measured(primary,{url:uhd}),undefined);
    assert.equal(trial.measured(primary).height,1080);
    assert.equal(trial.measured(primary,{url:hd+'2'}),undefined);
});

test('片库和关键词搜索互相补足，同站同编号只取一次详情，纯目录源不发关键词请求',async()=>{
    const {tab,state}=choicePage();
    const primary={...hit,type_name:'动作片',source_code:'bfzy'};
    const extra={...primary,vod_id:'12'};
    const indexed={...primary,source_code:'wsy'};
    tab.selectedAPIs=['bfzy','wsy'];
    const searches=[],details=[];
    let lookups=0;
    tab.OpenCatalog={lookup:async()=>{lookups++;return [primary,extra,indexed];}};
    tab.searchByAPIAndKeyWord=async key=>{searches.push(key);return [extra,{...extra,vod_id:'13'}];};
    tab.fetch=async path=>{
        const params=new URL(path,'https://test').searchParams;
        const id=params.get('source')+'-'+params.get('id');
        details.push(id);
        return reply({episodes:['https://media.example/'+id],videoInfo:{title,type:'动作片',year:2025}});
    };
    await tab.showSourceChoices({...primary,alternatives:[primary]},null,null,{allLines:true});
    assert.equal(lookups,1);
    assert.deepEqual(searches,['bfzy']);
    assert.deepEqual(details.sort(),['bfzy-12','bfzy-123','bfzy-13','wsy-123']);
    assert.equal(state.content.children[2].children.length,4);
});

function reports(at=Date.now()) {
    const success=[{id:'3',code:'ok',width:1920,height:1080,ms:1700}];
    return [1,0].map(days=>({
        scope:'actions',time:new Date(at-days*86400000).toISOString(),
        samples:{mdzy:success,ruyi:success,jisu:days?[{id:'1',code:'timeout'}]:
            [{id:'2',code:'network'},{id:'1',code:'timeout'}]}
    }));
}

test('抽查仅在同一环境跨日复查与另一部都失败时降权，恢复和超期即解除',()=>{
    const {trial}=page();
    const parse=history=>trial.summarize(history).sources.get('jisu');
    const now=Date.now();
    const report=trial.summarize(reports(now),now);
    assert.deepEqual([report.total,report.passed,report.reviewed,report.days],[4,2,1,2]);
    assert.equal(report.sources.get('jisu').lower,true);
    assert.equal(parse(reports().slice(-1)).lower,false);
    assert.equal(parse(reports(now-3*86400000)).lower,false);
    assert.equal(trial.summarize(reports(now-9*86400000)),undefined);
    for (const change of [
        list=>list[0].scope='local',
        list=>list[1].samples.jisu.pop(),
        list=>list[1].samples.jisu[1].id='7',
        list=>list[1].samples.jisu[1].code='ok',
        list=>list[1].samples.jisu[0].code='denied',
        list=>list[1].samples.jisu[0].code='episode',
        list=>list[1].samples.jisu[0].code='decode',
        list=>list[1].samples.mdzy=[{id:'4',code:'timeout'}],
        list=>list[0].time=list[1].time
    ]) {
        const history=reports();
        change(history);
        assert.equal(parse(history).lower,false);
    }
});

test('抽查数据只调整试播前顺序，手动选择、本机成功、解码实测优先',async()=>{
    const {trial,tab}=page();
    let reads=0;
    tab.AbortSignal=AbortSignal;
    tab.fetch=async()=>{reads++;return reply(reports());};
    await Promise.all([trial.loadReport(),trial.loadReport()]);
    assert.equal(reads,1);
    const order=()=>trial.order({key:'jisu',ms:0},{key:'mdzy',ms:0});
    assert.ok(order()>0);
    assert.ok(trial.order({key:'jisu',ms:400},{key:'mdzy',ms:1000})<0);
    assert.ok(trial.compare({...sample,key:'jisu',ms:400},{...sample,key:'mdzy',ms:1000})<0);
    assert.equal(tab.window.TVSettings.paused('jisu'),false);
    tab.window.TVSettings.playback('jisu','1',sample);
    assert.equal(order(),0);
    assert.equal(trial.demoted('custom_0'),false);
});

test('巡检文件丢失或损坏时仍能正常选源',async()=>{
    for (const response of [async()=>{throw Error('offline');},async()=>reply({}),async()=>reply([null])]) {
        const {trial,tab}=page();
        tab.AbortSignal=AbortSignal;
        tab.fetch=response;
        assert.equal(await trial.loadReport(),undefined);
        assert.equal(trial.demoted('jisu'),false);
    }
});

test('原线路不可用时按缓存编号试播已勾选的目录源，不另发搜索',async()=>{
    const {tab,state}=choicePage();
    const primary={...hit,source_code:'bfzy',type_name:'动作片'};
    const cached={...primary,indexed:true,kind:'电影',vod_id:'59',source_code:'wsy'};
    tab.OpenCatalog={cachedLines:()=>[cached,{...cached,source_code:'maotai'}]};
    tab.selectedAPIs=['bfzy','wsy'];
    const paths=[];
    tab.searchByAPIAndKeyWord=async()=>{paths.push('search');return [];};
    tab.fetch=async path=>{
        paths.push(path);
        return reply({episodes:path.includes('source=wsy')?['https://media.example/index.m3u8']:[],
            videoInfo:{title,year:'2025',type:'动作片'}});
    };
    tab.probeDecodedResolution=async()=>({...sample,decoded:true});
    tab.showSourceChoices({...primary,alternatives:[primary]});
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(paths,['/api/detail?id=123&source=bfzy&allLines=1','/api/detail?id=59&source=wsy&allLines=1']);
    const [,status,list]=state.content.children;
    assert.match(status.textContent,/试播通过/);
    assert.equal(list.children.length,2);
    list.children[0].children[0].onclick();
    assert.equal(state.choice[2],'wsy');
});

test('缓存编号过期时仍能找到普通站的新编号，旧编号不再试播',async()=>{
    const {tab,state}=choicePage();
    const primary={...hit,source_code:'bfzy',type_name:'动作片'};
    const stale={...primary,source_code:'ruyi',vod_id:'9',indexed:true};
    tab.OpenCatalog={cachedLines:()=>[stale]};
    let calls=0;
    tab.searchByAPIAndKeyWord=async()=>{calls++;return [stale,{...stale,vod_id:'10',indexed:false}];};
    tab.fetch=async path=>reply({episodes:path.includes('id=10&')?['https://media.example/replaced.m3u8']:[],
        videoInfo:{title,year:'2025',type:'动作片'}});
    tab.probeDecodedResolution=async()=>({...sample,decoded:true});
    // 独立馆藏不参与站内试播，也不能阻断已勾选的普通来源补查。
    tab.showSourceChoices({...primary,alternatives:[primary,{...primary,source_code:'archive'}]});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(calls,1);
    state.content.children[2].children[0].children[0].onclick();
    assert.equal(state.choice[0],'10');
});

test('前三条自动试播优先本机近期成功，单片超时不影响同站其他影片和手动选择',async()=>{
    const {tab,state,trial}=choicePage();
    const items=['bfzy','ruyi','mdzy','hongniu','huya'].map(source_code=>({...hit,type_name:'剧情片',source_code}));
    tab.window.TVSettings.playback('bfzy','123',null);
    tab.window.TVSettings.playback('huya','20',sample);
    assert.equal(trial.localRank({...items[0],vod_id:'21'}),0);
    const checked=[];
    tab.fetch=async path=>{
        checked.push(new URL(path,'https://example.org').searchParams.get('source'));
        return reply({episodes:['https://media.example/line.m3u8'],videoInfo:{title,year:2025,type:'剧情片'}});
    };
    tab.probeDecodedResolution=async(url,ms,signal,options)=>{options.onFailure('timeout');return {};};
    tab.showSourceChoices({...items[0],alternatives:items});
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(checked,['huya','ruyi','mdzy']);
    const [,status,list]=state.content.children;
    assert.equal(list.children.length,5);
    assert.match(status.textContent,/还有 2 条/);
    assert.equal(list.children[1].children[1].textContent,'超时 · 重试');
    list.children[0].children[0].onclick();
    assert.equal(state.choice[2],'bfzy');
});

test('真实超时能反馈给试播，关闭弹窗主动取消不记超时',async()=>{
    const {tab}=page();
    const errors=[];
    tab.document.createElement=()=>({
        addEventListener(){},removeEventListener(){},pause(){},load(){},removeAttribute(){}
    });
    const start=(signal,ms)=>tab.probeDecodedResolutionOnce('https://media.example/movie.mp4',
        ms,false,signal,false,{onFailure:reason=>errors.push(reason)});
    await start(new AbortController().signal,1);
    const controller=new AbortController();
    const pending=start(controller.signal,1000);
    controller.abort();
    await pending;
    assert.deepEqual(errors,['timeout']);
});
