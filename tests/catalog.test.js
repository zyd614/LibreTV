import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read=file=>readFileSync(new URL('../js/'+file,import.meta.url),'utf8');
const catalog=JSON.parse(read('catalog.json'));
function setup(data=catalog) {
    const menu={dataset:{catalog:'js/catalog.json'},querySelectorAll:()=>[]};
    const context=vm.createContext({
        URL,AbortSignal,window:{},document:{querySelector:()=>menu},
        fetch:async()=>({ok:true,json:async()=>data}),localStorage:{getItem:key=>key==='viewingHistory'?'[]':null}
    });
    for (const script of ['config','library','search','catalog']) vm.runInContext(read(script+'.js'),context);
    return {lib:vm.runInContext('OpenCatalog',context),sites:context.window.API_SITES};
}

test('批量片库只保存影片资料和有效来源编号，所有片目均可按来源回查',()=>{
    const {sites}=setup();
    const types=new Set();
    for (const [source,rows] of Object.entries(catalog)) {
        assert.ok(Object.hasOwn(sites,source) && !sites[source].adult && !sites[source].qualitySource);
        assert.equal(new Set(rows.map(r=>r[0])).size,rows.length);
        for (const row of rows) {
            assert.equal(row.length,7);
            assert.match(row[0],/^[\w-]+$/);
            assert.ok(row[1].length>0);
            assert.match(row[2],/^20\d\d$/);
            assert.doesNotMatch(row.join(' '),/https?:|\.m3u8|[<>]/i);
            types.add(row[3]);
        }
    }
    assert.deepEqual(types,new Set(['剧集','动漫','纪录','电影']));
    assert.ok(catalog.wsy.length && catalog.maotai.length);
});

test('首页索引按片名匹配和启用源过滤，同名同年线路合并，电影与剧集分开',async()=>{
    const movie=['9','示例片','2024','电影','动作片','德国','HD'];
    const {lib}=setup({
        wsy:[movie,['11','其他电影','2024','电影','动作片','德国','示例片']],
        maotai:[movie,['10','示例片','2025','剧集','日剧','日本','12集']]
    });
    const selected=await lib.lookup(['wsy'],'示例片');
    assert.equal(selected.length,1);
    assert.equal(selected[0].source_code,'wsy');
    const all=await lib.lookup(['wsy','maotai'],'《示例片》');
    assert.equal(all.length,3);
    assert.equal(lib.group(all,'电影','','2024','动作片')[0].alternatives.length,2);
    assert.equal(lib.group(all,'剧集','','2024','').length,0);
    assert.equal(lib.group(all,'剧集','','','日剧')[0].source_code,'maotai');
    assert.equal((await lib.lookup([],'示例片')).length,0);
});

test('分享只允许指定网盘的 HTTPS 分享路径，保留公开提取码并去除跟踪参数',()=>{
    const {lib}=setup();
    const sample='https://pan.baidu.com/s/1DemoAbc';
    assert.equal(lib.shareLink(sample+'?utm=a&pwd=12cd#other').url,sample+'?pwd=12cd');
    for (const raw of ['javascript:noop','https://pan.quark.cn.evil.example/s/012345',
        'https://user@pan.quark.cn/s/abcdef','https://drive.uc.cn/login','http://pan.baidu.com/s/1DemoAbc']) {
        assert.equal(lib.shareLink(raw),undefined);
    }
});
