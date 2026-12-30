import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

function setup() {
    const tab = vm.createContext({window:{fetch(){}}, URL, URLSearchParams, performance});
    const scripts = ['api','search','quality','source-quality'].map(name =>
        readFileSync(new URL('../js/'+name+'.js', import.meta.url), 'utf8'));
    const api = vm.runInContext(scripts.join('\n')+'\nSourceQuality', tab);
    return {tab, api};
}

const hd = {width:1280, height:720};
const full = {width:1920, height:1080};
const uhd = {width:3840, height:2160};
const hit = {source_code:'a', vod_id:'123', vod_name:'测试片', vod_year:'2025'};
const film = {title:'测试片', year:'2025', count:3, index:1, number:2, matches:[hit]};

test('实测像素与清单标注分开，同尺寸多码率只列一次',async()=>{
    const {api,tab}=setup();
    tab.probeDecodedResolution=async()=>({levels:[full,hd,hd,{width:0,height:0}]});
    const declared=await api.measure({url:'a'});
    assert.equal(declared.decoded,false);
    assert.deepEqual(Array.from(declared.levels,api.size),['1920×1080','1280×720']);
    tab.probeDecodedResolution=async()=>({...uhd,decoded:true});
    const measured=await api.measure({url:'a'});
    assert.equal(measured.decoded,true);
    assert.equal(api.label(measured.levels[0]),'4K · 3840×2160');
});

test('换源校验搜索与详情中的片名和年份，排除同名翻拍及解说', () => {
    const {api} = setup();
    assert.ok(api.matches(film,hit,{title:'《测试片》',year:2025}));
    assert.ok(api.matches(film,{...hit,vod_name:'测试片（2025）'},{title:'测试片2025',year:2025}));
    assert.ok(!api.matches(film,{...hit,vod_name:'测试片2024'},{year:2025}));
    assert.ok(!api.matches(film,hit,{title:'测试片2'}));
    assert.ok(!api.matches(film,hit,{year:2008}));
    assert.ok(!api.matches(film,{...hit,vod_year:'2024'}));
    assert.ok(!api.matches(film,hit,{type:'电影解说'}));
    assert.ok(!api.matches(film,{...hit,vod_id:undefined}));
});

test('换到集号倒序的线路后仍按正确方向连播，越界停止',()=>{
    const {api}=setup();
    assert.equal(api.adjacent([3,2,1],3,1,1),0);
    assert.equal(api.adjacent([3,2,1],3,0,1),-1);
    assert.equal(api.adjacent([3,2,1],3,1,-1),2);
    assert.equal(api.adjacent([3,2,1],3,2,-1),-1);
    assert.equal(api.adjacent([null,2,1],3,1,1),-1);
    assert.equal(api.adjacent([null,2,1],3,1,-1),2);
    assert.equal(api.adjacent(undefined,1,0,-1),-1);
});

test('解析集号与地址保持对齐，换源时按集号处理倒序和缺集', () => {
    const {api,tab} = setup();
    const data = tab.pickBestPlaySource({vod_play_url:'第03集$https://test/3#第1集$invalid#EP02$https://test/2#1$https://test/1'});
    assert.deepEqual([...data.episodeNumbers],[3,2,1]);
    const find = numbers => api.episodeIndex(film,{episodes:numbers.map(n=>'https://test/'+n),videoInfo:{episodeNumbers:numbers}});
    assert.equal(find([2,1]),0);
    assert.equal(find([3,1]),-1);
    assert.equal(find([1,2,2]),-1);
    assert.equal(find([null]),-1);
    assert.equal(find([null,null,null]),1);
});

test('使用已选同名结果的编号，只检测目标集的播放地址',async () => {
    const {api,tab} = setup();
    tab.API_SITES = {a:{name:'线路甲'}};
    tab.fetch = async (path,{signal}) => {
        assert.equal(path,'/api/detail?id=123&source=a&allLines=1');
        assert.equal(signal.aborted,false);
        return {ok:true,json:async()=>({episodes:['https://test/2','https://test/1'],videoInfo:{episodeNumbers:[2,1]}})};
    };
    const probes = [];
    tab.probeDecodedResolution = async url => { probes.push(url); return {...full,levels:[full,hd]}; };
    const {signal} = new AbortController();
    const [choice] = await api.discover('a',film,signal);
    const result = await api.measure(choice,signal);
    assert.deepEqual(probes,['https://test/2']);
    assert.equal(result.index,0);
    assert.equal(result.levels.length,2);
});

