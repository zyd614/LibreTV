import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const script = readFileSync(new URL('../js/live.js', import.meta.url), 'utf8');

// 只挂载频道目录，无需网络、密码或播放器。
function channelList() {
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
    vm.runInNewContext(script, { document, window: { addEventListener() {} } });
    const select = group => {
        ids.liveGroups.children.find(tab => tab.textContent === group).onclick();
        return ids.liveList.children;
    };
    return { ids, select };
}

test('卫视分类区分站内播放和央视频，地方频道保持独立', () => {
    const { select } = channelList();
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
    const { ids, select } = channelList();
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
