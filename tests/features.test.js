import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function page() {
    const store = new Map([['viewingHistory','[]']]);
    const tab = vm.createContext({
        URL, URLSearchParams, AbortController, setTimeout, clearTimeout, window: {}, console, Date,
        document: { body:{ classList:{toggle() {}} }, getElementById: () => ({ addEventListener() {}, value:'', querySelectorAll:()=>[] }),
            addEventListener() {}, dispatchEvent() {} },
        localStorage: { getItem:key=>store.get(key)??null, setItem:(key,v)=>store.set(key,v) },
        Hls:{ DefaultConfig:{ loader:class {} } }
    });
    for (const name of ['config','quality-sources','library','feeds','live-tools','search','watch-tools','offline','quality','manager']) {
        const file = new URL('../js/'+name+'.js',import.meta.url);
        vm.runInContext(readFileSync(file,'utf8'),tab,{filename:name});
    }
    return {tab,run:source=>vm.runInContext(source,tab)};
}

test('采集站编号保留大整数，简介和普通数值不受影响', () => {
    const {tab} = page();
    const data = tab.parseCmsJson('{"list":[{"vod_id":987654321012345678,"vod_year":2026,"vod_name":"编号 1234567890123456789"},{"vod_id":"0002"}]}');
    assert.equal(data.list[0].vod_id,'987654321012345678');
    assert.equal(data.list[0].vod_year,2026);
    assert.equal(data.list[0].vod_name,'编号 1234567890123456789');
    assert.equal(data.list[1].vod_id,'0002');
});

test('保留播放地址的查询参数并正确分隔相邻剧集', () => {
    const {tab}=page();
    const clips=tab.extractCmsStreams('1$https://example.org/a.m3u8?a=3&amp;b=%2F+%3D#2$https://example.org/b.m3u8?d=foo。说明');
    assert.deepEqual(Array.from(clips), ['https://example.org/a.m3u8?a=3&b=%2F+%3D','https://example.org/b.m3u8?d=foo']);
});

test('同名影片聚合后仍保留各条线路和不同年份', () => {
    const {tab}=page();
    const groups=new Map(), results=[];
    const add=(year, source_code)=>tab.addSearchHit(groups,results,{vod_name:'三体',vod_year:year,source_code},true);
    add(2023,'a');add('2023','b');add(2024,'c');
    assert.equal(results.length,2);
    assert.deepEqual(Array.from(results[0].alternatives,r=>r.source_code),['a','b']);
});

test('两个节目源格式互通，跳过非接口插件和不可用协议', () => {
    const {run}=page();
    const feeds=run('Feeds');
    const choice=feeds.parseJson({sites:[
        { name:'测试',type:1,api:'https://test.example.org/api.php/provide/vod/' },
        { name:'插件',type:3,api:'csp_Demo' }
    ],lives:[{name:'电视',url:'https://tv.example.org/v.m3u'}]});
    assert.equal(choice.vod.length,1);
    assert.equal(choice.lists.length,1);
    assert.throws(()=>feeds.parseJson({sources:[{url:'https://127.0.0.1/private'}]}));
    const items=feeds.playlist('#EXTM3U\n#EXTINF:-1 tvg-id="A" group-title="组",甲\nstream.m3u8\n#EXTINF:-1,乙\nhttps://example.org/t.flv','https://tv.example.org/v.m3u');
    assert.equal(items[0].url,'https://tv.example.org/stream.m3u8');
    assert.equal(items[1].flv,true);
    assert.equal(feeds.playlist(feeds.toM3U(items))[0].tvg,'A');
    assert.equal(feeds.playlist(feeds.toM3U(items))[0].group,'组');
});

test('XMLTV 使用节目单时区，不受设备时区影响',()=>{
    const {run}=page();
    const epg=run('LiveTools');
    assert.equal(epg.xmlTime('20261220120000 +0800'),Date.UTC(2026,11,20,4));
    assert.equal(epg.xmlTime('20261220120000 -0500'),Date.UTC(2026,11,20,17));
});

test('源故障分级可选，恢复成功会清零',()=>{
    const {run}=page();
    const health=run('TVSettings');
    for (let i=0;i<3;i++) health.record('bad',false,1000);
    assert.equal(health.paused('bad'),true);
    run("localStorage.setItem('pauseBadSources','false')");
    assert.equal(health.paused('bad'),false);
    run("localStorage.setItem('pauseBadSources','true')");
    assert.equal(health.paused('bad'),true);
    assert.equal(health.health.bad.until-health.health.bad.at,1800000);
    health.record('bad',true,10);
    assert.equal(health.paused('bad'),false);
    assert.equal(health.health.bad.fail,0);
});

