import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read=file=>readFileSync(new URL('../js/'+file,import.meta.url),'utf8');
const snapshot=JSON.parse(read('catalog.json'));
const {_meta,...catalog}=snapshot;
function setup(data=snapshot) {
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
    assert.ok(Date.parse(_meta.updated));
    for (const [source,updated] of Object.entries(_meta.sources)) {
        assert.ok(catalog[source]?.length && Date.parse(updated)<=Date.parse(_meta.updated));
    }
    for (const [source,rows] of Object.entries(catalog)) {
        assert.ok(Object.hasOwn(sites,source) && !sites[source].adult && !sites[source].qualitySource);
        assert.equal(new Set(rows.map(r=>r[0])).size,rows.length);
        for (const row of rows) {
            assert.ok([7,8].includes(row.length));
            if (row.length===8) assert.ok(typeof row[7]==='string' && row[7].length<=120);
            assert.match(row[0],/^[\w-]+$/);
            assert.ok(row[1].length>0);
            assert.match(row[2],/^(?:19|20)\d\d$/);
            assert.doesNotMatch(row.join(' '),/https?:|\.m3u8|[<>]/i);
            types.add(row[3]);
        }
    }
    assert.deepEqual(types,new Set(['剧集','动漫','纪录','电影','综艺','短剧']));
    assert.ok(catalog.wsy.length && catalog.maotai.length && catalog.dazhong.length);
});

test('片库和首页检索统一处理外文别名、分类与年份，语言和不同作品各自分组',async()=>{
    const {lib}=setup({bfzy:[
        ['1','长安的荔枝','2025','剧集','国产剧','中国','32集'],
        ['2','长安的荔枝','2025','电影','喜剧片','中国','HD','The Lychee Road'],
        ['3','长安的荔枝','2024','电影','剧情片','中国','HD'],
        ['4','长安的荔枝国语','2025','电影','剧情片','中国','HD'],
        ['5','长安的荔枝粤语','2025','电影','剧情片','中国','HD']
    ]});
    const all=await lib.lookup(['bfzy'],'长安的荔枝');
    const browse=q=>lib.group(all,'全部',q,'','');
    assert.equal(browse('').length,5);
    assert.equal(browse('《》').length,0);
    const film=all.find(row=>row.vod_id==='2');
    const newer={...film,kind:'剧集',vod_sub:''};
    assert.equal(lib.mergeFilms([film],[newer])[0].vod_sub,'');
    for (const [query,id] of [['The Lychee Road 电影','2'],['长安的荔枝 电视剧 2025','1'],
        ['长安的荔枝 2024 电影','3'],['长安的荔枝 普通话版','4'],['长安的荔枝 粤语版','5']]) {
        for (const rows of [browse(query),await lib.lookup(['bfzy'],query)]) {
            assert.deepEqual(Array.from(rows,r=>r.vod_id),[id],query);
        }
    }
});

