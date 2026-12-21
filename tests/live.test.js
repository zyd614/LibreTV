import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const script = readFileSync(new URL('../js/live.js', import.meta.url), 'utf8');

// 只挂载频道目录，无需网络、密码或播放器。
function channelList(saved) {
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
    vm.runInNewContext(script, { document, localStorage, window: { addEventListener() {} } });
    const select = group => {
        ids.liveGroups.children.find(tab => tab.textContent === group).onclick();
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
    assert.ok(world.length > 0 && world.every(name => all.includes(name)));
    for (const [group, name] of [['体育', 'FIFA+ 足球'], ['电影', 'MovieSphere 电影'], ['音乐', 'Vevo Pop 流行'], ['4K', 'Clarity 4K 自然']]) {
        assert.ok(world.includes(name) && select(group).some(row => row.dataset.name === name));
    }
    assert.ok(select('4K').some(row => row.dataset.name === '贵州卫视'));
    assert.equal(new Set(all).size, all.length);
});