test('相同影片失败不累加，不同影片连续失败暂停，搜索连通不重置试播记录',()=>{
    const {run}=page();
    const h=run('TVSettings');
    for (const id of [1,1,1,2]) h.playback('bfzy',id,null);
    assert.equal(h.paused('bfzy'),false);
    h.playback('bfzy',3,null);
    h.record('bfzy',true,40);
    assert.equal(h.paused('bfzy'),true);
    assert.equal(h.active(['bfzy','ruyi']).join(','),'ruyi');
    h.playback('bfzy',2,{playing:true,width:1920,height:1080});
    assert.equal(h.paused('bfzy'),false);
    assert.equal(h.health.bfzy.play.width,1920);
    h.record('custom_1',false,1);
    h.removeCustom(0,1);
    assert.equal(h.health.custom_0.fail,1);
    assert.equal(h.health.custom_1,undefined);
});

test('离线不计失败，目录检索不继承已经停用的关键词接口故障',()=>{
    const {run,tab}=page();
    const h=run('TVSettings');
    tab.navigator={onLine:false};
    h.playback('suoni',1,null);
    h.record('suoni',false,500);
    assert.equal(h.health.suoni,undefined);
    tab.navigator.onLine=true;
    for (let i=0;i<3;i++) h.record('maotai',false,500);
    assert.equal(h.paused('maotai'),false);
    for (let i=1;i<=3;i++) h.playback('maotai',i,null);
    assert.equal(h.paused('maotai'),true);
    h.restore('maotai');
    assert.equal(h.paused('maotai'),false);
});

test('跨订阅和自定义接口按主站与镜像地址去重，保留不同接口参数',()=>{
    const {run}=page();
    run('API_SITES.extra={api:API_SITES.ruyi.mirror+"/#fragment"}');
    run('API_SITES.param={api:API_SITES.ruyi.api+"?v=2"}');
    assert.equal(run("TVSettings.active(['ruyi','extra','param','ruyi']).join(',')"),'ruyi,param');
});

test('同剧片尾从本集总时长倒算，超长标记不跳过',()=>{
    const {tab}=page();
    const marks={intro:10,clips:[[15,25]],tail:20};
    assert.equal(tab.markedRanges(marks,110)[2][0],90);
    assert.equal(tab.markedRanges(marks,200)[2][0],180);
    assert.equal(tab.markedRanges(marks,8).length,0);
    assert.equal(tab.markedRanges({...marks,off:true},110).length,0);
});

test('下载只接受普通未加密的点播清单，保留原有节目断点',()=>{
    const {tab,run}=page();
    const text='#EXTM3U\n#EXTINF:1,\na.ts\n#EXT-X-DISCONTINUITY\n#EXTINF:3,\nadjump/a.ts\n#EXTINF:5,\nb.ts\n#EXT-X-ENDLIST';
    const result=tab.filterAdsFromM3U8(text);
    assert.match(result, /EXT-X-DISCONTINUITY/);
    assert.doesNotMatch(result, /adjump/);
    const offline=run('Offline');
    assert.equal(offline.parse(result,'https://example.org/v/l.m3u8').parts.length,2);
    assert.throws(()=>offline.parse(text.replace('#EXT-X-ENDLIST',''),'https://example.org/v/'));
    assert.throws(()=>offline.parse(text.replace('#EXTM3U','#EXTM3U\n#EXT-X-KEY:METHOD=AES-128'),'https://example.org/v/'));
});

test('质量标签与实际分辨率分开，蓝光声明不会冒充 4K',()=>{
    const {tab}=page();
    assert.deepEqual(Array.from(tab.getQualityTags({vod_name:'示例电影 BluRay 1080p DTS-HD'})),['BD','无损音频']);
    assert.deepEqual(Array.from(tab.getQualityTags({vod_name:'示例电影 Remux HDR 4K'})),['BDRemux','HDR','4K']);
    assert.deepEqual(Array.from(tab.getQualityTags({vod_name:'我的24K氪金神眼'})),[]);
    assert.deepEqual(Array.from(tab.getQualityTags({vod_name:'2024KBS演技大赏'})),[]);
    assert.deepEqual(Array.from(tab.getQualityTags({qualityTags:['公开授权','原始/高码率候选']})),['公开授权','原始/高码率候选']);
});

test('公开馆藏是内置默认源，可直接进入实际搜索流程',()=>{
    const {run}=page();
    assert.equal(run('API_SITES.archive.kind'),'archive');
    assert.equal(run('API_SITES.archive.optional'),undefined);
    assert.equal(run('API_SITES.archive.qualitySource'),true);
    assert.equal(run('API_SITES.loc.qualitySource'),true);
    assert.equal(run('typeof QualitySources.search'),'function');
});

