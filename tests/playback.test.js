import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const js = name => readFileSync(new URL('../js/' + name + '.js', import.meta.url), 'utf8');

function playerContext() {
    const context = vm.createContext({ window: { fetch() {} } });
    vm.runInContext(js('api') + '\n' + js('quality'), context);
    return context;
}

test('a 4K stream wins over 1080P HDR, Blu-ray or Dolby labels', () => {
    const { pickBestPlaySource } = playerContext();
    const detail = {
        vod_play_from: '1080P HDR 杜比$$$4K$$$蓝光',
        vod_play_url: '1$https://example.org/a.m3u8$$$1$https://example.org/b.m3u8$$$1$https://example.org/c.m3u8'
    };
    assert.equal(pickBestPlaySource(detail).sourceIndex, 1);
    assert.equal(pickBestPlaySource({ ...detail, vod_play_from: '1080P$$$HDR$$$杜比' }).sourceIndex, 0);
});

test('choose a direct HLS stream over a web player without shifting empty slots', () => {
    const { pickBestPlaySource } = playerContext();
    const detail = {
        vod_play_from: 'web4k$$$empty$$$hnm3u8',
        vod_play_url: '1$https://example.org/player/1$$$$$$1$https://example.org/watch.m3u8?t=100'
    };
    const selected = pickBestPlaySource(detail);
    assert.equal(selected.sourceIndex, 2);
    assert.equal(selected.sourceLabel, 'hnm3u8');
    assert.equal(selected.episodes[0], 'https://example.org/watch.m3u8?t=100');
});

test('电影的 HD 和 4K 档是同一部的两条线路，省流量模式保留 HD 且编号稳定',()=>{
    const ctx=playerContext();
    const detail={
        vod_play_from:'hls$$$backup',
        vod_play_url:'HD$https://test/a.m3u8#4K$https://test/b.m3u8$$$正片$https://test/c.m3u8'
    };
    const high=ctx.pickBestPlaySource(detail);
    assert.deepEqual([...high.episodes],['https://test/b.m3u8']);
    assert.deepEqual([...high.episodeNumbers],[null]);
    assert.deepEqual([...high.episodeLabels],['源标 4K']);
    assert.equal(high.sourceIndex,2);
    assert.deepEqual(Array.from(high.extraLines,x=>x.sourceIndex),[0,1]);
    assert.equal(high.extraLines[0].episodeLabels[0],'源标 HD');
    ctx.navigator={connection:{saveData:true}};
    const normal=ctx.pickBestPlaySource(detail);
    assert.equal(normal.sourceIndex,0);
    assert.deepEqual([...normal.episodes],['https://test/a.m3u8']);
    assert.equal(normal.extraLines.find(line=>line.sourceIndex===2).episodes[0],high.episodes[0]);
});

test('只拆分纯画质标签，语言、集数、上下部、重复档位和修复版都保留原有顺序',()=>{
    const {pickBestPlaySource}=playerContext();
    for (const labels of [['HD国语','4K粤语'],['第1集','第2集'],['上','下'],['HD','HD'],['高清修复版','4K'],['HD','4K','第3集']]) {
        const vod_play_url=labels.map((label,i)=>label+'$https://test/'+i+'.m3u8').join('#');
        const picked=pickBestPlaySource({vod_play_url});
        assert.equal(picked.extraLines.length,0);
        assert.equal(picked.episodes.length,labels.length);
    }
    const same=pickBestPlaySource({vod_play_url:'HD$https://test/a.m3u8#4K$https://test/a.m3u8'});
    assert.equal(same.episodes.length,1);
    assert.equal(same.extraLines.length,0);
});

test('resolution readout reflects decoded video dimensions', () => {
    const { formatVideoResolution } = playerContext();
    assert.equal(formatVideoResolution(3840, 2160), '4K · 3840×2160');
    assert.equal(formatVideoResolution(1920, 1080), '1920×1080');
    assert.equal(formatVideoResolution(0, 0), '');
});

