import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

function setup() {
    const store=new Map();
    const localStorage={
        getItem:key=>store.get(key)??null,
        setItem:(key,value)=>store.set(key,value),
        removeItem:key=>store.delete(key)
    };
    const ctx=vm.createContext({
        window:{},TextDecoder,URL,AbortController,setTimeout,clearTimeout,location:{origin:'https://tv.example'},
        localStorage,sha256:async value=>createHash('sha256').update(value).digest('hex')
    });
    for (const script of ['library','drive-library','drive-playback']) {
        vm.runInContext(readFileSync(new URL('../js/'+script+'.js',import.meta.url),'utf8'),ctx);
    }
    return {ctx,store,...vm.runInContext('({lib:DriveLibrary,play:DrivePlayback})',ctx)};
}

test('网盘多选按数字排序，忽略文档及本机无法解析相对分片的清单',async()=>{
    const {lib}=setup();
    const files=['第10集.mp4','第2集.mp4','剧照.png','视频.m3u8','字幕.srt','第3集.MKV']
        .map(name=>({name,size:42,lastModified:56}));
    const result=lib.localFiles(files);
    assert.deepEqual(Array.from(result,item=>item.name),['第2集.mp4','第3集.MKV','第10集.mp4']);
    const file=files[0];
    assert.equal(await lib.resumeKey({file}),await lib.resumeKey({file:{...file}}));
    assert.notEqual(await lib.resumeKey({file}),await lib.resumeKey({file:{...file,lastModified:57}}));
    const nested=dir=>lib.resumeKey({file:{...file,webkitRelativePath:dir+'/'+file.name}});
    assert.notEqual(await nested('季一'),await nested('季二'));
});

test('网盘进度忽略直链临时签名，保留剧集 ID，区分不同服务和文件版本',async()=>{
    const {lib,store}=setup();
    const url='https://files.example/片名.mp4?id=1&token=secret&expires=500';
    const key=await lib.resumeKey({url});
    assert.equal(key,await lib.resumeKey({url:'https://files.example/片名.mp4?sign=abc&id=1'}));
    assert.notEqual(key,await lib.resumeKey({url:url.replace('id=1','id=2')}));
    const entry={base:'https://cloud.example',path:'/影集/第1集.mp4',size:11,modified:'2025'};
    const remote=await lib.resumeKey(entry);
    assert.notEqual(remote,await lib.resumeKey({...entry,modified:'2026'}));
    assert.notEqual(remote,await lib.resumeKey({...entry,base:'https://other.example'}));
    lib.remember(remote,23,200);
    lib.remember(key,140,180);
    const raw=store.get('driveResumeV1');
    assert.doesNotMatch(raw,/example|片名|影集|secret|token|mp4|https/i);
    assert.deepEqual(Object.keys(JSON.parse(raw)[key]).sort(),['at','duration','position']);
    assert.equal(lib.resume(lib.saved(key),181),140);
    assert.equal(lib.resume(lib.saved(key),210),0);
    assert.equal(lib.resume(lib.saved(key),Infinity),0);
    lib.remember(remote,23,200,true);
    assert.equal(lib.saved(remote),undefined);
    lib.remember(key,1,180);
    assert.equal(lib.saved(key),undefined);
    lib.remember(key,179,180);
    assert.equal(lib.saved(key),undefined);
});

test('网盘进度最多保留最近 100 项，忽略过期及损坏的记录并支持清空',()=>{
    const {lib,store}=setup();
    const key=i=>String(i).padStart(64,'a');
    store.set('driveResumeV1','{bad');
    for (let i=0;i<=100;i++) lib.remember(key(i),3,12);
    const data=JSON.parse(store.get('driveResumeV1'));
    assert.equal(Object.keys(data).length,100);
    assert.equal(lib.saved(key(0)),undefined);
    data[key(1)].at-=91*86400000;
    data[key(2)].position='wrong';
    store.set('driveResumeV1',JSON.stringify(data));
    assert.equal(lib.saved(key(1)),undefined);
    assert.equal(lib.saved(key(2)),undefined);
    assert.equal(lib.saved(key(3)).position,3);
    lib.clear();
    assert.equal(store.size,0);
});

