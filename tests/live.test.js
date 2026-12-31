import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const script = readFileSync(new URL('../js/live.js', import.meta.url), 'utf8');
const decodedVideoSize=vm.runInNewContext(readFileSync(new URL('../js/quality.js',import.meta.url),'utf8')+'\ndecodedVideoSize');

// 只挂载频道目录，无需网络、密码或播放器。
function channelList(saved, playback = {}) {
    class Element {
        constructor(tag) {
            this.tag = tag;
            this.children = [];
            this.dataset = {};
            this.value = '';
        }
        get childElementCount() { return this.children.length; }
        append(...items) { this.children.push(...items); }
        replaceChildren() { this.children = []; }
        setAttribute(key, value) { this[key] = value; }
        removeAttribute(key) { delete this[key]; }
        addEventListener(type, listener) {
            this.listeners ??= {};
            (this.listeners[type] ??= []).push(listener);
        }
        dispatchEvent(event) {
            for (const listener of this.listeners?.[event.type] || []) listener(event);
        }
        showModal() { this.open=true; }
    }
    const ids = {};
    const document = {
        getElementById: id => ids[id] ??= new Element(),
        createElement: tag => new Element(tag),
        addEventListener() {}
    };
    const storage = new Map([['liveDirectOnly', saved]]);
    const localStorage = { getItem: key => storage.get(key) ?? null, setItem: (k, v) => storage.set(k, v) };
    const context={ document, localStorage, decodedVideoSize, window: { addEventListener() {},ensurePasswordProtection() {} }, ...playback };
    vm.runInNewContext(script, context);
    const select = group => {
        const tab=ids.liveGroups.children.find(tab=>tab.textContent===group);
        if (tab) tab.onclick();
        else {
            ids.liveSearch.value=group;
            ids.liveSearch.oninput();
        }
        // 含官网入口的列表超过 200 个频道时，滚动读取其余虚拟行。
        if (ids.liveList.dataset.windowed==='true') {
            const rows=new Map();
            const total=parseInt(ids.liveCount.textContent,10);
            for (let i=0;i<total;i+=40) {
                ids.liveList.scrollTop=i*46;
                ids.liveList.onscroll();
                for (const row of ids.liveList.children) rows.set(row.className==='live-http'?row.children[0].children[0].textContent:row.children[0].textContent,row);
            }
            assert.equal(rows.size,total);
            return [...rows.values()];
        }
        return ids.liveList.children;
    };
    return { ids, select, storage, open:context.window.LiveTV?.open };
}

test('卫视分类区分站内播放和央视频，地方频道保持独立', () => {
    const { select } = channelList('false');
    const all = select('全部').map(row => row.dataset.name);
    assert.equal(new Set(all).size, all.length);
    const stations = select('卫视');
    assert.ok(stations.length >= 26);
    assert.ok(stations.every(row => all.includes(row.dataset.name)));
    const station = name => stations.find(row => row.dataset.name === name);
    assert.equal(station('浙江卫视').tag, 'button');
    assert.equal(station('东方卫视').tag, 'button');
    assert.equal(station('安徽卫视').tag,'a');
    const first=select('央视').find(row=>row.dataset.name==='CCTV-1 综合');
    assert.equal(first.tag,'a');
    assert.equal(first.href,'https://tv.cctv.com/live/cctv1/');
    assert.equal(first.channel.url,null);
    for (const local of ['广州综合','江宁综合','吉林乡村','萧山综合','长春综合']) {
        assert.equal(select('地方').find(row=>row.dataset.name===local).tag,'button');
    }
    assert.ok(!all.includes('浙江国际') && !all.includes('台视新闻'));
    assert.equal(select('央视').find(row=>row.dataset.name==='CCTV-4 中文国际（美洲）').tag,'button');
    assert.equal(station('大湾区卫视').tag,'button');
    assert.equal(select('地方').find(row=>row.dataset.name==='白城新闻综合').tag,'button');
    assert.equal(station('湖南卫视').href, 'https://www.yangshipin.cn/tv/home?pid=600002475');
    assert.equal(station('江苏卫视').href, 'https://www.yangshipin.cn/tv/home?pid=600002521');
    assert.equal(station('北京卫视').href, 'https://www.yangshipin.cn/tv/home?pid=600002309');
    assert.ok(select('地方').every(row => !station(row.dataset.name)));
});

