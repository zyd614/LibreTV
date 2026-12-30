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
