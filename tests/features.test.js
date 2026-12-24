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
    for (const name of ['config','film-catalog','quality-sources','library','feeds','live-tools','search','watch-tools','offline','quality','manager']) {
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
    assert.equal(health.paused('bad'),false);
    run("localStorage.setItem('pauseBadSources','true')");
    assert.equal(health.paused('bad'),true);
    assert.equal(health.health.bad.until-health.health.bad.at,1800000);
    health.record('bad',true,10);
    assert.equal(health.paused('bad'),false);
    assert.equal(health.health.bad.fail,0);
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

test('蓝光 M2TS 与在线播放版分开，原文件消失时不展示失效入口',async()=>{
    const {tab,run}=page();
    const files=[{name:'NightOfTheLivingDead.m2ts',size:'17487126528',source:'original'},
        {name:'film.mp4',size:'50000'}];
    tab.fetch=async()=>({ok:true,json:async()=>({metadata:{title:'Night of the Living Dead', rights:'Public Domain'},files})});
    const items=await run("searchByAPIAndKeyWord('archive','活死人之夜')");
    assert.equal(items[0].vod_id,'Night.Of.The.Living.Dead_1080p');
    const get=()=>run("QualitySources.detail('archive','Night.Of.The.Living.Dead_1080p')");
    const detail=await get();
    assert.match(detail.episodes[0],/film\.mp4$/);
    assert.match(detail.originals[0].url,/\.m2ts$/);
    const {discFile} = tab.window.QualitySources;
    const original = detail.originals[0].url;
    assert.equal(discFile(items[0].vod_id, original).resolution,'1920×1080');
    assert.equal(discFile('other', original),null);
    assert.equal(discFile(items[0].vod_id, original+'?redirect=elsewhere'),null);
    assert.equal(discFile(items[0].vod_id, detail.episodes[0]),null);
    files[0].size = '2';
    assert.equal((await get()).originals.length,0);
    files[0].size = '17487126528';
    files[0].private=true;
    assert.equal((await get()).originals.length,0);
});

test('电影片库按片名和年份合并各版本，4K 与无损音轨检索只返回对应长片',async()=>{
    const {tab,run}=page();
    const catalog=tab.window.QualitySources.originals();
    const all=catalog.filter(f=>f.group==='全部');
    const blu=catalog.filter(f=>f.group==='蓝光');
    const versions=rows=>rows.flatMap(f=>[f,...f.variants]);
    const ids=rows=>new Set(versions(rows).map(v=>v.id));
    assert.equal(all.length,104);
    assert.equal(new Set(all.map(f=>f.name+f.year)).size,all.length);
    assert.equal(ids(all).size,112);
    assert.ok(versions(all).every(f=>['archive','youtube'].includes(f.source) && Number(f.files.match(/(\d+) 分钟/)[1])>=60));
    assert.equal(blu.length,35);
    assert.equal(blu.filter(f=>versions([f]).some(v=>v.lossless)).length,22);
    const lossless=await run("searchByAPIAndKeyWord('archive','蓝光无损')");
    assert.deepEqual(new Set(lossless.map(f=>f.vod_id)),new Set(versions(blu).filter(v=>v.lossless).map(v=>v.id)));
    const narrow=catalog.filter(f=>f.group==='2160p');
    assert.equal(narrow.length,36);
    assert.ok(narrow.every(f=>parseInt(f.files,10)<3840 && f.files.includes('×2160')));
    const uhd=catalog.filter(f=>f.group==='4K');
    assert.equal(uhd.length,45);
    assert.ok(versions(uhd).every(f=>parseInt(f.files,10)>=3840));
    assert.equal(versions(uhd).filter(f=>f.lossless && f.files.startsWith('3840×2160')).length,8);
    const found=[...await run("searchByAPIAndKeyWord('archive','4K电影')"),
        ...await run("searchByAPIAndKeyWord('youtube','4K电影')")];
    assert.deepEqual(ids(uhd),new Set(found.map(f=>f.vod_id)));
    assert.equal(catalog.filter(f=>f.group==='短片').length,5);
    assert.equal(catalog.filter(f=>f.group==='原始文件').length,2);
    assert.ok(!catalog.some(f=>f.source==='nasa'));
    for (const source of ['nasa','blender']) {
        for (const term of ['4K','4K电影','4k超高清','蓝光无损']) {
            assert.equal((await run("searchByAPIAndKeyWord('"+source+"','"+term+"')")).length,0);
        }
    }
});

test('精选电影可离线按片名搜索，备用线路不重复计数，嵌入页不充当直链或蓝光',async()=>{
    const {tab,run}=page();
    const sources=tab.window.QualitySources;
    const all=sources.originals().filter(v=>v.group==='全部');
    const titles=['抓娃娃','好东西','飞驰人生2','火锅艺术家','龙骨遗冢','生还','洛桑的家事','缉毒使命','时间旅馆','梁祝传说','黑金村传说','冰雪猴',
        '战无不胜','斩毒行动','断魂剑','八面埋伏','雷霆营救','一起过家家','绝命狙击','狙击精英之纳米危机','铁血女枪手','关中诡事之雾隐藏棺','除恶：飞车党',
        '蛛仙','紧箍咒之不法山','猎魔行动','破毒行动','千鹤先生','双塔英雄','血战到底','狼蛇行动','碟仙怪谈','楚幽秘境','夺命狙击3破晓','狙击英雄','奇门暗刃','蓬莱龙棺之徐福宝藏','重装机甲4巨兽来袭','狄仁杰之飞头罗刹','楼兰传说：幽灵军队','狄仁杰之迷雾神都','狄仁杰：长安变','有匪·破雪斩','白发魔女传','九叔归来2','伏虎武松','狄仁杰之夺魂梦魇'];
    assert.deepEqual(Array.from(all.slice(0,titles.length),v=>v.name),titles);
    const ids=new Set();
    for (const name of titles) {
        const hits=await tab.searchByAPIAndKeyWord('youtube',name);
        assert.equal(hits.length,1);
        const [hit]=hits;
        assert.equal(hit.searchRank,0);
        assert.equal(hit.source_code,'youtube');
        const detail=await sources.detail('youtube',hit.vod_id);
        assert.equal(detail.episodes.length,0);
        assert.equal(detail.embed.name,name);
        assert.equal(detail.embed.resolution,hit.qualityTags[0]);
        for (const v of [detail.embed,detail.embed.backup].filter(Boolean)) {
            assert.match(v.id,/^[\w-]{11}$/);
            ids.add(v.id);
        }
    }
    assert.equal(ids.size,titles.length+1);
    for (const word of ['蓝光','蓝光无损','奥特曼','飞驰人生3']) {
        assert.equal((await sources.search('youtube',word)).length,0);
    }
    assert.equal((await sources.search('youtube','2160p'))[0].vod_name,'抓娃娃');
    assert.equal((await sources.search('youtube','4K')).length,30);
    for (const id of ['https://example.org','qE6wok22soI?url=x','unknown']) {
        assert.equal(sources.youtubeFilm(id),undefined);
        await assert.rejects(sources.detail('youtube',id),/片库/);
    }
});

test('科普影像和动画短片仍可按来源和片名查找',async()=>{
    const {tab,run}=page();
    const space=await run("searchByAPIAndKeyWord('nasa','NASA')");
    assert.equal(space.length,11);
    assert.equal((await run("searchByAPIAndKeyWord('nasa','奥特曼')")).length,0);
    assert.equal((await run("searchByAPIAndKeyWord('nasa','月球之旅')")).length,1);
    const bunny=(await run("searchByAPIAndKeyWord('blender','4K短片')")).find(f=>f.vod_name.includes('大雄兔'));
    assert.ok(bunny);
    const urls=new Set();
    for (const item of space) {
        const detail=await tab.window.QualitySources.detail('nasa', item.vod_id);
        assert.match(detail.episodes[0],/^https:\/\/assets\.science\.nasa\.gov\/content\/.*\.mp4$/);
        assert.match(detail.videoInfo.remarks,/3840×2160|4608×2592/);
        urls.add(detail.episodes[0]);
    }
    assert.equal(urls.size,space.length);
    await assert.rejects(tab.window.QualitySources.detail('nasa','unknown'));
    tab.fetch=async()=>({ok:true,json:async()=>({
        uuid:bunny.vod_id,channel:{name:'blender_open_movies'},
        files:[{height:1080,fileUrl:'https://video.blender.org/object-storage/web_videos/bunny.mp4'}]
    })});
    const film=await tab.window.QualitySources.detail('blender',bunny.vod_id);
    assert.match(film.alternate.url,/BigBuckBunny4k60fps\.mp4$/);
    assert.notEqual(film.alternate.url,film.episodes[0]);
});

test('电影详情核对原文件和授权，兼容版必须是同名同片长的副本',async()=>{
    const {tab,run}=page();
    const film=run('FilmCatalog.features[0]');
    const original={name:film.file,source:'original',size:String(film.size)};
    const copy={name:film.file.replace(/\.mp4$/,'.ia.mp4'),height:720,length:film.duration};
    const data={metadata:{rights:'Public Domain'},server:'ia801009.us.archive.org',dir:'/25/items/'+film.id,
        files:[{name:'trailer.mp4'},original,copy]};
    tab.fetch=async()=>({ok:true,json:async()=>data});
    const get=()=>tab.window.QualitySources.detail('archive',film.id);
    const detail=await get();
    assert.equal(detail.alternate.url,'https://'+data.server+data.dir+'/'+encodeURIComponent(film.file));
    assert.match(detail.episodes[0],/\.ia\.mp4$/);
    copy.length=60;
    data.server='unknown.example.org';
    const changed=await get();
    assert.equal(changed.alternate,undefined);
    assert.equal(changed.episodes[0],'https://archive.org/download/'+film.id+'/'+encodeURIComponent(film.file));
    original.private=true;
    await assert.rejects(get(),/文件已变更/);
    original.private=false;
    original.size='1';
    await assert.rejects(get(),/文件已变更/);
    data.metadata.rights='';
    await assert.rejects(get(),/授权/);
});

test('4K 蓝光原文件保留 HEVC 编码信息，兼容版走普通播放',async()=>{
    const {tab,run}=page();
    const film=run('FilmCatalog.discs.find(f=>f.hevc)');
    const files=[{name:film.file,source:'original',size:film.size},{name:'film.mp4'}];
    tab.fetch=async()=>({ok:true,json:async()=>({metadata:{rights:'Public domain'},files})});
    const {detail,discFile}=tab.window.QualitySources;
    const movie=await detail('archive',film.id);
    assert.equal(discFile(film.id,movie.originals[0].url).hevc,true);
    assert.equal(discFile(film.id,movie.episodes[0]),null);
    assert.match(movie.videoInfo.remarks,/3840×2160/);
});

test('Blender 用中文片名找到原盘，不把 ISO 和 FLAC 当成剧集',async()=>{
    const {tab,run}=page();
    const [film]=await run("searchByAPIAndKeyWord('blender','辛特尔')");
    assert.equal(film.source_code,'blender');
    assert.equal((await run("searchByAPIAndKeyWord('blender','奥特曼')")).length,0);
    tab.fetch=async()=>({ok:true,json:async()=>({
        uuid:film.vod_id,channel:{name:'blender_open_movies'},
        files:[{height:720,fileUrl:'https://video.blender.org/object-storage/web_videos/sintel.mp4'},
            {height:2160,fileUrl:'https://external.example.org/fake.mp4'}]
    })});
    const detail=await tab.window.QualitySources.detail('blender', film.vod_id);
    assert.equal(detail.episodes.length,1);
    assert.match(detail.episodes[0],/sintel\.mp4$/);
    assert.ok(detail.originals.some(f=>f.url.endsWith('.iso')));
    assert.ok(detail.originals.some(f=>f.url.endsWith('.flac')));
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