test('按真实尺寸合并线路，保留多档，优先检测耗时短的独立地址', () => {
    const {api} = setup();
    const entries = [
        {url:'a',levels:[full,hd],ms:50}, {url:'b',levels:[full,full],ms:10},
        {url:'c',levels:[uhd],ms:22}, {url:'d',levels:[uhd],failed:true},
        {url:'e',levels:[hd],embed:{}}, {url:'f',levels:[{height:2160}]}
    ];
    const groups = api.groups(entries);
    assert.deepEqual(Array.from(groups,api.label),['4K · 3840×2160','1080P · 1920×1080','720P · 1280×720']);
    assert.deepEqual(Array.from(groups[1].options,r=>r.url),['b','a']);
    assert.equal(groups[2].options.length,1);
    assert.equal(groups[0].options.length,1);
});

test('同一资源站的多线路按本集匹配，过滤网页、当前地址、重复和缺集线路', async () => {
    const {api,tab} = setup();
    const selected = tab.pickBestPlaySource({
        vod_play_from:'web$$$m3u8$$$m3u8$$$m3u8$$$m3u8',
        vod_play_url:['2$https://test/web','2$https://test/current.m3u8',
            'EP02$https://test/new.m3u8#EP01$https://test/first.m3u8',
            '2$https://test/new.m3u8','1$https://test/first.m3u8'].join('$$$')
    });
    assert.equal(selected.extraLines.length,3);
    tab.API_SITES = {a:{name:'线路甲'}};
    tab.fetch = async () => ({ok:true,json:async()=>({
        episodes:selected.episodes, extraLines:selected.extraLines,
        videoInfo:{episodeNumbers:selected.episodeNumbers,play_source_index:selected.sourceIndex}
    })});
    const result = await api.discover('a',{...film,source:'a',id:'123',url:'https://test/current.m3u8'},
        new AbortController().signal);
    assert.equal(result.length,1);
    assert.equal(result[0].url,'https://test/new.m3u8');
    assert.equal(result[0].index,0);
    assert.deepEqual([...result[0].data.videoInfo.episodeNumbers],[2,1]);
});

test('同一列表中的 HD 和 4K 支持正片换线，当前地址不作为备用或下一集',async()=>{
    const {api,tab}=setup();
    const line=tab.pickBestPlaySource({vod_play_url:'HD$https://test/plain.m3u8#4K$https://test/high.m3u8'});
    tab.API_SITES={a:{name:'甲'}};
    tab.fetch=async()=>({ok:true,json:async()=>({episodes:line.episodes,extraLines:line.extraLines,
        videoInfo:{title:film.title,year:film.year,type:'电影',play_source_index:line.sourceIndex,
            episodeNumbers:line.episodeNumbers,episodeLabels:line.episodeLabels}})});
    const movie={...film,kind:'电影',number:0,index:0,count:1,url:'https://test/high.m3u8'};
    const choices=await api.discover('a',movie,new AbortController().signal);
    assert.equal(choices.length,1);
    assert.equal(choices[0].url,'https://test/plain.m3u8');
    assert.equal(choices[0].data.episodes.length,1);
    assert.equal(choices[0].data.videoInfo.episodeLabels[0],'源标 HD');
});

test('首选失效或尺寸虚标时同档回退，不删除仍有效的其他档位', async () => {
    const {api} = setup();
    const entries = [{levels:[full,hd]},{levels:[full]},{levels:[full]}];
    let n=0;
    const result=await api.verify(entries,full,new AbortController().signal,async()=>{
        if (++n === 1) throw new Error('offline');
        return n===2 ? hd : full;
    });
    assert.equal(result.entry,entries[2]);
    assert.equal(entries[1].failed,true);
    assert.deepEqual(entries[0].levels,[hd]);
});

