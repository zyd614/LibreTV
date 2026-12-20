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

test('resolution readout reflects decoded video dimensions', () => {
    const { formatVideoResolution } = playerContext();
    assert.equal(formatVideoResolution(3840, 2160), '4K · 3840×2160');
    assert.equal(formatVideoResolution(1920, 1080), '1920×1080');
    assert.equal(formatVideoResolution(0, 0), '');
});

function settings() {
    const store = new Map([['hasInitializedDefaults', 'true'], ['selectedApiDefaultsVersion', 'all-builtins-v1']]);
    const context = vm.createContext({
        window: {}, document: { addEventListener() {} },
        localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
    });
    vm.runInContext(['config', 'customer_site', 'app'].map(js).join('\n'), context);
    return { context, store };
}

test('extend the former full default, preserve user-defined subsets', () => {
    for (const modified of [false, true]) {
        const { context, store } = settings();
        const builtins = Array.from(context.getDefaultSelectedAPIs());
        const chosen = modified ? ['bfzy', 'custom_0'] : builtins.filter(k => !['jinying', 'hongniu', 'huya'].includes(k));
        store.set('selectedAPIs', JSON.stringify(chosen));
        vm.runInContext('selectedAPIs = readSelectedAPIs(); initializeDefaultSettings()', context);
        assert.deepEqual(JSON.parse(store.get('selectedAPIs')), modified ? chosen : builtins);
    }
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