test('花垣综合直连只在地方台展示，不能以 CCTV-1 名称出现在站内播放列表',()=>{
    const {select}=channelList();
    const url='https://liveplay-srs.voc.com.cn/hls/tv/134_180adf.m3u8';
    const list=select('全部').filter(row=>row.channel.url===url);
    assert.equal(list.length,1);
    assert.equal(list[0].dataset.name,'花垣综合');
    assert.equal(list[0].channel.group,'地方');
    assert.ok(select('央视').every(row=>row.channel.url!==url && row.dataset.name!=='CCTV-1 综合'));
    assert.ok(select('央视').some(row=>row.dataset.name==='CCTV-10 科教' && row.tag==='button'));
});

test('按名称搜索卫视，切换分类时清空关键词', () => {
    const { ids, select } = channelList('false');
    select('卫视');
    ids.liveSearch.value = ' 湖南 ';
    ids.liveSearch.oninput();
    assert.ok(ids.liveList.children.some(row=>row.dataset.name==='湖南卫视'));
    ids.liveSearch.value = '不存在的频道';
    ids.liveSearch.oninput();
    assert.equal(ids.liveEmpty.hidden, false);
    assert.ok(select('央视').length > 0);
    assert.equal(ids.liveEmpty.hidden, true);
    assert.equal(ids.liveSearch.value, '');
});

test('输入法选定一个字就搜索全部频道，末尾没有普通 input 也能更新', () => {
    const {ids,select}=channelList('true');
    const original=select('海外').map(r=>r.channel.name);
    const input=ids.liveSearch;
    input.value='zhe';
    input.oninput({isComposing:true,data:'zhe'});
    assert.deepEqual(ids.liveList.children.map(r=>r.channel.name),original);
    input.value='浙';
    input.dispatchEvent({type:'compositionend',data:'浙'});
    const first=ids.liveList.children[0];
    assert.equal(first.channel.name,'浙江卫视');
    assert.equal(ids.liveDirectOnly.checked,false);
    input.oninput({isComposing:false,data:'浙'});
    assert.equal(ids.liveList.children[0],first);
    input.value='';
    input.oninput();
    assert.equal(ids.liveDirectOnly.checked,true);
    assert.deepEqual(ids.liveList.children.map(r=>r.channel.name),original);
});

test('单个汉字立即匹配，目录迟到不按临时拼音刷新，退格到单字仍有结果',async()=>{
    let finish;
    const Feeds={live:[],presets:[{name:'中国频道'}],directory:()=>new Promise(resolve=>{finish=resolve;})};
    const {ids,select}=channelList('true',{Feeds});
    select('央视');
    const input=ids.liveSearch;
    input.value='湖';
    const loading=input.oninput({isComposing:true,data:'湖'});
    assert.ok(ids.liveList.children.some(r=>r.channel.name==='湖南卫视'));
    input.value='湖nan';
    input.oninput({isComposing:true,data:'nan'});
    const other={name:'湖畔频道',url:'https://example.org/lake.m3u8'};
    finish({items:[other]});
    await loading;
    assert.ok(ids.liveList.children.some(r=>r.channel===other));
    input.value='湖南';
    input.dispatchEvent({type:'compositionend',data:'南'});
    assert.ok(ids.liveList.children.length && ids.liveList.children.every(r=>r.channel.name.includes('湖南')));
    input.value='湖';
    input.oninput({inputType:'deleteContentBackward'});
    assert.ok(ids.liveList.children.some(r=>r.channel===other));
});

test('按台号检索兼容中文和全角写法，数字不误中清晰度、后台编号或其他台号',()=>{
    const live=['CCTV-1 央视 (720p)','CCTV-10 科教 (1080p)','CCTV-4K HD (1080p)',
        '影视台 (1080p) [Not 24/7]','F1 频道','F10 频道','中央一套'].map((name,i)=>({
        name, url:'https://example.org/'+i+'.m3u8',tvg:'channel1.cn',group:'综合'
    }));
    const {select}=channelList('true',{Feeds:{live}});
    const names=term=>select(term).map(r=>r.channel.name);
    const first=['CCTV-1 央视 (720p)','中央一套','CCTV-1 综合'];
    for (const term of ['央视一套','cctv1','ＣＣＴＶ－１','中央电视台第1台','央1','中央一台']) {
        assert.deepEqual(names(term),first);
    }
    const one=names('1');
    assert.deepEqual(one.slice(0,3),first);
    assert.ok(one.includes('F1 频道'));
    assert.ok(one.every(n=>!n.includes('1080p') && !n.includes('10')));
    assert.ok(!names('F1').includes('F10 频道'));
    assert.ok(!names('4').includes(live[2].name));
    assert.ok(!names('7').includes(live[3].name));
    assert.ok(names('CCTV-4K').includes(live[2].name));
    assert.deepEqual(names('央视十三套'),['CCTV-13 新闻']);
    assert.deepEqual(names('央视新闻'),['CCTV-13 新闻']);
});