test('公开目录适配器只接收明确授权并选择浏览器可播文件',async()=>{
    const {run}=page();
    run(`fetch=async(url)=>String(url).includes('/metadata/')?{ok:true,json:async()=>({metadata:{title:'Public Film',rights:'Public domain'},files:[
        {name:'film.mkv',format:'Matroska',size:'999999999'},
        {name:'film.mp4',format:'MPEG4',size:'12345'}
    ]})}:{ok:true,json:async()=>({response:{docs:[
        {identifier:'public-film',title:'Public Film',rights:'Public domain',format:['MPEG4']},
        {identifier:'copyright-film',title:'Copyright Film',rights:'All rights reserved'}
    ]}})}`);
    const results=await run("QualitySources.search('archive','Public')");
    assert.equal(results.length,1);
    assert.equal(results[0].vod_id,'public-film');
    run(`fetch=async()=>({ok:true,json:async()=>({metadata:{title:'Public Film',rights:'Public domain'},files:[
        {name:'film.mkv',format:'Matroska',size:'999999999'},
        {name:'film.mp4',format:'MPEG4',size:'12345'}
    ]})})`);
    const detail=await run("QualitySources.detail('archive','public-film')");
    assert.match(detail.episodes[0],/film\.mp4$/);
    assert.deepEqual(Array.from(detail.videoInfo.quality_tags),['公开授权','MP4 可播']);
});

test('Internet Archive 搜索会补查授权并过滤没有浏览器可播文件的条目',async()=>{
    const {tab,run}=page();
    tab.fetch=async url => {
        const id = url.split('/').pop();
        const data = url.includes('/metadata/') ? {
            metadata: {title:'Metadata Public Film', rights:id==='closed'?'All rights reserved':'Public domain'},
            files: [{name:id==='mkv-only'?'film.mkv':'film.mp4', private:id==='hidden'}]
        } : {response:{docs:['metadata-public-film','mkv-only','hidden','closed'].map(identifier=>({
            identifier, title:'Metadata Public Film'
        }))}};
        return {ok:true,json:async()=>data};
    };
    const items=await run("QualitySources.search('archive','Metadata Public Film')");
    assert.equal(items.length,1);
    assert.equal(items[0].vod_id,'metadata-public-film');
});

test('首页和播放器均不再载入已移除的专题和静态电影目录',async()=>{
    for (const page of ['index','player']) {
        const html=readFileSync(new URL('../'+page+'.html',import.meta.url),'utf8');
        assert.doesNotMatch(html,/openCinema|openOriginals|js\/(?:cinema|film-catalog)\.js/);
    }
    const {tab,run}=page();
    assert.equal(run('API_SITES.youtube'),undefined);
    assert.equal(run('QualitySources.originals'),undefined);
    tab.fetch=async()=>({ok:true,json:async()=>({response:{docs:[]}})});
    assert.equal((await tab.window.QualitySources.search('archive','4K电影')).length,0);
    assert.equal((await tab.window.QualitySources.search('youtube','4K')).length,0);
});

test('历史播放链接需对应同一个公开馆藏的原文件，不能伪造地址或复用私有文件',async()=>{
    const {tab}=page();
    const {discFile,discMetadata}=tab.window.QualitySources;
    const url='https://archive.org/download/public-film/Film%20A.mkv';
    assert.equal(discFile('other',url),null);
    assert.equal(discFile('public-film',url+'?redirect=elsewhere'),null);
    assert.equal(discFile('public-film',url.replace('Film','%2Ffilm')),null);
    const disc=discFile('public-film',url);
    const data={metadata:{rights:'Public domain'},files:[{name:'Film A.mkv',source:'original',size:'12345678',length:'4526'}]};
    tab.fetch=async()=>({ok:true,json:async()=>data});
    assert.equal((await discMetadata(disc)).duration,4526);
    data.files[0].private=true;
    await assert.rejects(discMetadata(disc));
    data.files[0].private=false;
    data.metadata.rights='All rights reserved';
    await assert.rejects(discMetadata(disc));
});

test('科普影像和动画短片仍可按来源和片名查找',async()=>{
    const {tab,run}=page();
    const space=await run("searchByAPIAndKeyWord('nasa','NASA')");
    assert.equal(space.length,11);
    assert.equal((await run("searchByAPIAndKeyWord('nasa','奥特曼')")).length,0);
    assert.equal((await run("searchByAPIAndKeyWord('nasa','月球之旅')")).length,1);
    const urls=new Set();
    for (const item of space) {
        const detail=await tab.window.QualitySources.detail('nasa', item.vod_id);
        assert.match(detail.episodes[0],/^https:\/\/assets\.science\.nasa\.gov\/content\/.*\.mp4$/);
        assert.match(detail.videoInfo.remarks,/3840×2160|4608×2592/);
        urls.add(detail.episodes[0]);
    }
    assert.equal(urls.size,space.length);
    await assert.rejects(tab.window.QualitySources.detail('nasa','unknown'));
    const doc={uuid:'aaaaaaaa-1111-1111-2222-000000000000',name:'Example Film',channel:{name:'blender_open_movies'},
        files:[{height:1080,fileUrl:'https://video.blender.org/object-storage/web_videos/example.mp4'}]};
    tab.fetch=async url=>({ok:true,json:async()=>url.includes('video-channels')?{data:[doc]}:doc});
    const items=await tab.window.QualitySources.search('blender','Example Film');
    assert.equal(items.length,1);
    const film=await tab.window.QualitySources.detail('blender',items[0].vod_id);
    assert.equal(film.episodes[0],doc.files[0].fileUrl);
    assert.equal(film.originals,undefined);
});