test('media type detection keeps native formats out of the HLS custom player', () => {
    const { detectMediaType } = playerContext();
    assert.equal(detectMediaType('https://cdn.example/video.M3U8?token=1'), 'm3u8');
    assert.equal(detectMediaType('https://cdn.example/video.flv?token=1'), 'flv');
    assert.equal(detectMediaType('https://cdn.example/video.MP4?download=1'), 'mp4');
    assert.equal(detectMediaType('https://cdn.example/video.m4v'), 'mp4');
    assert.equal(detectMediaType('https://cdn.example/video.webm#fragment'), 'webm');
    assert.equal(detectMediaType('https://cdn.example/stream?id=1', 'video/webm; codecs="vp9"'), 'webm');
    assert.equal(detectMediaType('https://cdn.example/stream?id=1', 'application/vnd.apple.mpegurl'), 'm3u8');
    assert.equal(detectMediaType('https://cdn.example/stream.bin'), '');
});

function settings(version = 'all-builtins-v1') {
    const store = new Map([['hasInitializedDefaults', 'true'], ['selectedApiDefaultsVersion', version]]);
    const context = vm.createContext({
        window: {}, document: { addEventListener() {} },
        localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem:k=>store.delete(k) }
    });
    vm.runInContext(['config', 'customer_site', 'app'].map(js).join('\n'), context);
    return { context, store };
}

test('new public-library sources migrate existing defaults while preserving custom subsets', () => {
    const v2 = settings('all-builtins-v2');
    const current = Array.from(v2.context.getDefaultSelectedAPIs());
    const newSources = ['muji','lovedan','yzzy'];
    const v9Sources = current.filter(id => !['yaya','diyi','shandian','kuaiche','suoni'].includes(id));
    const v8Sources = v9Sources.filter(id => id!=='dazhong');
    const v7Sources = v8Sources.filter(id => !['wsy','maotai'].includes(id));
    const v6Sources = v7Sources.filter(id => id !== 'xigua');
    const v5Sources = v6Sources.filter(id => !newSources.includes(id));
    const oldV2 = v5Sources.filter(id => !['archive','loc','blender','changzhang','nasa'].includes(id));
    assert.ok(['archive','loc','blender','changzhang','nasa'].every(id => current.includes(id)));
    v2.store.set('selectedAPIs', JSON.stringify(oldV2));
    vm.runInContext('selectedAPIs = readSelectedAPIs(); initializeDefaultSettings()', v2.context);
    assert.deepEqual(JSON.parse(v2.store.get('selectedAPIs')), current);

    const v3 = settings('all-builtins-v3');
    v3.store.set('selectedAPIs', JSON.stringify(v5Sources.filter(id => !['nasa'].includes(id))));
    vm.runInContext('selectedAPIs = readSelectedAPIs(); initializeDefaultSettings()', v3.context);
    assert.deepEqual(JSON.parse(v3.store.get('selectedAPIs')), current);
    assert.equal(v3.store.get('selectedApiDefaultsVersion'), 'all-builtins-v10');

    const v4 = settings('all-builtins-v4');
    v4.store.set('selectedAPIs', JSON.stringify(v5Sources));
    vm.runInContext('selectedAPIs = readSelectedAPIs(); initializeDefaultSettings()', v4.context);
    assert.deepEqual(JSON.parse(v4.store.get('selectedAPIs')), current);

    const v5 = settings('all-builtins-v5');
    assert.ok(newSources.every(id => current.includes(id)));
    v5.store.set('selectedAPIs', JSON.stringify(v5Sources));
    vm.runInContext('selectedAPIs = readSelectedAPIs(); initializeDefaultSettings()', v5.context);
    assert.deepEqual(JSON.parse(v5.store.get('selectedAPIs')), current);

    const v6 = settings('all-builtins-v6');
    assert.ok(current.includes('xigua'));
    v6.store.set('selectedAPIs', JSON.stringify(v6Sources));
    vm.runInContext('selectedAPIs = readSelectedAPIs(); initializeDefaultSettings()', v6.context);
    assert.deepEqual(JSON.parse(v6.store.get('selectedAPIs')), current);

    const v7 = settings('all-builtins-v7');
    assert.equal(v8Sources.length-v7Sources.length, 2);
    v7.store.set('selectedAPIs', JSON.stringify(v7Sources));
    vm.runInContext('selectedAPIs = readSelectedAPIs(); initializeDefaultSettings()', v7.context);
    assert.deepEqual(JSON.parse(v7.store.get('selectedAPIs')), current);
    const v8 = settings('all-builtins-v8');
    assert.ok(current.includes('dazhong'));
    v8.store.set('selectedAPIs', JSON.stringify([...v8Sources,'youtube']));
    vm.runInContext('selectedAPIs = readSelectedAPIs(); initializeDefaultSettings()', v8.context);
    assert.deepEqual(JSON.parse(v8.store.get('selectedAPIs')), current);
    const v9 = settings('all-builtins-v9');
    assert.equal(current.length-v9Sources.length,5);
    v9.store.set('selectedAPIs', JSON.stringify(v9Sources));
    vm.runInContext('selectedAPIs = readSelectedAPIs(); initializeDefaultSettings()', v9.context);
    assert.deepEqual(JSON.parse(v9.store.get('selectedAPIs')), current);
    const customized = settings('all-builtins-v7');
    const chosen = ['bfzy', 'custom_0'];
    customized.store.set('selectedAPIs', JSON.stringify(chosen));
    vm.runInContext('selectedAPIs = readSelectedAPIs(); initializeDefaultSettings()', customized.context);
    assert.deepEqual(JSON.parse(customized.store.get('selectedAPIs')), chosen);
});