test('普通体育台和体育赛事台独立匹配，台名优先于分类，重复播放地址只显示一次',()=>{
    const url='https://example.org/sport.m3u8';
    const plus={name:'CCTV-5+ 体育赛事 (1080p)',tvg:'CCTV5Plus.cn@HD',url};
    const live=[plus,{...plus},{name:'海岛风景',group:'测试台',url:url+'?2'},
        {name:'本地测试台',url:url+'?3'},{name:'测试台二',url:url+'?4'},{name:'测试台',url:url+'?5'}];
    const {select}=channelList('true',{Feeds:{live}});
    const names=term=>select(term).map(r=>r.channel.name);
    assert.deepEqual(names('央视五套'),['CCTV-5 体育']);
    assert.deepEqual(names('CCTV-5+'),[plus.name,'CCTV-5+ 体育赛事']);
    assert.deepEqual(names('央视5＋'),names('cctv 5 plus'));
    assert.deepEqual(names('测试台'),['测试台','测试台二','本地测试台','海岛风景']);
});

test('默认只列出可站内播放的频道，取消筛选可查看官方入口', () => {
    const { ids, select, storage } = channelList();
    const direct = select('全部');
    assert.ok(direct.every(row => row.tag === 'button'));
    const stations = select('卫视').map(row => row.dataset.name);
    assert.ok(stations.includes('贵州卫视') && stations.includes('广东卫视'));
    ids.liveSearch.value = '湖南卫视';
    ids.liveSearch.oninput();
    assert.equal(ids.liveList.children[0].tag, 'a');
    ids.liveDirectOnly.checked=true;
    ids.liveDirectOnly.onchange();
    assert.equal(ids.liveList.childElementCount,0);
    assert.match(ids.liveEmpty.textContent,/仅站内/);
    ids.liveSearch.value='';
    ids.liveSearch.oninput();
    assert.equal(ids.liveDirectOnly.checked,true);
    ids.liveDirectOnly.checked = false;
    ids.liveDirectOnly.onchange();
    assert.equal(storage.get('liveDirectOnly'), 'false');
    assert.ok(ids.liveList.children.some(row=>row.tag==='a'));
    assert.ok(select('全部').length > direct.length);
});