test('国会图书馆公开馆藏可返回站内可播的 MP4 直链',async()=>{
    const {run}=page();
    run('fetch=async(url)=>({ok:true,json:async()=>String(url).includes("/item/")?{item:{id:"https://www.loc.gov/item/2023600647/",title:"Facts About Film",date:"1948",access_restricted:false},resources:[{download_restricted:false,video_stream:"https://tile.loc.gov/streaming-services/iiif/film/default.m3u8",files:[[{download:"https://tile.loc.gov/storage-services/service/video/archive/facts.mp4",mimetype:"application/x-video",size:"390356767"},{url:"https://tile.loc.gov/storage-services/service/video/archive/facts.mp4",mimetype:"video/mp4",size:390356767},{url:"https://tile.loc.gov/storage-services/service/video/archive/facts.mov",mimetype:"video/quicktime",size:2008074761}]]}]}:{results:[{id:"https://www.loc.gov/item/2023600647/",title:"Facts About Film",date:"1948",access_restricted:false}]}})');
    const items=await run("QualitySources.search('loc','Facts About Film')");
    assert.equal(items.length,1);
    assert.equal(items[0].vod_id,'2023600647');
    const ranked=await run("searchByAPIAndKeyWord('loc','Facts About Film')");
    assert.equal(ranked.length,1);
    assert.equal(ranked[0].searchRank,0);
    const detail=await run("QualitySources.detail('loc','2023600647')");
    assert.equal(detail.episodes[0],'https://tile.loc.gov/storage-services/service/video/archive/facts.mp4');
    assert.equal(detail.videoInfo.source_code,'loc');
});

test('画质显示宽高和检测耗时，4K、8K 需要同时满足宽高条件',()=>{
    const {run}=page();
    assert.equal(run('qualityProbeLabel({width:1920,height:1080,ms:420})'),'1920×1080 · 420ms');
    assert.equal(run('qualityProbeLabel({width:3840,height:2160,ms:800})'),'3840×2160 · 4K · 800ms');
    assert.equal(run('qualityProbeLabel({width:7680,height:4320,ms:900})'),'7680×4320 · 8K · 900ms');
    assert.equal(run('qualityProbeLabel({width:1920,height:4320,ms:900})'),'1920×4320 · 900ms');
    assert.equal(run('qualityProbeLabel({width:1280,height:720,ms:180})'),'1280×720 · 180ms');
    assert.equal(run('qualityProbeLabel({width:0,height:0,ms:180})'),'分辨率未知 · 180ms');
});

test('直连失败时通过代理解码，以实际宽高纠正单档 HLS 的错误声明',async()=>{
    const {tab,run}=page();
    const events={};
    const video={
        style:{}, addEventListener(name,fn){events[name]=fn;}, removeEventListener(){}, setAttribute(){}, removeAttribute(){},
        pause(){}, load(){}, remove(){}, play(){return Promise.resolve()}
    };
    tab.document.createElement=()=>video;
    tab.document.body.append=()=>{};
    tab.performance={now:()=>0};
    tab.window.ProxyAuth={proxifyUrl:async url=>'https://tv.example/proxy/'+encodeURIComponent(url)};
    class FakeHls {
        constructor(){this.handlers={};this.levels=[];}
        on(name,callback){this.handlers[name]=callback;}
        attachMedia(){}
        loadSource(url){
            if(url.startsWith('https://media.example/')) this.handlers.error(null,{fatal:true});
            else {this.levels=[{width:1080,height:608}];this.handlers.parsed();}
        }
        startLoad(){Object.assign(video,{videoWidth:1920,videoHeight:1080});events.loadedmetadata();}
        destroy(){}
    }
    FakeHls.Events={ERROR:'error',MANIFEST_PARSED:'parsed'};
    FakeHls.isSupported=()=>true;
    tab.window.Hls=FakeHls;
    const dimensions=await run("probeDecodedResolution('https://media.example/single.m3u8',100)");
    assert.equal(dimensions.width,1920);
    assert.equal(dimensions.height,1080);
});

