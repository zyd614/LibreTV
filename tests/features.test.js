import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function page() {
    const store = new Map([['viewingHistory','[]']]);
    const tab = vm.createContext({
        URL, URLSearchParams, window: {}, console, Date,
        document: { body:{ classList:{toggle() {}} }, getElementById: () => ({ addEventListener() {}, value:'', querySelectorAll:()=>[] }),
            addEventListener() {}, dispatchEvent() {} },
        localStorage: { getItem:key=>store.get(key)??null, setItem:(key,v)=>store.set(key,v) },
        Hls:{ DefaultConfig:{ loader:class {} } }
    });
    for (const name of ['config','quality-sources','library','feeds','live-tools','search','watch-tools','offline']) {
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
    assert.deepEqual(Array.from(tab.getQualityTags({qualityTags:['公开授权','原始/高码率候选']})),['公开授权','原始/高码率候选']);
});

test('公开高质量目录是可选源，不会改变默认源集合',()=>{
    const {run}=page();
    assert.equal(run('API_SITES.archive.kind'),'archive');
    assert.equal(run('API_SITES.archive.optional'),true);
    assert.equal(run('typeof QualitySources.search'),'function');
});

test('公开目录适配器只接收明确授权并选择浏览器可播文件',async()=>{
    const {run}=page();
    run(`fetch=async()=>({ok:true,json:async()=>({response:{docs:[
        {identifier:'public-film',title:'Public Film',rights:'Public domain',format:['MPEG4']},
        {identifier:'copyright-film',title:'Copyright Film',rights:'All rights reserved'}
    ]}})})`);
    const results=await run("QualitySources.search('Public')");
    assert.equal(results.length,1);
    assert.equal(results[0].vod_id,'public-film');
    run(`fetch=async()=>({ok:true,json:async()=>({metadata:{title:'Public Film',rights:'Public domain'},files:[
        {name:'film.mkv',format:'Matroska',size:'999999999'},
        {name:'film.mp4',format:'MPEG4',size:'12345'}
    ]})})`);
    const detail=await run("QualitySources.detail('public-film')");
    assert.match(detail.episodes[0],/film\.mp4$/);
    assert.deepEqual(Array.from(detail.videoInfo.quality_tags),['公开授权','原始/高码率候选']);
});
