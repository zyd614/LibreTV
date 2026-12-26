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
    return {lib:vm.runInContext('OpenCatalog',context),sites:context.window.API_SITES,kind:context.mediaKind};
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
            assert.match(row[2],/^(?:19|20)\d\d$/);
            assert.doesNotMatch(row.join(' '),/https?:|\.m3u8|[<>]/i);
            types.add(row[3]);
        }
    }
    assert.deepEqual(types,new Set(['剧集','动漫','纪录','电影','短剧']));
    assert.ok(catalog.wsy.length && catalog.maotai.length && catalog.dazhong.length);
});

test('片库分类与实时搜索一致，保留短剧和动画电影，不再把连续剧当电影',async()=>{
    const {lib,kind}=setup();
    assert.equal(kind({source_code:'yzzy',type_name:'剧情',vod_remarks:'全40集'}),'短剧');
    assert.equal(kind({source_code:'muji',type_name:'剧情',vod_remarks:'HD'}),'电影');
    assert.equal(kind({type_name:'动画电影',vod_remarks:'正片'}),'电影');
    assert.equal(kind({type_name:'科幻片',vod_remarks:'更新第04集'}),'剧集');
    for (const [source_code,rows] of Object.entries(catalog)) {
        for (const [,name,,expected,type_name,,vod_remarks] of rows) {
            assert.equal(kind({type_name,source_code,vod_remarks}),expected,source_code+' '+name);
        }
    }
    const all=await lib.lookup(['yzzy'],'油站风波');
    assert.equal(lib.group(all,'电影','','','').length,0);
    assert.equal(lib.group(all,'全部','','','')[0].kind,'短剧');
});

test('公开快照不写入直链、口令或多余的文本字段',()=>{
    const raw=read('shares.json');
    assert.doesNotMatch(raw,/https?:|提取码|口令|密码|pwd=/i);
    const {lib}=setup();
    const data=JSON.parse(raw);
    for (const feed of Object.values(data)) {
        assert.ok(Date.parse(feed.updated));
        assert.ok(feed.items.length<=400);
        for (const row of feed.items) {
            assert.deepEqual(Object.keys(row).sort(),['date','drive','id','key','name']);
        }
    }
    const {items}=lib.dailyShares(data,'');
    assert.ok(items.length>0);
    assert.equal(items.length,new Set(Object.values(data).flatMap(f=>f.items.map(v=>v.key))).size);
});

test('跨分类搜索按片名相关性排序，实时结果替换同站编号，保留同名电影和剧集',()=>{
    const {lib}=setup();
    const film={source_code:'bfzy',vod_id:'1',kind:'电影',vod_name:'海边',vod_year:'2021'};
    const series={...film,kind:'剧集',vod_id:'2'};
    const other={...film,source_code:'wsy',vod_name:'在海边',vod_year:'2025'};
    const merged=lib.mergeFilms([film,series,other],[{...film,vod_id:1,vod_remarks:'HD'}]);
    const results=lib.group(merged,'全部','海边','','');
    assert.equal(results.length,3);
    assert.equal(results[0].vod_remarks,'HD');
    assert.equal(results[1].kind,'剧集');
    assert.equal(results[2].vod_name,'在海边');
});

test('日更目录只接受可信的社区编号，去重后仅生成原帖链接',()=>{
    const {lib}=setup();
    const entry={id:'25',name:'测试电影',drive:'夸克',date:'2026-12-01',key:'a'.repeat(24),url:'https://invalid.example/'};
    const source={updated:'2026-12-01T22:17:00Z',items:[entry,{...entry,id:'25/../x',key:'b'.repeat(24)}]};
    const data={Quark_Movies:source,bdwpzhpd:source,untrusted:source};
    const {items,stamp}=lib.dailyShares(data,'电影');
    assert.equal(stamp,'2026-12-02 06:17');
    assert.equal(items.length,1);
    assert.equal(items[0].url,undefined);
    assert.equal(items[0].original,'https://t.me/Quark_Movies/25');
    assert.equal(lib.dailyShares(data,'另一部').items.length,0);
});

test('每个目录源均有可检索的样片，指定片名优先且不混入其他站点',async()=>{
    const {lib,sites}=setup();
    for (const [key,site] of Object.entries(sites)) {
        if (!site.indexOnly) continue;
        assert.ok(catalog[key]?.length);
        const sample=await lib.sample(key,'没有这部电影');
        assert.equal(sample.source_code,key);
        const hits=await lib.lookup([key],sample.vod_name);
        assert.ok(hits.some(row=>row.vod_id===sample.vod_id));
        assert.ok(hits.every(row=>row.source_code===key));
        assert.equal((await lib.sample(key,sample.vod_name)).vod_name,sample.vod_name);
    }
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