test('从未打开过直播的首页也会按需加载 HLS 并读取无尺寸清单的实际视频宽高',async()=>{
    const {tab,run}=page();
    const events={};
    let disposed=0;
    const video={
        addEventListener(name,fn){events[name]=fn;},removeEventListener(name){delete events[name];},
        pause(){},load(){},removeAttribute(){},play(){return Promise.resolve();}
    };
    class Hls {
        static isSupported(){return true;}
        static Events={ERROR:'error',MANIFEST_PARSED:'parsed'};
        levels=[{width:0,height:0}];
        on(name,fn){this[name]=fn;}
        attachMedia(){}
        loadSource(){this.parsed();}
        startLoad(){Object.assign(video,{videoWidth:1280,videoHeight:718});events.loadedmetadata();}
        destroy(){disposed++;}
    }
    tab.performance={now:()=>0};
    tab.document.createElement=()=>video;
    tab.document.head={append(script){tab.window.Hls=Hls;script.onload();}};
    const result=await run("probeDecodedResolution('https://media.example/single.m3u8?token=123',100)");
    assert.equal(result.width,1280);
    assert.equal(result.height,718);
    assert.equal(result.decoded,true);
    assert.equal(disposed,1);
    assert.deepEqual(Object.keys(events),[]);
});

test('复查直播信号区分可达、停更、已结束和带时间戳的更新',async()=>{
    const {tab,run}=page();
    tab.performance={now:()=>100};
    const {recheck}=run('LiveTools');
    const sample={url:'https://example.org/current.m3u8',channel:{},due:0,before:{seq:10}};
    const c=new AbortController();
    for (const [next,expected] of [
        [null,'复查失败'],[{endList:true},'已结束'],[{vod:true},'已结束'],
        [{seq:10},'未见更新'],[{seq:11},'持续更新'],[{seq:12,time:Date.now()},'更新已核时']
    ]) {
        const tools={
            readLiveManifest:async(url,timeout,signal)=>{
                assert.equal(url,sample.url);
                assert.equal(signal,c.signal);
                return next;
            },
            advances:(a,b)=>b.seq>a.seq,
            manifestClock:v=>v.time??null
        };
        assert.equal(await recheck(sample,c.signal,tools),expected);
    }
});

test('直播复查等待分片期间停止，不再请求或更新结果',async()=>{
    const {tab,run}=page();
    tab.performance={now:()=>0};
    const c=new AbortController();
    let requests=0;
    const job=run('LiveTools').recheck({due:35000},c.signal,{readLiveManifest:()=>requests++});
    c.abort();
    assert.equal(await job,undefined);
    assert.equal(requests,0);
});

test('参考节目单按绝对时间排序，拒绝错台、无时区、缺结束时间和长空档',()=>{
    const {parseSchedule,slot,beijingTime}=page().run('LiveTools');
    const data={name:'频道',epg_list:[
        {title:'下档',start_date:'2026-12-27T18:45:00Z'},
        {title:'错时区',start_date:'2026-12-27T18:01:00'},
        {title:'剧场',start_date:'2026-12-28T02:00:00+08:00'},
        {title:'下一日',start_date:'2026-12-28T18:45:00Z'},
        {title:'最后一档',start_date:'2026-12-27T19:00:00Z'}
    ]};
    assert.equal(parseSchedule(data,'错台').length,0);
    const entries=parseSchedule(data,'频道');
    assert.equal(entries.length,2);
    const at=Date.parse('2026-12-27T18:45:00Z');
    assert.equal(slot(entries,at-1).current.title,'剧场');
    assert.equal(slot(entries,at).current.title,'下档');
    assert.equal(beijingTime(at),'02:45');
    assert.equal(slot(entries,at+16*60000).current,undefined);
});

test('节目名称中的直播字样、节目单标注和信号是否推进分开判断',()=>{
    const {programKind}=page().run('LiveTools');
    assert.equal(programKind({},'直播港澳台'),'');
    assert.equal(programKind({},'【直播】体育赛事'),'节目单标注直播');
    assert.equal(programKind({},'【直播】体育赛事（重播）'),'重播');
    assert.equal(programKind({loop:true},''),'轮播');
    assert.equal(programKind({custom:true,group:'轮播频道'},''),'轮播');
    assert.equal(programKind({cztvGuide:true},'综艺(190905 第9季第2期)'),'往期节目');
    assert.equal(programKind({},'综艺(190905 第9季第2期)'),'');
});

test('直播测画质遇到已结束的 HLS 时停止，不影响同一地址的正常点播检测',async()=>{
    const {tab,run}=page();
    const events={};
    const video={
        addEventListener(name,fn){events[name]=fn;},removeEventListener(name){delete events[name];},
        pause(){},load(){},removeAttribute(){},play(){return Promise.resolve();}
    };
    class Hls {
        static isSupported(){return true;}
        static Events={ERROR:'error',MANIFEST_PARSED:'parsed',LEVEL_LOADED:'level'};
        levels=[{width:3840,height:2160}];
        on(name,fn){this[name]=fn;}
        attachMedia(){}
        loadSource(){this.parsed();}
        startLoad(){
            this.level?.(null,{details:{live:false}});
            Object.assign(video,{videoWidth:3840,videoHeight:2160,readyState:3,currentTime:0});
            events.loadeddata?.();
            video.currentTime=1;
            events.timeupdate?.();
        }
        destroy(){}
    }
    tab.performance={now:()=>0};
    tab.document.createElement=()=>video;
    tab.window.Hls=Hls;
    const probe=live=>run("probeDecodedResolution('https://media.example/end.m3u8',100,null,{sample:true,verify:true,live:"+live+"})");
    assert.equal((await probe(true)).width,0);
    assert.equal((await probe(false)).width,3840);
    assert.deepEqual(Object.keys(events),[]);
});

