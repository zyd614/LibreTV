import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const bytes=path=>readFileSync(new URL('..'+path,import.meta.url));
const read=path=>bytes(path).toString('utf8');

test('主屏幕从首页独立启动，图标实际尺寸与声明一致',()=>{
    const manifest=JSON.parse(read('/manifest.json'));
    assert.equal(manifest.start_url,'/');
    assert.equal(manifest.scope,'/');
    assert.equal(manifest.display,'standalone');
    assert.match(read('/player.html'),/id="homeButton"[^>]*>\s*<img src="\/image\/brand\.svg\?v=/);
    const icons=manifest.icons.filter(i=>i.purpose!=='maskable');
    assert.deepEqual(icons.map(i=>i.sizes),['192x192','512x512']);
    for (const icon of [...manifest.icons,{src:'/image/apple-touch-icon.png',sizes:'180x180'}]) {
        const png=bytes(icon.src);
        assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),icon.sizes);
    }
    for (const name of ['index','about','player','install']) {
        const page=read('/'+name+'.html');
        assert.match(page,/rel="manifest" href="\/manifest\.json\?v=[a-f0-9]{10}"/);
        assert.match(page,/rel="apple-touch-icon"[^>]*href="\/image\/apple-touch-icon\.png\?v=[a-f0-9]{10}"/);
    }
});

test('浅色图标和主屏幕清单的缓存版本与文件内容一致',()=>{
    for (const page of ['index.html','about.html','player.html','install.html','manifest.json']) {
        const icons=read('/'+page).matchAll(/"(\/(?:image\/[\w.-]+\.(?:png|svg)|manifest\.json))\?v=(\w+)"/g);
        for (const [,path,version] of icons) {
            const source=path.endsWith('.png')?bytes(path):read(path).replace(/\r\n/g,'\n');
            assert.equal(version,createHash('sha256').update(source).digest('hex').slice(0,10),page+' '+path);
        }
    }
});

test('公开安装页提供 iPhone 操作说明，下载地址和 SHA-256 对应已签名的安装包',()=>{
    const html=read('/install.html');
    assert.match(read('/index.html'),/data-install href="\/install.html"/);
    assert.match(html,/添加到主屏幕/);
    assert.doesNotMatch(html,/passwordForm|__ENV__/);
    const [,file]=html.match(/href="(\/downloads\/LibreTV-[0-9.]+\.apk)" download/);
    const apk=bytes(file);
    assert.ok(apk.includes(Buffer.from('APK Sig Block 42')));
    assert.ok(html.includes(createHash('sha256').update(apk).digest('hex')));
    assert.ok(read('/_headers').includes(file+'\n') || read('/_headers').includes(file+'\r\n'));
});

test('断网提示只用于网页导航，下载、代理和视频请求直接交给浏览器',async()=>{
    const handlers={};
    const origin='https://tv.example';
    const self={location:{origin},addEventListener:(name,fn)=>{handlers[name]=fn;}};
    vm.runInNewContext(read('/service-worker.js'),{self,URL,Response,fetch:()=>Promise.reject(new Error('offline'))});
    function visit(path,mode='navigate'){
        let response;
        handlers.fetch({request:{url:new URL(path,origin).href,mode,method:'GET'},respondWith:r=>{response=r;}});
        return response;
    }
    for (const path of ['/','/player.html','/install','/s=test']) {
        const response=await visit(path);
        assert.equal(response.status,503);
        assert.match(await response.text(),/重新连接/);
    }
    for (const path of ['/downloads/LibreTV-1.0.1.apk','/proxy/example','/video.m3u8','https://other.example/']) {
        assert.equal(visit(path),undefined);
    }
    assert.equal(visit('/','cors'),undefined);
});

