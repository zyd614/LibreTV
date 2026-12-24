import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const script = readFileSync(new URL('../js/live.js', import.meta.url), 'utf8');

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
        addEventListener() {}
    }
    const ids = {};
    const document = {
        getElementById: id => ids[id] ??= new Element(),
        createElement: tag => new Element(tag),
        addEventListener() {}
    };
    const storage = new Map([['liveDirectOnly', saved]]);
    const localStorage = { getItem: key => storage.get(key) ?? null, setItem: (k, v) => storage.set(k, v) };
    vm.runInNewContext(script, { document, localStorage, window: { addEventListener() {} }, ...playback });
    const select = group => {
        ids.liveGroups.children.find(tab => tab.textContent === group).onclick();
        // 含官网入口的列表超过 200 个频道时，滚动读取其余虚拟行。
        if (ids.liveList.dataset.windowed==='true') {
            const rows=new Map();
            const total=parseInt(ids.liveCount.textContent,10);
            for (let i=0;i<total;i+=40) {
                ids.liveList.scrollTop=i*46;
                ids.liveList.onscroll();
                for (const row of ids.liveList.children) rows.set(row.children[0].textContent,row);
            }
            assert.equal(rows.size,total);
            return [...rows.values()];
        }
        return ids.liveList.children;
    };
    return { ids, select, storage };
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
    assert.equal(select('央视').find(row=>row.dataset.name==='CCTV-1 综合').tag,'button');
    for (const local of ['广州综合','江宁综合','吉林乡村','萧山综合','长春综合']) {
        assert.equal(select('地方').find(row=>row.dataset.name===local).tag,'button');
    }
    assert.ok(!all.includes('浙江国际'));
    assert.equal(station('湖南卫视').href, 'https://www.yangshipin.cn/tv/home?pid=600002475');
    assert.equal(station('江苏卫视').href, 'https://www.yangshipin.cn/tv/home?pid=600002521');
    assert.equal(station('北京卫视').href, 'https://www.yangshipin.cn/tv/home?pid=600002309');
    assert.ok(select('地方').every(row => !station(row.dataset.name)));
});

test('按名称搜索卫视，切换分类时清空关键词', () => {
    const { ids, select } = channelList('false');
    select('卫视');
    ids.liveSearch.value = ' 湖南 ';
    ids.liveSearch.oninput();
    assert.deepEqual(ids.liveList.children.map(row => row.dataset.name), ['湖南卫视']);
    ids.liveSearch.value = '不存在的频道';
    ids.liveSearch.oninput();
    assert.equal(ids.liveEmpty.hidden, false);
    assert.ok(select('央视').length > 0);
    assert.equal(ids.liveEmpty.hidden, true);
    assert.equal(ids.liveSearch.value, '');
});

test('默认只列出可站内播放的频道，取消筛选可查看官方入口', () => {
    const { ids, select, storage } = channelList();
    const direct = select('全部');
    assert.ok(direct.every(row => row.tag === 'button'));
    const stations = select('卫视').map(row => row.dataset.name);
    assert.ok(stations.includes('贵州卫视') && stations.includes('广东卫视'));
    ids.liveSearch.value = '湖南卫视';
    ids.liveSearch.oninput();
    assert.equal(ids.liveList.childElementCount, 0);
    assert.match(ids.liveEmpty.textContent, /官网入口/);
    ids.liveDirectOnly.checked = false;
    ids.liveDirectOnly.onchange();
    assert.equal(storage.get('liveDirectOnly'), 'false');
    assert.equal(ids.liveList.children[0].tag, 'a');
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
    for (const name of ['NHK WORLD-JAPAN 日本国际','Eurovision Sport 欧洲体育','Sky News 英国','CGTN 俄语']) {
        assert.ok(world.includes(name));
    }
    assert.ok(world.every(name => select('全部').find(row => row.dataset.name === name)?.tag === 'button'));
    for (const [group, name] of [['体育', 'FIFA+ 足球'], ['电影', 'MovieSphere 电影'], ['音乐', 'Vevo Pop 流行'], ['4K', 'Clarity 4K 自然']]) {
        assert.ok(world.includes(name) && select(group).some(row => row.dataset.name === name));
    }
    assert.ok(select('4K').some(row => row.dataset.name === '贵州卫视'));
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
        let resume, sequence=100;
        const {ids,select}=channelList(undefined,{
            detectMediaType:()=> 'm3u8',loadHlsLibrary:async()=>null,bindVideoQuality(){},clearTimeout(){},
            setTimeout(fn,ms){ if(ms===12000) resume=fn; },
            fetch:async()=>({ok:true,text:async()=> '#EXTM3U\n#EXT-X-TARGETDURATION:8\n#EXT-X-MEDIA-SEQUENCE:'+
                (sequence+=step)+'\nvideo/'+Date.now()+'.ts'})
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