test('离开面板立即取消试播，不切换也不将中止误判为失效',async () => {
    const {api} = setup();
    const entry={levels:[full]};
    const controller = new AbortController();
    const result=await api.verify([entry], full, controller.signal, async()=>{controller.abort();return full;});
    assert.equal(result,undefined);
    assert.deepEqual(entry,{levels:[full]});
});

test('进度不能落在片尾之后，预告和时长相差较大的剪辑版不接续', () => {
    const {api} = setup();
    assert.ok(api.compatibleDuration(7200,7140,600));
    for (const duration of [Infinity,NaN,120,4800,7500]) assert.ok(!api.compatibleDuration(7200,duration,12));
    assert.ok(!api.compatibleDuration(7200,7180,7190));
});

test('换源保留小于十秒的进度、目标集索引、指定档位和搜索返回地址', () => {
    const {api} = setup();
    const back = '/?s=测试片&foo=2';
    const entry={key:'a',hit,index:2,url:'https://test/2?x=1&y=2'};
    const {searchParams:q}=new URL(api.destination('https://example.org/player.html?returnUrl='+encodeURIComponent(back),
        film.title,entry,6.25,full));
    assert.equal(q.get('returnUrl'),back);
    assert.equal(q.get('position'),'6.25');
    assert.equal(q.get('quality'),'1920x1080');
    assert.equal(q.get('index'),'2');
    assert.equal(q.get('url'),entry.url);
});

test('换源校验只允许电影栏目声明的 4K 尾标，仍检查年份和语言',()=>{
    const {api}=setup();
    const tagged={title:'测试片4K',type:'4K电影',year:2025};
    assert.ok(api.matches(film,hit,tagged));
    assert.ok(!api.matches(film,hit,{...tagged,year:2022}));
    assert.ok(!api.matches(film,hit,{...tagged,type:'国产剧'}));
    assert.ok(!api.matches(film,hit,{...tagged,title:'测试片粤语4K'}));
});

test('同名同年有电影和剧集时只查目标类别，详情类别改变则不试播',async()=>{
    const {tab,api}=setup();
    tab.API_SITES={a:{name:'选中站点'}};
    const series={...film,kind:'剧集',matches:undefined,recovering:true};
    tab.searchByAPIAndKeyWord=async (key,title,options)=>{
        assert.equal(options.firstPage,true);
        return [{...hit,type_name:'剧情片',vod_id:'5'},{...hit,type_name:'国产剧',vod_id:'6',vod_remarks:'预告'},
            {...hit,type_name:'国产剧'}];
    };
    let type='国产剧';
    tab.fetch=async path=>{
        assert.equal(path,'/api/detail?id=123&source=a&allLines=1');
        return {ok:true,json:async()=>({episodes:['https://test/2','https://test/1'],
            videoInfo:{title:'测试片',type,year:'2025',episodeNumbers:[2,1]}})};
    };
    const {signal}=new AbortController();
    assert.equal((await api.discover('a',series,signal))[0].url,'https://test/2');
    type='动作片';
    assert.equal(await api.discover('a',series,signal),undefined);
});

test('多档清单的 4K 必须实测，不会把其它档位或同组线路也标为实测', async()=>{
    const {api,tab}=setup();
    const {signal}=new AbortController();
    const probes=[];
    tab.probeDecodedResolution=async (url,timeout,sig,options)=>{
        probes.push(options);
        if (options.allLevels) return {levels:[uhd,full]};
        assert.equal(sig,signal);
        assert.equal(options.sample,true);
        assert.equal(options.target,uhd);
        return {...uhd,playing:true,decoded:true};
    };
    const high=await api.measure({url:'A'},signal);
    const untested={url:'B',levels:[uhd,full],ms:0};
    const [large,normal]=api.groups([untested,high]);
    assert.equal(probes.length,2);
    assert.equal(large.confirmed,1);
    assert.equal(large.options[0].url,'A');
    assert.equal(normal.confirmed,0);
});