function liveEntry(hash='') {
    const events={},loads=[],groups=[],warnings=[];
    const listen=(name,callback)=>{events[name]=callback;};
    const location=new URL('https://site.example/'+hash);
    const attrs=new Map();
    const dialog={
        dataset:{tools:'tools',live:'live',landscape:'landscape'},open:false,
        setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k),hasAttribute:k=>attrs.has(k),
        addEventListener:listen,showModal(){this.open=true;},close(){this.open=false;events.close();}
    };
    const buttons={liveDialog:dialog,openLive:{},closeLive:{},acceptDisclaimerBtn:{addEventListener:listen}};
    const ctx={
        window:{isPasswordRequired:()=>false,isPasswordVerified:()=>false,addEventListener:listen},
        document:{getElementById:id=>buttons[id],addEventListener:listen},
        localStorage:{getItem:()=>null},location,history:{replaceState:()=>{location.hash='';}},
        Library:{async loadScript(path) {
            loads.push(path);
            if (path==='landscape') ctx.window.LandscapePlayer={};
            if (path==='live') ctx.window.LiveTV={open:group=>groups.push(group)};
        }},showToast:message=>warnings.push(message)
    };
    vm.runInNewContext(read('/js/index-page.js')+'\nsetupLiveEntry()',ctx);
    return {ctx,buttons,dialog,events,loads,groups,warnings};
}

test('首页不预载直播组件，分享链接在验证和确认完成后才加载，重开复用',async()=>{
    const html=read('/index.html');
    assert.doesNotMatch(html,/<script[^>]+src="js\/live(?:-tools)?\.js/);
    assert.match(html,/data-tools="js\/live-tools\.js\?v=\w+" data-live="js\/live\.js\?v=\w+"/);
    const {ctx,buttons,events,dialog,loads,groups}=liveEntry('#live-satellite');
    assert.deepEqual(loads,[]);
    ctx.window.isPasswordVerified=()=>true;
    events.passwordVerified();
    assert.deepEqual(loads,[]);
    ctx.localStorage.getItem=()=>true;
    events.click();
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(groups,['卫视']);
    assert.equal(dialog.hasAttribute('aria-busy'),false);
    buttons.closeLive.onclick();
    assert.equal(ctx.location.hash,'');
    await buttons.openLive.onclick();
    assert.deepEqual(groups,['卫视','全部']);
    assert.deepEqual(loads,['landscape','tools','live']);
});

test('加载中退出直播不会再弹出，脚本失败可直接重试',async()=>{
    const {ctx,buttons,dialog,groups,warnings}=liveEntry();
    ctx.window.isPasswordVerified=()=>true;
    ctx.localStorage.getItem=()=>true;
    const load=ctx.Library.loadScript;
    let finish;
    ctx.Library.loadScript=path=>path==='landscape'?load(path):new Promise(resolve=>{finish=resolve;});
    const opening=buttons.openLive.onclick();
    assert.ok(dialog.open && dialog.hasAttribute('aria-busy'));
    buttons.closeLive.onclick();
    finish();
    await opening;
    assert.deepEqual(groups,[]);
    assert.equal(dialog.open,false);
    ctx.Library.loadScript=async()=>{throw Error('offline');};
    await buttons.openLive.onclick();
    assert.equal(warnings.length,1);
    assert.equal(dialog.open,false);
    ctx.Library.loadScript=load;
    await buttons.openLive.onclick();
    assert.deepEqual(groups,['全部']);
});

test('直播横屏脚本失败时仍可选台，重开仅补载缺失的脚本',async()=>{
    const {ctx,buttons,groups,loads}=liveEntry();
    ctx.window.isPasswordVerified=()=>true;
    ctx.localStorage.getItem=()=>true;
    const load=ctx.Library.loadScript;
    ctx.Library.loadScript=async path=>{
        if (path==='landscape') throw Error('offline');
        return load(path);
    };
    await buttons.openLive.onclick();
    assert.deepEqual(groups,['全部']);
    buttons.closeLive.onclick();
    ctx.Library.loadScript=load;
    await buttons.openLive.onclick();
    assert.deepEqual(groups,['全部','全部']);
    assert.deepEqual(loads,['tools','live','landscape']);
});