test('片库分类与实时搜索一致，保留短剧和动画电影，不再把连续剧当电影',async()=>{
    const {lib,kind}=setup({yzzy:[['1','油站风波','2025','短剧','剧情','大陆','全40集']]});
    assert.equal(kind({source_code:'yzzy',type_name:'剧情',vod_remarks:'全40集'}),'短剧');
    assert.equal(kind({source_code:'muji',type_name:'剧情',vod_remarks:'HD'}),'电影');
    assert.equal(kind({type_name:'动画电影',vod_remarks:'正片'}),'电影');
    assert.equal(kind({type_name:'动画片',vod_remarks:'HD中字'}),'电影');
    assert.equal(kind({type_name:'动画电影',vod_remarks:'更新至12集'}),'动漫');
    assert.equal(kind({type_name:'日韩综艺',vod_remarks:'第3集'}),'综艺');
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

test('片库按完整别名、片名年份和地区查找，统一题材名称，实时补全不丢别名',async()=>{
    const film=['1','海·边','2021','电影','动作','大陆','HD','岸边/The Shore'];
    const {lib}=setup({bfzy:[film,['2','海边','2001','电影','动作片','美国','HD']],
        wsy:[['3','海边（2021）','2021','电影','动作片','内地','HD'],
             ['4','海边','2021','剧集','香港剧','香港 \\','全12集'],
             ['5','海边','2000','电影','动作片','United States of America','HD']]});
    const keys=['bfzy','wsy'];
    const results=await lib.lookup(keys,'《海边》 2021');
    assert.equal(results.length,3);
    assert.equal(lib.group(results,'电影','海边（2021）','','动作片','中国大陆')[0].alternatives.length,2);
    assert.equal(lib.group(results,'剧集','','','港剧','中国香港')[0].vod_id,'4');
    assert.equal(lib.group(results,'全部','海边 2001','','').length,0);
    assert.equal(lib.group(await lib.lookup(keys,'海边'),'电影','','','','美国').length,2);
    assert.equal((await lib.lookup(keys,'SHORE')).length,0);
    const aliases=await lib.lookup(keys,'the SHORE 2021');
    assert.equal(aliases.length,1);
    const merged=lib.mergeFilms(aliases,[{...aliases[0],vod_sub:'',vod_remarks:'4K'}]);
    assert.equal(lib.group(merged,'电影','岸边','','')[0].vod_remarks,'4K');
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

test('社区搜同名提取片名年份，保留续集数字和片名中的年份，去掉更新信息',()=>{
    const {lib}=setup();
    assert.equal(lib.shareQuery('【更09】豺狼的日子 (2024丨4K丨内封中字) 附注'),'豺狼的日子 2024');
    assert.equal(lib.shareQuery('《流浪地球2》（2023）【4K SDR】'),'流浪地球2 2023');
    assert.equal(lib.shareQuery('【流浪地球2】(2023) 4K'),'流浪地球2 2023');
    assert.equal(lib.shareQuery('1917 (2019) 1080P'),'1917 2019');
    assert.equal(lib.shareQuery('火旺 /道诡异仙(2026) 4K SDR 更新EP06'),'火旺 2026');
    assert.equal(lib.shareQuery('海边 4K 60FPS'),'海边');
    assert.equal(lib.shareQuery('【全8集】百年孤独 第一季 (2024丨NF 1080P丨内封字幕)'),'百年孤独 第一季 2024');
    assert.equal(lib.shareQuery('【更新】'),'');
});

test('网盘画质按原帖标注独立筛选，蓝光和 HDR 不推断为 4K',()=>{
    const {lib}=setup();
    assert.ok(lib.shareQuality('（2026）４Ｋ SDR','4K'));
    assert.ok(lib.shareQuality('影片 2160p','4K'));
    assert.ok(lib.shareQuality('电影 BD-Remux 1080p','disc'));
    assert.ok(lib.shareQuality('电影 1080p HDR10','HDR'));
    assert.ok(!lib.shareQuality('电影 1080p HDR10 蓝光','4K'));
    assert.ok(!lib.shareQuality('电影 4K SDR','disc'));
    assert.ok(!lib.shareQuality('电影 4K SDR','HDR'));
    assert.ok(lib.shareQuality('未知',''));
});

test('视频直链保留临时签名，拦截普通分享页、站内代理、非 HTTPS 和本地路径',()=>{
    const context=vm.createContext({URL,window:{},localStorage:{getItem:()=>'[]'},location:{origin:'https://tv.example'}});
    for (const file of ['library','drive-playback']) vm.runInContext(read(file+'.js'),context);
    const {mediaUrl}=vm.runInContext('DrivePlayback',context);
    for (const href of ['https://files.example/film.mp4?auth=a%2Bb&expire=161','https://cdn.example/d/abc','https://cdn.example/film.m3u8'])
        assert.equal(mediaUrl(href),href);
    for (const raw of ['https://pan.quark.cn/s/12345','https://pan.baidu.com/s/123?pwd=xx','https://www.alipan.com/s/abc',
        'https://drive.uc.cn/s/demo','https://tv.example/proxy/a','http://remote.example/a.mp4','file:///test',
        'data:video/mp4,a','javascript:alert(1)','https://user:pass@example.org/a','https://127.0.0.1/video',
        'https://192.168.0.2/','https://thing.local/']) assert.equal(mediaUrl(raw),'');
});

test('网盘行显示集数和画质说明，不把年份当集数',()=>{
    const {lib}=setup();
    assert.equal(lib.shareFacts('片名 (2026) 4K更新至06集'),'更新至06集 · 4K');
    assert.equal(lib.shareFacts('片名 (2026) S01E01 - E22 1080P'),'S01E01 - E22 · 1080P');
    assert.equal(lib.shareFacts('【更09】片名 (2024丨4K丨内封中字)'),'更09 · 4K');
    assert.equal(lib.shareFacts('片名 (2026)'),'');
});

test('分类缓存只复用当前片库的无筛选列表，实时搜索不会覆盖分类或混入旧的匹配项',async()=>{
    const {lib}=setup({wsy:[
        ['1','北海','2025','电影','剧情','中国大陆','HD','北方/The North'],
        ['2','北海','2025','剧集','国产剧','中国大陆','全8集'],
        ['3','南海','2024','电影','剧情','中国香港','HD']
    ]});
    const rows=await lib.lookup(['wsy'],'海');
    const browse=lib.catalogView(rows);
    const unfiltered=kind=>browse(kind,'','','','',[]);
    const all=unfiltered('全部'),movies=unfiltered('电影');
    assert.equal(all.length,3);
    assert.equal(movies.length,2);
    assert.equal(unfiltered('电影'),movies);
    assert.equal(browse('电影','','2024','','',[]).length,1);
    const fresh={vod_id:1,vod_name:'北海',vod_year:'2025',kind:'电影',type_name:'剧情片',source_code:'wsy',vod_remarks:'新版'};
    for (const term of ['北海','The North','南海','南海 2025','北方']) {
        const actual=browse('全部',term,'','','',[fresh]);
        assert.deepEqual(actual,lib.group(lib.mergeFilms(rows,[fresh]),'全部',term,'','',''));
    }
    assert.equal(browse('全部','北方','','','',[fresh])[0].vod_remarks,'新版');
    assert.equal(unfiltered('电影')[0].vod_remarks,'HD');
    assert.equal(lib.catalogView([])('全部','','','','',[]).length,0);
});

test('供片栏目尾标不吞掉续集数字，不合并年份、语言或正片以外的类型',async()=>{
    const {lib}=setup({wsy:[
        ['1','海边24K','2024','电影','4K电影','中国大陆','更新4K'],
        ['2','海边2国语4K','2024','电影','4K电影','中国大陆','更新4K'],
        ['3','海边24K','2004','电影','4K电影','中国大陆','更新4K'],
        ['4','海边2','2024','电影','剧情片','中国大陆','HD'],
        ['5','海边24K','2024','剧集','国产剧','中国大陆','完结']
    ]});
    const hits=await lib.lookup(['wsy'],'海边2 2024');
    const groups=lib.group(hits,'电影','海边2','','');
    assert.equal(groups.length,2);
    assert.equal(groups[0].vod_name,'海边2');
    assert.equal(groups[0].alternatives.length,2);
    assert.equal(groups[1].vod_name,'海边2国语');
    assert.equal((await lib.lookup(['wsy'],'海边24K'))[0].kind,'剧集');
});

test('首页新片与推荐备用列表遵守启用来源、年份、分类与去重，排除抢先版',async()=>{
    const {lib}=setup({
        wsy:[['1','海岸','2025','电影','剧情片','大陆','HD'],['2','海岸','2025','剧集','国产剧','大陆','全六集'],
             ['3','去年的风','2024','电影','动作片','日本','HD'],['4','样片','2026','电影','剧情片','中国大陆','TC中字']],
        maotai:[['11','海岸','2025','电影','剧情片','中国大陆','HD']]
    });
    const keys=['wsy','maotai'];
    const all=await lib.recent(keys,'电影');
    assert.deepEqual(Array.from(all,v=>v.vod_name),['海岸','去年的风']);
    assert.equal(all[0].alternatives.length,2);
    assert.equal((await lib.recent(['wsy'],'电影','华语'))[0].alternatives.length,1);
    assert.equal((await lib.recent(keys,'电影','动作'))[0].vod_name,'去年的风');
    assert.equal((await lib.recent(keys,'剧集')).length,1);
    assert.equal((await lib.recent([],'电影')).length,0);
});

test('片名加年份只有版本或相似标题时补查在线源，普通关键词和精确命中不重复查询',async()=>{
    const {lib}=setup({wsy:[
        ['1','海边国语','2024','电影','剧情片','大陆','HD'],
        ['2','海边2','2024','电影','剧情片','大陆','HD']
    ]});
    const query='海边 2024';
    const hits=await lib.lookup(['wsy'],query);
    const films=lib.group(hits,'全部',query,'','');
    assert.equal(films.length,2);
    assert.ok(lib.needsOnline(query,films));
    assert.equal(lib.needsOnline('海边',films),false);
    assert.equal(lib.needsOnline('海边2 2024',lib.group(hits,'全部','海边2 2024','','')),false);
    assert.ok(lib.needsOnline('没有结果',[]));
    assert.equal(lib.needsOnline(' ',[]),false);
});

test('卡片按原名、类别和年份匹配，热度、高分都优先保留片名命中顺序',()=>{
    const {lib}=setup();
    const index={
        '海边\t2007\t电影':['https://media.example.org/07.webp','甲',9.1,85],
        '海边\t2025\t电影':['https://media.example.org/25.jpg','乙',6.9,66],
        '海边\t2025\t剧集':['','丙',0,120],
        '海边新传\t2025\t电影':['','丁',9.8,1000]
    };
    const film={vod_name:'海边',vod_year:'2025',kind:'电影',searchRank:0};
    const classic={...film,vod_year:'2007'};
    const series={...film,kind:'剧集'};
    const related={...film,vod_name:'海边新传',searchRank:1};
    const rows=[film,classic,series,related];
    assert.equal(lib.cardData(film,index).actors,'乙');
    assert.equal(lib.cardData({...classic,vod_name:'海边（修复）',originalTitle:'海边'},index).score,9.1);
    assert.equal(lib.cardData(series,index).image,'');
    assert.equal(lib.cardData({...film,vod_year:'2024'},index).score,0);
    assert.deepEqual(lib.arrange(rows,'最热',index),[series,classic,film,related]);
    assert.deepEqual(lib.arrange(rows,'高分好评',index),[classic,related]);
    assert.deepEqual(lib.arrange(rows,'最新',index),[film,classic,series,related]);
});

test('带版本的片库首次复用浏览器缓存，并发查询共用下载，过期后重新验证',async()=>{
    let now=1000;
    const requests=[];
    const menu={dataset:{catalog:'js/catalog.json?v=abc123'},querySelectorAll:()=>[]};
    const ctx=vm.createContext({
        URL,AbortSignal,window:{},document:{querySelector:()=>menu},
        Date:class extends Date {static now(){return now;}},
        fetch:async (url,options)=>{
            requests.push([url,options.cache]);
            return {ok:true,json:async()=>({ruyi:[['1','测试片','2025','电影','喜剧片']]})};
        },localStorage:{getItem:key=>key==='viewingHistory'?'[]':null}
    });
    for (const script of ['config','library','search','catalog']) vm.runInContext(read(script+'.js'),ctx);
    const lib=vm.runInContext('OpenCatalog',ctx);
    const lookup=()=>lib.lookup(['ruyi'],'测试片');
    const results=await Promise.all([lookup(),lookup()]);
    assert.ok(results.every(x=>x.length===1));
    assert.deepEqual(requests,[['/js/catalog.json?v=abc123','default']]);
    now+=900001;
    await lookup();
    assert.deepEqual(requests[1],['/js/catalog.json?v=abc123','no-cache']);
});

test('备用线路只读已加载片库，严格保留年份、类别和语言版本',async()=>{
    const {lib}=setup({wsy:[
        ['1','奇怪的她','2014','电影','喜剧片','',''],
        ['2','奇怪的她2014','2014','电影','喜剧片','',''],
        ['3','奇怪的她','2015','电影','喜剧片','',''],
        ['4','奇怪的她','2014','剧集','日剧','',''],
        ['5','奇怪的她粤语','2014','电影','喜剧片','',''],
        ['6','奇怪的她','2014','电影','喜剧片','','预告片']
    ]});
    const film={title:'奇怪的她2014',year:'2014',kind:'电影'};
    assert.equal(lib.cachedLines(film).length,0);
    await lib.lookup(['wsy'],'奇怪的她');
    assert.deepEqual(Array.from(lib.cachedLines(film),r=>r.vod_id),['1','2']);
    assert.equal(lib.cachedLines({...film,title:'奇怪的她国语'}).length,0);
});
