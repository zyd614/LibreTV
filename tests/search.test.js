import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const scripts = ['config', 'search'].map(name =>
    readFileSync(new URL('../js/' + name + '.js', import.meta.url), 'utf8')
).join('\n');

function mockSearch(pages) {
    const requests = [];
    const context = vm.createContext({
        window: { ProxyAuth: { addAuthToProxyUrl: async url => url + '?test=1' } },
        customAPIs: [{ name: '测试源', url: 'https://example.org/vod/' }],
        AbortController, setTimeout, clearTimeout,
        async fetch(url) {
            requests.push(url);
            const data = pages[requests.length - 1];
            return { ok: !!data, json: async () => data };
        }
    });
    vm.runInContext(scripts, context);
    return { search: context.searchByAPIAndKeyWord, compare: context.compareSearchResults, requests };
}

test('书名号与年份分开处理，首屏只有其他年份时继续翻页',async()=>{
    const {search,requests}=mockSearch([
        {pagecount:2,list:[{vod_id:1,vod_name:'海边',vod_year:'2010'}]},
        {list:[{vod_id:2,vod_name:'海边',vod_year:'2021-06-20'},{vod_id:3,vod_name:'海边'}]}
    ]);
    const hits=await search('bfzy','《海边》 ２０２１');
    assert.deepEqual(Array.from(hits,v=>v.vod_id),[2]);
    assert.equal(requests.length,2);
    for (const url of requests) {
        const target=new URL(decodeURIComponent(url.split('?')[0].slice('/proxy/'.length)));
        assert.equal(target.searchParams.get('wd'),'海边');
    }
});

test('数字片名和未来年份的片名保持完整',async()=>{
    for (const name of ['2012','银翼杀手 2049','《一九四二》']) {
        const {search}=mockSearch([{list:[{vod_id:1,vod_name:name,vod_year:2009}]}]);
        assert.equal((await search('wujin',name)).length,1);
    }
});

test('主接口异常才请求同站镜像，正常空结果不重复查询', async () => {
    const failed=mockSearch([null,{list:[{vod_name:'测试电影',vod_id:'18'}]}]);
    assert.equal((await failed.search('yzzy','测试电影'))[0].source_code,'yzzy');
    assert.equal(failed.requests.length,2);
    assert.match(decodeURIComponent(failed.requests[1]),/api\.1080zyku\.com/);
    const empty=mockSearch([{list:[]}]);
    await empty.search('yzzy','测试电影');
    assert.equal(empty.requests.length,1);
});

test('目录源不发送远端关键词查询或计入接口故障',async()=>{
    const {search,requests}=mockSearch([]);
    assert.equal((await search('yaya','样片')).length,0);
    assert.equal(requests.length,0);
});

test('忽略关键词返回的全站目录不会触发大量翻页', async () => {
    const { search, requests } = mockSearch([{
        pagecount: 6384,
        list: [{ vod_id: 1, vod_name: '中国唱将2026', vod_content: '三体' }, null]
    }]);
    assert.equal((await search('wujin', '三体')).length, 0);
    assert.equal(requests.length, 1);
});

test('每页过滤无关片名，按同一来源的 ID 去重，遇到重复页停止', async () => {
    const first = { vod_id: 1, vod_name: '三体' };
    const second = { vod_id: 2, vod_name: '三体·周年纪念版' };
    const { search, requests } = mockSearch([
        { pagecount: '1000', list: [first, { vod_id: 3, vod_name: '毒吻' }] },
        { list: [{ ...first, vod_id: '1' }, second, { vod_id: 4, vod_name: '先出发再说' }] },
        { list: [second] }
    ]);
    const hits = await search('bfzy', '三体');
    assert.deepEqual(Array.from(hits, item => item.vod_id), [1, 2]);
    assert.equal(requests.length, 3);
    for (const [index, url] of requests.entries()) {
        assert.ok(url.endsWith('?test=1'));
        const target = new URL(decodeURIComponent(url.split('?')[0].slice('/proxy/'.length)));
        assert.equal(target.searchParams.get('wd'), '三体');
        assert.equal(target.searchParams.get('pg') || '1', String(index + 1));
    }
});

test('优先完整片名，其次前缀和包含，别名只保留完整匹配', async () => {
    const { search, compare } = mockSearch([{ list: [
        { vod_id: 1, vod_name: '我的三体' },
        { vod_id: 2, vod_name: '三体2023' },
        { vod_id: 3, vod_name: '《三 体》' },
        { vod_id: 4, vod_name: 'Three-Body', vod_sub: '3 Body Problem / 三体' },
        { vod_id: 5, vod_name: '幕后花絮', vod_sub: '三体的故事' }
    ] }]);
    const hits = await search('lzi', '三体');
    hits.sort(compare);
    assert.deepEqual(Array.from(hits, item => item.vod_id), [3, 2, 1, 4]);
});

test('数字片名不匹配年份的一部分，忽略不可见字符',async()=>{
    const {search}=mockSearch([{list:[
        {vod_id:1,vod_name:'重生之飞驰人生2004'},
        {vod_id:2,vod_name:'飞驰\u200b人生２ 国语'},
        {vod_id:3,vod_name:'飞驰人生2'}
    ]}]);
    assert.deepEqual(Array.from(await search('bfzy','飞驰人生2'),v=>v.vod_id),[2,3]);
});

test('自定义源兼容全角及大小写，分页失败保留前页', async () => {
    const { search, requests } = mockSearch([
        { pagecount: 2, list: [{ vod_id: 1, vod_name: 'Ｍｒ. Robot' }] },
        null
    ]);
    const hits = await search('custom_0', 'mr robot');
    assert.equal(requests.length, 2);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].source_name, '测试源');
    assert.equal(hits[0].source_code, 'custom_0');
    assert.equal(hits[0].api_url, 'https://example.org/vod/');
});

test('emit the first batch without waiting for later pages, and stop when cancelled', async () => {
    const { search, requests } = mockSearch([
        { pagecount: 30, list: [{ vod_id: 7, vod_name: '奥特曼' }, { vod_id: 9, vod_name: '101忠狗' }] }
    ]);
    const request = new AbortController();
    const pages = [];
    await search('bfzy', '奥特曼', {
        signal: request.signal,
        onPage(items) {
            pages.push(...items);
            request.abort();
        }
    });
    assert.equal(pages[0].vod_name, '奥特曼');
    assert.equal(pages.length, 1);
    assert.equal(requests.length, 1);
});