test('离开 4K 分类时清空试播计数，取消的任务不能写回旧结果',async()=>{
    const {tab,run}=page();
    const ids={};
    tab.document.getElementById=name=>ids[name]??={addEventListener(){}};
    tab.navigator={};
    const channel={url:'https://example.org/4k.m3u8',uhd:true};
    const tools=run('LiveTools').mount(()=>[channel],()=>channel,()=>{},()=>{},{observed(){}});
    tab.probeDecodedResolution=async (url,ms,signal,options)=>{
        assert.equal(options.live,true);
        return {playing:true,decoded:true,width:3840,height:2160};
    };
    await ids.liveMeasure.onclick();
    assert.equal(ids.liveProbeState.textContent,'实测 4K 1/1');
    tools.leaveQuality();
    assert.equal(ids.liveProbeState.textContent,'');
    const pending=ids.liveMeasure.onclick();
    tools.leaveQuality();
    await pending;
    assert.equal(ids.liveProbeState.textContent,'');
    assert.equal(ids.liveProbe.disabled,false);
});

test('IPTV-org 四个订阅只保留公开 HTTPS HLS，过滤特殊请求头并保留原名搜索',async()=>{
    const feeds=page().run('Feeds');
    const expected=['countries/cn','languages/zho','categories/news','index'];
    assert.deepEqual(Array.from(feeds.presets,p=>p.url),expected.map(p=>'https://iptv-org.github.io/iptv/'+p+'.m3u'));
    const input=[
        '#EXTM3U x-tvg-url="https://example.org/large.xml"',
        '#EXTINF:-1 tvg-id="CCTV4America.cn@SD" group-title="General",CCTV-4 America',
        'https://example.org/play.m3u8?q=2',
        '#EXTINF:-1,重复','https://example.org/play.m3u8?q=2',
        '#EXTINF:-1,特殊要求','#EXTVLCOPT:http-referrer=https://example.org','https://example.org/s.m3u8',
        '#EXTINF:-1,HTTP','http://example.org/a.m3u8',
        '#EXTINF:-1,本地','https://127.0.0.1/a.m3u8',
        '#EXTINF:-1,请求头','https://example.org/a.m3u8|Origin=example.org',
        '#EXTINF:-1,相对路径','../a.m3u8',
        '#EXTINF:-1,其他协议','https://example.org/b.mpd',
        '#EXTINF:-1 group-title="Adult",其他','https://example.org/c.m3u8',
        '#EXTINF:-1,下一台','https://example.org/d.m3u8'
    ].join('\n');
    const source=feeds.presets[0];
    const rows=feeds.playlist(input,source.url);
    assert.equal(rows.length,2);
    assert.equal(rows[0].name,'CCTV-4 中文国际（美洲）');
    assert.equal(rows[0].alias,'CCTV-4 America');
    assert.equal(rows[0].epg,'');
    assert.equal(rows[1].name,'下一台');
    assert.throws(()=>feeds.playlist('#EXTM3U\n#EXT-X-TARGETDURATION:3\nabc.ts',source.url));
    await assert.rejects(feeds.refresh(source,'{"sources":[{"url":"https://example.org/vod"}]}'),/频道订阅内容无效/);
});

test('预设列表按需读取，同一地址保留多个分组，失败的定时更新保留缓存',async()=>{
    const {tab,run}=page(), feeds=run('Feeds'), library=run('Library');
    tab.Event=Event;
    tab.AbortSignal=AbortSignal;
    tab.window.isPasswordVerified=()=>true;
    const batches=new Map(), reads=[], requests=[];
    library.get=async key=>{reads.push(key);return structuredClone(batches.get(key));};
    library.put=async (key,items)=>batches.set(key,structuredClone(items));
    tab.fetch=async url=>{requests.push(url);throw new Error('临时不可用');};
    const first={...feeds.presets[0],id:'cn',enabled:true,days:1};
    const second={...feeds.presets[1],id:'zho',enabled:true,days:0};
    const list='#EXTM3U\n#EXTINF:-1,甲\nhttps://example.org/main.m3u8';
    await feeds.refresh(first,list);
    await feeds.refresh(second,list);
    assert.equal(reads.length,0);
    assert.equal(feeds.live.length,0);
    first.updated=second.updated=1;
    await feeds.openLive();
    assert.equal(feeds.live.length,1);
    assert.deepEqual([...feeds.live[0].feedIds],['cn','zho']);
    assert.deepEqual(requests,[first.url]);
    assert.equal(first.updated,1);
    await feeds.change(first);
    assert.deepEqual([...feeds.live[0].feedIds],['zho']);
    await feeds.openLive();
    assert.equal(requests.length,1);
});