test('下线的专区不再参与搜索，旧的自选来源与观看记录保留',()=>{
    const {context,store}=settings('all-builtins-v8');
    store.set('selectedAPIs',JSON.stringify(['maotai','youtube','custom_0']));
    store.set('cinemaVerified','[{}]');
    store.set('viewingHistory','[1]');
    vm.runInContext('selectedAPIs=readSelectedAPIs();initializeDefaultSettings()',context);
    assert.deepEqual(JSON.parse(store.get('selectedAPIs')),['maotai','custom_0']);
    assert.equal(store.has('cinemaVerified'),false);
    assert.equal(store.get('viewingHistory'),'[1]');
    assert.ok(!context.getDefaultSelectedAPIs().includes('youtube'));
});

test('the player password prompt works without home-only elements', () => {
    const modal = { style: {}, querySelector: () => ({ style: {} }) };
    const page = vm.createContext({
        window: { __ENV__: { PASSWORD: '1'.repeat(64) } },
        document: { getElementById: id => id === 'passwordModal' ? modal : null, addEventListener() {} },
        setTimeout() {}
    });
    vm.runInContext(js('password'), page);
    page.showPasswordModal();
    assert.equal(modal.style.display, 'flex');
});

test('film details stay with the same source and ID, without saving playback links', () => {
    const cache = new Map();
    const storage = { getItem: key => cache.get(key) ?? null, setItem: (key, value) => cache.set(key, value) };
    const info = vm.runInNewContext(js('film-info') + '\nFilmInfo', { sessionStorage: storage });
    info.save('bfzy', 42, { desc: '<p>春天&nbsp;的故事</p>', year: '2026' }, {
        vod_pic: 'https://example.org/cover.jpg',
        vod_play_url: 'https://example.org/test.m3u8',
        vod_actor: '主演'
    });
    const film = info.load('bfzy', '42');
    assert.equal(film.cover, 'https://example.org/cover.jpg');
    assert.equal(film.desc, '春天 的故事');
    assert.equal(film.actor, '主演');
    assert.equal(film.year, '2026');
    assert.equal(info.load('bfzy', '41'), null);
    assert.equal(info.load('other', '42'), null);
    assert.equal(JSON.stringify(film).includes('m3u8'), false);
});