test('高档虚标时使用实际解码宽高，省流量和取消时不额外试播',async()=>{
    const {api,tab}=setup();
    let trials=0;
    tab.probeDecodedResolution=async (url,t,signal,options)=>{
        if (options.allLevels) return {levels:[uhd,full,hd]};
        trials++;
        return {...full,playing:true,decoded:true};
    };
    const job=new AbortController();
    const measure=()=>api.measure({url:'A'},job.signal);
    const entry=await measure();
    assert.equal(entry.decoded,true);
    assert.deepEqual(Array.from(entry.levels,api.size),['1920×1080','1280×720']);
    assert.equal(api.groups([entry])[0].confirmed,1);
    tab.navigator={connection:{saveData:true}};
    assert.equal((await measure()).decoded,false);
    tab.navigator.connection.saveData=false;
    job.abort();
    await measure();
    assert.equal(trials,1);
});

test('保留 HLS 之外的 MP4 和 WebM 直链，过滤网页并让播放标签跟随所选线路',async()=>{
    const {tab,api}=setup();
    tab.API_SITES={a:{name:'线路甲'}};
    const picked=tab.pickBestPlaySource({
        vod_play_from:'web$$$mp4$$$m3u8$$$webm',
        vod_play_url:['https://test/page','https://test/a.mp4?t=1','https://test/b.m3u8','https://test/c.webm'].join('$$$')
    });
    assert.equal(picked.sourceIndex,2);
    tab.fetch=async()=>({ok:true,json:async()=>({episodes:picked.episodes,extraLines:picked.extraLines,
        videoInfo:{play_source_name:picked.sourceLabel,play_source_index:picked.sourceIndex}})});
    const entries=await api.discover('a',{...film,preview:true,allLines:true},new AbortController().signal);
    assert.deepEqual(Array.from(entries,e=>e.data.videoInfo.play_source_name),['m3u8','mp4','webm']);
    assert.deepEqual(Array.from(entries,e=>e.url),['https://test/b.m3u8','https://test/a.mp4?t=1','https://test/c.webm']);
});

test('自动连播不跳过缺集、重号或花絮，纯无编号清单仍可按顺序切换',()=>{
    const {api}=setup();
    for (const list of [[1,3],[1,2,2],[1,1,2],[1,null,3],[null,1,2]]) {
        assert.equal(api.adjacent(list,list.length,0,1),-1);
    }
    assert.equal(api.adjacent([1,null,2],3,0,1),2);
    assert.equal(api.adjacent([3,1],2,0,-1),-1);
    assert.equal(api.adjacent([null,null],2,0,1),1);
});

test('剧集手动换线也不能根据列表下标猜测缺失的集号',()=>{
    const {api}=setup();
    const current={...film,kind:'剧集'};
    const find=(number,numbers)=>api.episodeIndex({...current,number},
        {episodes:['a','b','c'],videoInfo:{episodeNumbers:numbers}});
    assert.equal(find(2,[null,null,null]),-1);
    assert.equal(find(undefined,[1,2,3]),-1);
    assert.equal(find(2,[2,1,3]),0);
});

test('跨站补查只剥离片名末尾同年尾标，核对时排除翻拍和其他语言版',async()=>{
    const {tab,api}=setup();
    const movie={title:'奇怪的她2014',year:'2014',kind:'电影',count:1,index:0,recovering:true};
    assert.equal(api.searchTitle(movie),'奇怪的她');
    for (const title of ['1917','2014','20242014','大赛2024','X22014','奇怪的她2014粤语']) {
        assert.equal(api.searchTitle({...movie,title}),title);
    }
    tab.API_SITES={a:{name:'测试'}};
    tab.searchByAPIAndKeyWord=async(key,term)=>{
        assert.equal(term,'奇怪的她');
        const row={vod_name:term,vod_year:'2014',type_name:'喜剧片'};
        return [{...row,vod_id:'1',vod_year:'2026'},{...row,vod_id:'2',vod_name:term+'国语'},{...row,vod_id:'3'}];
    };
    tab.fetch=async path=>{
        assert.match(path,/id=3&/);
        return {ok:true,json:async()=>({episodes:['https://media.example/film.m3u8'],
            videoInfo:{title:'奇怪的她',year:'2014',type:'喜剧片'}})};
    };
    const lines=await api.discover('a',movie,new AbortController().signal);
    assert.equal(lines[0].hit.vod_id,'3');
});