test('公开目录支持非网页线路复制，不提交给站内播放器，保留公开地址限制',()=>{
    const feeds=page().run('Feeds');
    const list=['#EXTM3U','#EXTINF:-1 group-title="Movies;Series",影视台','https://example.org/live.m3u8',
        '#EXTINF:-1 tvg-id="CCTV1.cn@SD",CCTV-1 (720p)','http://example.org/test.m3u8',
        '#EXTINF:-1,传输','rtmp://example.org/test',
        '#EXTINF:-1,外部','#EXTVLCOPT:http-referrer=https://example.org','https://example.org/m.m3u8',
        '#EXTINF:-1,推流','https://example.org/test.flv',
        '#EXTINF:-1,其他','https://example.org/d.mpd',
        '#EXTINF:-1,本地','http://192.168.0.1/p.m3u8',
        '#EXTINF:-1,恶意','javascript:alert(1)',
        '#EXTINF:-1,密钥','rtmp://user:pass@example.org/test',
        '#EXTINF:-1 group-title="Adult",其他','https://example.org/adult.m3u8'].join('\n');
    const rows=feeds.playlist(list,feeds.presets[0].url,'',true);
    assert.equal(rows.length,6);
    assert.equal(rows[0].group,'电影·剧集');
    assert.equal(rows[1].name,'CCTV-1 央视 (720p)');
    assert.equal(rows[1].playerUrl,'http://example.org/test.m3u8');
    assert.equal(rows[4].flv,true);
    assert.deepEqual(Array.from(rows.filter(c=>!c.url),c=>c.reason),['HTTP','RTMP','专用播放器','DASH']);
    assert.ok(rows.every(c=>!!c.url!==!!c.playerUrl));
    assert.doesNotMatch(feeds.toM3U(rows),/http:|rtmp:|\.mpd|referrer/);
});

test('直接打开频道目录不写入订阅，合并并发请求，过期更新失败沿用缓存',async()=>{
    const {tab,run}=page(), feeds=run('Feeds'), library=run('Library');
    const source=feeds.presets[0];
    let cache,hits=0;
    tab.AbortSignal=AbortSignal;
    tab.fetch=async()=>{ if (++hits>1) throw new Error('offline'); };
    library.readText=async()=>'#EXTM3U\n#EXTINF:-1,甲\nhttp://example.org/x.m3u8\n#EXTINF:-1,乙\nhttps://example.org/b.m3u8';
    library.get=async()=>cache;
    library.put=async(key,data)=>{cache=data;};
    const [a,b]=await Promise.all([feeds.directory(source),feeds.directory(source)]);
    assert.equal(a.items.length,2);
    assert.equal(b.items[0].name,'乙');
    assert.equal((await feeds.directory(source)).items.length,2);
    assert.equal(hits,1);
    cache.updated=1;
    assert.equal((await feeds.directory(source)).stale,true);
    assert.equal(hits,2);
    assert.equal(feeds.feeds.length,0);
    assert.throws(()=>feeds.directory({url:'https://example.org/file'}),/未知频道目录/);
});

test('HTTP 目录项保留复制地址，只生成原站 HTTPS 候选，不猜端口也不替换已有订阅',()=>{
    const feeds=page().run('Feeds');
    const text=['#EXTM3U',
        '#EXTINF:-1,一','http://media.example.org:80/channel.m3u8?sig=abc%2B12',
        '#EXTINF:-1,二','http://media.example.org:8000/channel.flv',
        '#EXTINF:-1,三','#EXTVLCOPT:http-user-agent=player','http://media.example.org/other.m3u8',
        '#EXTINF:-1,四','http://media.example.org/other.m3u8|Referer=home',
        '#EXTINF:-1,五','http://media.example.org/tv.mpd',
        '#EXTINF:-1,六','rtmp://media.example.org/test',
        '#EXTINF:-1,七','http://127.0.0.1/private',
        '#EXTINF:-1,八','http://user:pass@media.example.org/secret'].join('\n');
    const source=feeds.presets[0].url;
    const rows=feeds.playlist(text,source,'',true);
    assert.equal(rows.length,5);
    assert.equal(rows[0].playerUrl,'http://media.example.org:80/channel.m3u8?sig=abc%2B12');
    assert.equal(rows[0].httpsUrl,'https://media.example.org/channel.m3u8?sig=abc%2B12');
    assert.equal(rows[1].httpsUrl,'https://media.example.org:8000/channel.flv');
    assert.equal(rows[1].flv,true);
    assert.ok(rows.every(r=>!r.url));
    assert.ok(rows.slice(2).every(r=>!r.httpsUrl));
    assert.equal(feeds.playlist(text,source).length,0);
});