test('legacy watch links preserve episode and query parameters and immediately replace the redirect page', () => {
    const params = new URLSearchParams({
        title: 'A & B', index: '4', url: 'https://example.org/movie.m3u8?x=1&y=2'
    });
    let destination;
    vm.runInNewContext(js('watch'), {
        URL,
        location: { origin: 'https://local.test', search: '?' + params, replace: url => { destination = new URL(url); } },
        document: { referrer: 'https://local.test/s=test', getElementById: () => ({}) }
    });
    assert.equal(destination.pathname, '/player.html');
    for (const [key, value] of params) assert.equal(destination.searchParams.get(key), value);
    assert.equal(decodeURIComponent(destination.searchParams.get('returnUrl')), 'https://local.test/s=test');
});

test('选集和播放页共用实际集号，版本标签不能插入 HTML 或当成集号',()=>{
    const context=playerContext();
    const info=vm.runInContext(js('film-info')+'\nFilmInfo',context);
    const data=context.pickBestPlaySource({vod_play_url:
        '第03集$https://test/a#HD国语$https://test/b#修复版$https://test/c#<img>$https://test/d'});
    assert.deepEqual([...data.episodeNumbers],[3,null,null,null]);
    assert.deepEqual([0,1,2,3].map(i=>info.episodeLabel(data,i)),[3,'HD国语','修复版',4]);
    assert.equal(info.episodeLabel({episodeLabels:['<script>']},0),1);
});

test('同组 TC 和高清版分开显示，默认优先 4K，重复地址优先保留 HD',()=>{
    const {pickBestPlaySource}=playerContext();
    const picked=pickBestPlaySource({vod_play_url:
        'TC$https://test/a.m3u8#HD$https://test/b.m3u8#TCV2$https://test/c.m3u8#4K$https://test/d.m3u8'});
    assert.deepEqual([...picked.episodes],['https://test/d.m3u8']);
    assert.deepEqual(Array.from(picked.extraLines,line=>line.episodeLabels[0]),['源标 HD','源标 TC','源标 TCV2']);
    const same=pickBestPlaySource({vod_play_url:'TC$https://test/a.m3u8#HD$https://test/a.m3u8'});
    assert.equal(same.episodeLabels[0],'源标 HD');
    assert.equal(same.extraLines.length,0);
});

test('WebKit 放大视频后保持原画质，真实换档更新，换片不沿用旧尺寸',()=>{
    const ctx=playerContext();
    const video=Object.assign(new EventTarget(),{readyState:0,videoWidth:0,videoHeight:0});
    const status={},control={style:{}},select={replaceChildren(){}};
    ctx.Option=class {};
    const release=ctx.bindVideoQuality(video,null,'quality','pref',null,{
        querySelector:key=>({'#qualityResolution':status,'#qualityControl':control,'#qualitySelect':select})[key]
    });
    const send=(type,readyState,videoWidth,videoHeight)=>{
        Object.assign(video,{readyState,videoWidth,videoHeight});
        video.dispatchEvent(new Event(type));
    };
    send('loadedmetadata',1,320,180);
    assert.equal(status.textContent,'');
    send('loadeddata',2,320,180);
    send('playing',4,390,219);
    assert.equal(status.textContent,'实测 320×180');
    assert.equal(ctx.decodedVideoSize(video).height,180);
    send('resize',4,3840,2160);
    send('playing',4,390,219);
    assert.equal(status.textContent,'实测 4K · 3840×2160');
    send('emptied',0,0,0);
    assert.equal(status.textContent,'');
    send('loadeddata',2,1920,1080);
    assert.equal(status.textContent,'实测 1920×1080');
    release();
    send('resize',4,640,360);
    assert.equal(status.textContent,'');
});