test('海外直播支持分类和 4K 筛选，频道不会在全部列表中重复', () => {
    const { select } = channelList();
    const all = select('全部').map(row => row.dataset.name);
    const world = select('海外').map(row => row.dataset.name);
    assert.ok(world.length >= 130 && world.every(name => all.includes(name)));
    assert.ok(all.length >= 161);
    for (const [group,name] of [['电影','ANTENNA 华语电影'],['新闻','BBC News 英国'],['体育','FIFA+ 女足'],['纪录','Discovering China 探索中国']]) {
        const row=select(group).find(row => row.dataset.name === name);
        assert.ok(world.includes(name));
        assert.equal(row.tag,'button');
        assert.match(row.channel.url,/^https:\/\//);
    }
    assert.ok(world.includes('TV Brasil Internacional 巴西国际'));
    assert.ok(world.includes('France 24 英语') && world.includes('France 24 法语'));
    for (const name of ['NHK WORLD-JAPAN 日本国际','Eurovision Sport 欧洲体育','Sky News 英国','CGTN 俄语','RTVE 24 Horas 西班牙新闻','RTVE 24 Horas 加泰罗尼亚']) {
        assert.ok(world.includes(name));
    }
    assert.ok(world.every(name => select('全部').find(row => row.dataset.name === name)?.tag === 'button'));
    for (const [group, name] of [['体育', 'FIFA+ 足球'], ['电影', 'MovieSphere 电影'], ['音乐', 'Vevo Pop 流行'], ['4K', 'Clarity 4K 自然']]) {
        assert.ok(world.includes(name) && select(group).some(row => row.dataset.name === name));
    }
    assert.ok(select('4K').some(row => row.dataset.name === '贵州卫视'));
    assert.ok(!select('4K').some(row => row.dataset.name === '河北卫视'));
    assert.equal(new Set(all).size, all.length);
});

test('开播即移除提示，清单复检完成后只更新频道列表', async () => {
    let resume, sequence = 10;
    const { ids, select } = channelList(undefined, {
        detectMediaType: () => 'm3u8', loadHlsLibrary: async () => null,
        bindVideoQuality() {}, clearTimeout() {},
        setTimeout(fn, ms) { if (ms === 6000) resume = fn; },
        fetch: async () => ({ ok:true, text: async () => '#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:' + sequence++ + '\nsegment.ts' })
    });
    const video = ids.liveVideo;
    Object.assign(video, { pause() {}, load() {}, canPlayType: () => 'maybe', play: async () => {} });
    const row = select('海外').find(row => row.dataset.name === 'France 24 法语');
    await row.onclick();
    assert.equal(ids.liveNotice.hidden, false);
    video.onplaying();
    assert.equal(ids.liveNotice.hidden, true);
    resume();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(row.channel.liveState, 'live');
    assert.equal(ids.liveNotice.hidden, true);
    assert.equal(ids.liveMessage.textContent, '');
});

test('浙江卫视拒绝过期节目时间、过期分片和无法确认时间的清单', async () => {
    const old=Date.now()-86400000;
    for (const segment of [
        '#EXT-X-PROGRAM-DATE-TIME:2025-12-30T11:12:11+0800\n#EXTINF:8,\nsegment.ts',
        'video/'+old+'.ts?token=1', 'unknown.ts'
    ]) {
        const {ids,select}=channelList(undefined,{
            detectMediaType:()=> 'm3u8',clearTimeout(){},setTimeout(){},
            fetch:async()=>({ok:true,text:async()=> '#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:10\n'+segment})
        });
        Object.assign(ids.liveVideo,{pause(){},load(){}});
        const row=select('卫视').find(r=>r.dataset.name==='浙江卫视');
        await row.onclick();
        assert.equal(row.channel.liveState,'stale');
        assert.ok(!ids.liveVideo.src);
        assert.equal(ids.liveNotice.hidden,false);
        assert.match(ids.liveMessage.textContent,/当前时段/);
    }
});

test('浙江卫视分片时间有效，清单序号向前更新才显示直播中', async () => {
    for (const step of [1,0,-1]) {
        let resume, sequence=100,clock=Date.now()-16000;
        const {ids,select}=channelList(undefined,{
            detectMediaType:()=> 'm3u8',loadHlsLibrary:async()=>null,bindVideoQuality(){},clearTimeout(){},
            setTimeout(fn,ms){ if(ms===12000) resume=fn; },
            fetch:async()=>({ok:true,text:async()=> '#EXTM3U\n#EXT-X-TARGETDURATION:8\n#EXT-X-MEDIA-SEQUENCE:'+
                (sequence+=step)+'\nvideo/'+(clock+=8000)+'.ts'})
        });
        const video=ids.liveVideo;
        Object.assign(video,{pause(){},load(){},canPlayType:()=> 'maybe',play:async()=>{}});
        const row=select('卫视').find(r=>r.dataset.name==='浙江卫视');
        await row.onclick();
        assert.equal(video.src,'https://ali-xwl.cztv.com/live/channel011080Plxw.m3u8');
        video.onplaying();
        resume();
        await new Promise(resolve=>setImmediate(resolve));
        assert.equal(row.channel.liveState,step>0?'live':'stale');
        assert.equal(ids.liveNotice.hidden,true);
    }
});

function liveSession(manifests) {
    let requests=0;
    const timers=new Map();
    const {ids,select}=channelList(undefined,{
        detectMediaType:()=> 'm3u8',loadHlsLibrary:async()=>null,bindVideoQuality(){},
        clearTimeout(id){timers.delete(id);},
        setTimeout(fn,ms){timers.set(ms,fn);return ms;},
        fetch:async()=>({ok:true,text:async()=>manifests[requests++]})
    });
    const video=ids.liveVideo;
    Object.assign(video,{pause(){this.paused=true;},load(){},canPlayType:()=> 'maybe',
        play:async()=>{video.paused=false;},currentTime:2,readyState:3,seekable:{length:1,start:()=>0,end:()=>50}});
    const station=select('卫视').find(r=>r.dataset.name==='浙江卫视');
    return {ids,select,station,video,timers,readCount:()=>requests,async tick(ms){
        const fn=timers.get(ms);
        assert.equal(typeof fn,'function','缺少计时器 '+ms);
        timers.delete(ms);
        await fn();
    }};
}

function timedSegment(seq,clock) {
    return '#EXTM3U\n#EXT-X-TARGETDURATION:8\n#EXT-X-MEDIA-SEQUENCE:'+seq+'\nvideo/'+clock+'.ts';
}

test('直播中持续复查，时间停滞时撤销标记，恢复后不遮挡画面',async()=>{
    const start=Date.now()-24000;
    const t=liveSession([timedSegment(100,start),timedSegment(101,start+8000),
        timedSegment(102,start+8000),timedSegment(103,start+16000)]);
    await t.station.onclick();
    t.video.onplaying();
    await t.tick(12000);
    assert.equal(t.station.channel.liveState,'live');
    await t.tick(20000);
    assert.equal(t.station.channel.liveState,'stale');
    assert.equal(t.ids.liveNotice.hidden,true);
    await t.tick(12000);
    assert.equal(t.station.channel.liveState,'live');
    assert.equal(t.ids.liveNotice.hidden,true);
    assert.equal(t.ids.liveCatchUp.hidden,false);
    t.ids.liveCatchUp.onclick();
    assert.equal(t.video.currentTime,48);
});

test('切台清除旧直播标记及计时器，外链不打断当前画面',async()=>{
    const t=liveSession([timedSegment(100,Date.now()-16000),timedSegment(101,Date.now()-8000),
        '#EXTM3U\n#EXT-X-PLAYLIST-TYPE:VOD\nmovie.ts']);
    await t.station.onclick();
    t.video.onplaying();
    await t.tick(12000);
    t.ids.liveDirectOnly.checked=false;
    const stations=t.select('卫视');
    assert.equal(stations.find(row=>row.dataset.name==='湖南卫视').onclick,undefined);
    await stations.find(row=>row.dataset.name==='广东卫视').onclick();
    assert.equal(t.timers.has(20000),false);
    assert.equal(t.station.channel.liveState,'unknown');
    assert.equal(t.ids.liveNotice.hidden,false);
    assert.match(t.ids.liveMessage.textContent,/点播清单/);
});

test('河北卫视使用正播线路，保留原收藏，失败切换同台备用且不循环',async()=>{
    const t=liveSession([timedSegment(1,Date.now()),timedSegment(2,Date.now())]);
    const row=t.select('卫视').find(r=>r.dataset.name==='河北卫视');
    assert.ok(row.channel.url.includes('weishi_tingyun'));
    assert.equal(row.channel.favoriteId,row.channel.url);
    assert.notEqual(row.channel.fallback,row.channel.url);
    await row.onclick();
    assert.equal(t.video.src,row.channel.url);
    await t.video.onerror();
    assert.equal(t.video.src,row.channel.fallback);
    await t.video.onerror();
    assert.equal(t.readCount(),2);
    assert.equal(row.channel.liveState,'offline');
});

test('持续断流仅重连一次，暂停不触发重连，结束清单直接停止',async()=>{
    const timed=timedSegment(100,Date.now()-8000);
    const t=liveSession([timed,timed]);
    await t.station.onclick();
    t.video.onplaying();
    t.video.paused=true;
    t.video.onwaiting();
    assert.equal(t.timers.has(17600),false);
    t.video.paused=false;
    t.video.readyState=2;
    t.video.onwaiting();
    await t.tick(17600);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(t.readCount(),2);
    t.video.onerror();
    assert.equal(t.readCount(),2);
    assert.equal(t.station.channel.liveState,'offline');
    const ended=liveSession([timed,timed+'\n#EXT-X-ENDLIST']);
    await ended.station.onclick();
    ended.video.onplaying();
    await ended.tick(12000);
    assert.equal(ended.station.channel.liveState,'vod');
    assert.equal(ended.video.paused,true);
});

test('有时间戳仅表示信号已核时，不将播出的节目认定为现场',async()=>{
    const t0=Date.now()-16000;
    const t=liveSession([timedSegment(10,t0),timedSegment(11,t0+8000)]);
    await t.station.onclick();
    t.video.onplaying();
    await t.tick(12000);
    const row=t.ids.liveList.children.find(node=>node.channel===t.station.channel);
    assert.equal(row.children[2].textContent,'信号已核时');
    assert.match(t.ids.liveState.textContent,/距最新分片约 48 秒/);
    assert.doesNotMatch(t.ids.liveState.textContent,/直播中|画面约慢/);
    assert.equal(t.ids.liveNotice.hidden,true);
});

test('画面延迟取当前分片的时间和播放位置，换台后立即清除',async()=>{
    const handlers={};
    class Hls {
        static isSupported(){return true;}
        static Events={FRAG_CHANGED:'frag',MANIFEST_PARSED:'parsed',LEVEL_LOADED:'level',ERROR:'error'};
        on(event,fn){handlers[event]=fn;}
        destroy(){} attachMedia(){} loadSource(){}
    }
    const stamp=Date.now()-35000;
    const {ids,select}=channelList(undefined,{
        loadHlsLibrary:async()=>Hls,detectMediaType:()=> 'm3u8',bindVideoQuality(){},
        fetch:async()=>({ok:true,text:async()=>timedSegment(10,stamp)}),setTimeout(){},clearTimeout(){}
    });
    Object.assign(ids.liveVideo,{pause(){},load(){},paused:false,currentTime:105,readyState:3,
        seekable:{length:1,start:()=>100,end:()=>114}});
    const station=select('卫视').find(row=>row.dataset.name==='浙江卫视');
    await station.onclick();
    handlers.frag(null,{frag:{type:'main',start:100,duration:8,relurl:'video/'+stamp+'.ts'}});
    ids.liveVideo.onplaying();
    assert.match(ids.liveState.textContent,/画面约慢 3[01] 秒/);
    ids.liveVideo.currentTime=115;
    ids.liveVideo.ontimeupdate();
    assert.doesNotMatch(ids.liveState.textContent,/画面约慢/);
    await select('海外').find(row=>row.dataset.name==='憨豆先生 真人版').onclick();
    ids.liveVideo.onplaying();
    assert.match(ids.liveState.textContent,/节目轮播/);
    assert.doesNotMatch(ids.liveState.textContent,/画面约慢/);
});

test('搜索 4K 在解码前标记来源声明，兼容档只显示实际尺寸',async()=>{
    const {ids,select}=channelList(undefined,{
        detectMediaType:()=> 'm3u8',loadHlsLibrary:async()=>null,bindVideoQuality(){},clearTimeout(){},setTimeout(){},
        isUHD:s=>s.width>=3840 && s.height>=2160
    });
    const rows=select('4K');
    assert.equal(ids.liveMeasure.hidden,false);
    const station=rows.find(row=>row.dataset.name==='深圳卫视');
    assert.equal(station.children[2].textContent,'源标 4K');
    const video=ids.liveVideo;
    Object.assign(video,{pause(){},load(){},canPlayType:()=> 'maybe',play:async()=>{},paused:false,
        videoWidth:960,videoHeight:540,readyState:3,currentTime:1});
    await station.onclick();
    video.onplaying();
    video.ontimeupdate();
    const tag=()=>ids.liveList.children.find(row=>row.channel===station.channel).children[2];
    assert.equal(tag().textContent,'实测 960×540');
    assert.notEqual(tag().className,'uhd');
    Object.assign(video,{videoWidth:3840,videoHeight:2160,currentTime:3});
    video.ontimeupdate();
    assert.equal(tag().className,'uhd');
    assert.equal(tag().textContent,'实测 3840×2160');
    select('海外');
    assert.equal(ids.liveMeasure.hidden,true);
});

test('订阅在目录中按来源查看，主分类去重，保留原频道名检索',async()=>{
    const channel={name:'美洲测试台',url:'https://h5cul1yar48um3t.wcetv.com/hls/cctv4.m3u8',
        alias:'CCTV-4 America',group:'General',feedIds:['cn','zho'],custom:true};
    const feeds=['cn','zho'].map(id=>({id,name:id,count:1,enabled:true}));
    const {ids,select}=channelList('true',{Feeds:{live:[channel],feeds}});
    assert.equal(ids.liveSubscriptionGroup,undefined);
    assert.equal(ids.liveFilterToggle,undefined);
    assert.equal(ids.liveMoreGroups,undefined);
    assert.equal(select('全部').filter(row=>row.channel.url===channel.url).length,1);
    assert.equal(ids.liveDirectories.children.length,2);
    for (const source of ids.liveDirectories.children) {
        await source.onclick();
        assert.equal(ids.liveList.children[0].channel,channel);
        assert.equal(ids.liveCopyList.hidden,true);
        ids.liveSearch.value='america';
        ids.liveSearch.oninput();
        assert.ok(ids.liveList.children.some(r=>r.channel===channel));
    }
});

test('打开直播自动合并四个目录，地区与节目类型共存，保留不同线路，按来源不重复拉取',async()=>{
    const presets=['中国频道','中文频道','新闻频道','全球频道'].map((name,i)=>({name,url:'https://tv.example.org/'+i+'.m3u'}));
    const cctv={name:'CCTV-1 央视',tvg:'CCTV1.cn@SD',group:'综合',custom:true,
        playerUrl:'http://tv.example.org/1.m3u8',httpsUrl:'https://tv.example.org/1.m3u8'};
    const local={name:'地方新闻频道',tvg:'MyTown.cn@HD',group:'新闻·综合',url:'https://tv.example.org/local.m3u8'};
    const station={name:'测试卫视',tvg:'Demo.cn@HD',group:'综合',url:'https://tv.example.org/sat.m3u8'};
    const foreign={name:'国际测试',tvg:'MyWorld.us@HD',group:'综合',url:'https://tv.example.org/foreign.m3u8'};
    const alt={...cctv,name:'CCTV-1 高清',playerUrl:'http://tv.example.org/hd.m3u8',httpsUrl:'https://tv.example.org/hd.m3u8'};
    const rows=[[cctv,local,station],[station,alt],[foreign],[{...cctv},local,foreign]];
    const requests=[];
    const Feeds={live:[],presets,directory:async source=>{
        requests.push(source);
        return {items:rows[presets.indexOf(source)]};
    }};
    const {ids,select,open}=channelList('true',{Feeds,detectMediaType:()=> 'm3u8',loadHlsLibrary:async()=>null,
        bindVideoQuality(){},setTimeout(){},clearTimeout(){}});
    Object.assign(ids.liveVideo,{pause(){},load(){},canPlayType:()=> 'maybe',play:async()=>{}});
    assert.equal(requests.length,0);
    await open();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(requests.length,4);
    const inGroup=(name,c)=>select(name).some(row=>row.channel===c);
    assert.equal(select('全部').filter(r=>r.channel.playerUrl===cctv.playerUrl).length,1);
    assert.ok(inGroup('央视',cctv) && inGroup('央视',alt));
    assert.ok(inGroup('卫视',station) && !inGroup('地方',station));
    assert.ok(inGroup('地方',local) && inGroup('新闻',local));
    assert.ok(inGroup('海外',foreign) && inGroup('新闻',foreign));
    await ids.liveDirectories.children[2].onclick();
    assert.equal(ids.liveList.children.length,1);
    assert.equal(ids.liveList.children[0].channel,foreign);
    assert.equal(requests.length,4);
});

test('直接浏览公共目录时隔离站内筛选，迟到的响应不会切走频道，央视按编号精确搜索',async()=>{
    const presets=[{name:'中国频道'},{name:'中文频道'}];
    let finish;
    const Feeds={live:[],presets,directory:source=>source===presets[0] ? new Promise(resolve=>{finish=resolve;}) :
        Promise.resolve({items:[
            {name:'CCTV-1 央视',group:'综合',playerUrl:'http://example.org/test',reason:'HTTP'},
            {name:'CCTV-10 央视',group:'科教',url:'https://example.org/test.m3u8'}
        ]})};
    const {ids,select,storage}=channelList('true',{Feeds});
    select('央视');
    const delayed=ids.liveDirectories.children[0].onclick();
    await ids.liveDirectories.children[1].onclick();
    finish({items:[]});
    await delayed;
    assert.equal(ids.liveDirectOnly.checked,false);
    assert.equal(ids.liveList.children.length,2);
    ids.liveSearch.value='cctv1';
    ids.liveSearch.oninput();
    assert.equal(ids.liveList.children.length,2);
    assert.ok(ids.liveList.children.every(r=>r.dataset.name.startsWith('CCTV-1 ')));
    ids.liveDirectOnly.checked=true;
    ids.liveDirectOnly.onchange();
    assert.equal(ids.liveList.children.length,0);
    ids.liveDirectOnly.checked=false;
    ids.liveDirectOnly.onchange();
    select('卫视');
    assert.equal(ids.liveDirectOnly.checked,true);
    assert.equal(storage.get('liveDirectOnly'),'true');
    assert.equal(ids.liveCopyList.hidden,true);
});

test('切走目录取消 HTTPS 试播，检测失败不打断当前节目，成功才交给播放器',async()=>{
    const source={name:'中国频道'}, channel={name:'试播',custom:true,group:'综合',
        playerUrl:'http://public.example.org/live.m3u8',httpsUrl:'https://public.example.org/live.m3u8'};
    let resolveCheck,signal,action='delay',started=0;
    const extra={leaveQuality(){},time(){},change(){},visible:()=>true,favorite:()=>false,label:()=>'',restoreHttps(){},
        async checkLine(c,s) {
            signal=s;
            if (action==='delay') await new Promise(resolve=>resolveCheck=resolve);
            if (action==='fail') throw new Error('断网');
            if (!s.aborted) c.url=c.httpsUrl;
        }};
    const {ids,select}=channelList('true',{
        Feeds:{live:[],presets:[source],directory:async()=>({items:[channel]})},
        LiveTools:{mount:()=>extra},AbortController,clearTimeout(){},setTimeout(){},
        Library:{web:url=>url.startsWith('https://')?url:''},
        detectMediaType:()=> 'm3u8',loadHlsLibrary:async()=>null,bindVideoQuality(){},
        fetch:async()=>({ok:true,text:async()=>'#EXTM3U\n#EXTINF:6,\nseg.ts'})
    });
    Object.assign(ids.liveVideo,{src:'https://public.example.org/old.m3u8',pause(){},load(){},
        canPlayType:()=> 'maybe',play:async()=>{started++;}});
    const browse=ids.liveDirectories.children[0].onclick;
    await browse();
    const click=()=>ids.liveList.children[0].children[0].onclick();
    const pending=click();
    select('卫视');
    assert.equal(signal.aborted,true);
    resolveCheck();
    await pending;
    assert.equal(started,0);
    await browse();
    action='fail';
    await click();
    assert.equal(ids.liveVideo.src,'https://public.example.org/old.m3u8');
    assert.match(ids.liveDirectoryInfo.textContent,/原地址/);
    action='ok';
    await click();
    assert.equal(started,1);
    assert.equal(ids.liveVideo.src,channel.httpsUrl);
});

test('直播只显示五个主分类，搜索跨四个目录和订阅去重，清空恢复原筛选',async()=>{
    const presets=['中国频道','中文频道','新闻频道','全球频道'].map(name=>({name}));
    const fetched=[];
    const Feeds={live:[{name:'订阅测试',alias:'TestWorld Studio',group:'综合',url:'https://media.example.org/m.m3u8'}],
        presets,async directory(source){
            fetched.push(source.name);
            return {items:[{name:'TestWorld News',url:'https://media.example.org/world.m3u8',group:'新闻'},
                ...source===presets[3]?[{name:'TestWorld One',playerUrl:'http://media.example.org/one.m3u8',httpsUrl:'https://media.example.org/one.m3u8'}]:[]]};
        }};
    const {ids,select}=channelList('true',{Feeds});
    const original=select('央视').map(x=>x.channel.name);
    assert.deepEqual(ids.liveGroups.children.map(b=>b.textContent),['全部','央视','卫视','地方','海外']);
    assert.equal(fetched.length,0);
    ids.liveSearch.value='testworld';
    await ids.liveSearch.oninput();
    assert.equal(fetched.length,4);
    assert.equal(ids.liveDirectOnly.checked,false);
    assert.deepEqual(ids.liveList.children.map(x=>x.channel.name),['订阅测试','TestWorld News','TestWorld One']);
    ids.liveSearch.value='testworld one';
    await ids.liveSearch.oninput();
    assert.equal(fetched.length,4);
    assert.equal(ids.liveList.children.length,1);
    ids.liveSearch.value='';
    await ids.liveSearch.oninput();
    assert.equal(ids.liveDirectOnly.checked,true);
    assert.deepEqual(ids.liveList.children.map(x=>x.channel.name),original);
});