function httpsProbe() {
    const {tab,run}=page(), ids={},calls=[];
    tab.document.getElementById=id=>ids[id]??={addEventListener(){}};
    tab.performance={now:()=>10};
    tab.TextDecoder=TextDecoder;
    const channel={name:'测试',playerUrl:'http://media.example.org/live.m3u8',httpsUrl:'https://media.example.org/live.m3u8'};
    const responses=new Map([
        ['/live.m3u8','#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=123\nhd/level.m3u8'],
        ['/hd/level.m3u8','#EXTM3U\n#EXTINF:4,\nclip.ts'],
        ['/hd/clip.ts','payload']
    ]);
    tab.fetch=async(url,options)=>{
        calls.push([url,options]);
        const value=responses.get(new URL(url).pathname);
        if (value===undefined) throw new Error('unreachable');
        const response=new Response(value);
        Object.defineProperty(response,'url',{value:url});
        return response;
    };
    const tools=run('LiveTools').mount(()=>[channel],()=>channel,()=>{},()=>{},{
        parseLiveManifest:()=>({targetDuration:5}),currentWindow:()=>true
    });
    return {channel,responses,calls,tools,ids};
}

test('原站 HTTPS 清单和分片读取成功才升级，原地址可复制，跨目录复用成功结果',async()=>{
    const {channel,calls,tools}=httpsProbe();
    const other={...channel};
    await tools.checkLine(channel,new AbortController().signal);
    assert.equal(channel.url,channel.httpsUrl);
    assert.ok(channel.playerUrl.startsWith('http://'));
    assert.deepEqual(calls.map(([url])=>url),[channel.httpsUrl,'https://media.example.org/hd/level.m3u8','https://media.example.org/hd/clip.ts']);
    assert.ok(calls.every(([,options])=>options.credentials==='omit' && options.referrerPolicy==='no-referrer'));
    tools.restoreHttps(other);
    assert.equal(other.url,channel.httpsUrl);
});

test('拒绝点播、HTTP 子清单和分片、无效响应和已取消的升级',async()=>{
    for (const input of ['<html>wrong</html>','#EXTM3U\n#EXT-X-ENDLIST\n#EXTINF:4,\nclip.ts',
        '#EXTM3U\n#EXTINF:4,\nhttp://media.example.org/clip.ts',
        '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nhttp://media.example.org/live.m3u8',
        '#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="http://media.example.org/key"\n#EXTINF:4,\nclip.ts']) {
        const {channel,responses,calls,tools}=httpsProbe();
        responses.set('/live.m3u8',input);
        await assert.rejects(tools.checkLine(channel,new AbortController().signal));
        assert.equal(channel.url,undefined);
        assert.equal(calls.length,1);
    }
    const {channel,responses,tools}=httpsProbe();
    responses.set('/hd/clip.ts','');
    await assert.rejects(tools.checkLine(channel,new AbortController().signal));
    assert.equal(channel.url,undefined);
    responses.set('/hd/clip.ts','data');
    const cancel=new AbortController();
    const pending=tools.checkLine(channel,cancel.signal);
    cancel.abort();
    await pending;
    assert.equal(channel.url,undefined);
});

test('直播批量检测同时测试 HTTP 候选的 HTTPS 地址，成功的 FLV 可直接播放',async()=>{
    const {channel,responses,calls,ids}=httpsProbe();
    Object.assign(channel,{flv:true,httpsUrl:'https://media.example.org/live.flv',playerUrl:'http://media.example.org/live.flv'});
    responses.set('/live.flv','FLVvideo');
    await ids.liveProbe.onclick();
    assert.equal(channel.url,channel.httpsUrl);
    assert.equal(calls[0][0],channel.httpsUrl);
    assert.equal(ids.liveProbeState.textContent,'1/1 可达');
});

test('仅手动 HTTP 试播可取原始清单和分片，不会放宽通用校验或写入 HTTPS 缓存',async()=>{
    const {channel,calls,tools,responses}=httpsProbe();
    const raw={...channel,url:channel.playerUrl,directHttp:true,httpsUrl:undefined};
    const check=c=>tools.checkLine(c,new AbortController().signal);
    await assert.rejects(check({...raw,directHttp:false}));
    assert.equal(calls.length,0);
    await check(raw);
    assert.deepEqual(calls.map(([url])=>url),[channel.playerUrl,'http://media.example.org/hd/level.m3u8','http://media.example.org/hd/clip.ts']);
    assert.ok(calls.every(([,options])=>options.credentials==='omit' && options.referrerPolicy==='no-referrer'));
    tools.restoreHttps(channel);
    assert.equal(channel.url,undefined);
    for (const bad of ['http://localhost/a','http://127.0.0.1/x','http://192.168.1.2/a','http://x:y@media.example.org/a','file:///tmp/a']) {
        calls.length=0;
        responses.set('/live.m3u8','#EXTM3U\n#EXTINF:5,\n'+bad);
        await assert.rejects(check(raw));
        assert.equal(calls.length,1);
    }
});