test('OpenList 只使用指定 HTTPS 服务，拒绝异常目录及普通分享页',()=>{
    const {lib,play}=setup();
    for (const address of ['https://tv.example','http://cloud.example','https://abc@cloud.example',
        'https://cloud.example/?secret','https://127.0.0.1','https://cloud.example/x%2Fy']) {
        assert.throws(()=>lib.connect(address),/HTTPS/);
    }
    for (const path of ['/a/../b','/a\\b','/./a','/a\nb']) assert.throws(()=>lib.pathOf(path),/无效/);
    assert.equal(lib.pathOf('///电视//喜剧/'),'/电视/喜剧');
    for (const host of ['pan.baidu.com','pan.quark.cn','www.alipan.com','drive.uc.cn'])
        assert.equal(play.mediaUrl('https://'+host+'/s/abc'),'');
    assert.ok(play.mediaUrl('https://files.example/1.m3u8?sign=expires'));
});

test('OpenList 分页列目录，选中后才取直链，刷新时重新取址并核对文件',async()=>{
    const {lib,ctx,store}=setup();
    const calls=[];
    const film={name:'1.mp4',size:24};
    const seed={...film,raw_url:'https://files.example/1.mp4?sign=secret'};
    const listing={content:[film,{name:'剧集',is_dir:true},{name:'../1.mp4'},{name:'1.txt'}],total:81};
    ctx.fetch=async(url,options)=>{
        const body=JSON.parse(options.body);
        calls.push([url,body]);
        assert.equal(options.credentials,'omit');
        assert.equal(options.headers.Authorization,'readonly');
        assert.equal(options.referrerPolicy,'no-referrer');
        assert.equal(options.redirect,'error');
        assert.equal(options.cache,'no-store');
        assert.equal(body.password,'pw');
        return Response.json({code:200,data:url.endsWith('/list')?listing:seed});
    };
    const api=lib.connect('https://cloud.example/drive/','readonly','pw');
    const {signal}=new AbortController();
    const {entries,more}=await api.list('/视频',1,signal);
    assert.deepEqual(Array.from(entries,it=>it.path),['/视频/1.mp4','/视频/剧集']);
    assert.ok(more);
    assert.equal(calls.length,1);
    assert.equal(calls[0][0],'https://cloud.example/drive/api/fs/list');
    assert.equal(calls[0][1].per_page,80);
    assert.equal(await api.resolve(entries[0],signal),seed.raw_url);
    await api.resolve(entries[0],signal,true);
    assert.equal(calls[1][0],'https://cloud.example/drive/api/fs/get');
    assert.deepEqual(calls.slice(1).map(([,req])=>req.refresh),[false,true]);
    await assert.rejects(api.resolve(entries[1],signal),/重新选择/);
    await assert.rejects(api.resolve({...entries[0],base:'https://other.example'},signal),/重新选择/);
    seed.size=90;
    await assert.rejects(api.resolve(entries[0],signal),/文件已变更/);
    seed.size=24;
    seed.name='2.mp4';
    await assert.rejects(api.resolve(entries[0],signal),/文件已变更/);
    seed.name=film.name;
    seed.raw_url='';
    await assert.rejects(api.resolve(entries[0],signal),/未提供视频直链/);
    assert.equal(store.size,0);
});

test('OpenList 遇到撤权、无数据或取消时不回显接口中的秘密',async()=>{
    const {lib,ctx}=setup();
    const api=lib.connect('https://cloud.example');
    const ctrl=new AbortController();
    ctx.fetch=async()=>Response.json({code:403,message:'secret'});
    await assert.rejects(api.list('/',1,ctrl.signal),e=>e.message.includes('访问被拒绝') && !e.message.includes('secret'));
    ctx.fetch=async()=>Response.json({code:200,data:{content:'x'}});
    await assert.rejects(api.list('/',1,ctrl.signal),/格式错误/);
    ctx.fetch=(_,init)=>new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(Error('secret'))));
    const pending=api.list('/',1,ctrl.signal);
    ctrl.abort();
    await assert.rejects(pending,/已取消/);
    await assert.rejects(api.list('/',1,ctrl.signal),/操作已取消/);
});
