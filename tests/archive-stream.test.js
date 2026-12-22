import assert from 'node:assert/strict';
import test from 'node:test';
import { archiveRange, isArchiveStream } from '../js/archive-stream.js';
import { onRequest } from '../functions/proxy/[[path]].js';

const film='https://archive.org/download/public-film/Feature%20Film.mkv';

test('Cloudflare 原片请求在读取分段之前先验证站内鉴权',async()=>{
    const request=new Request('https://example.test/proxy/'+encodeURIComponent(film),{headers:{Range:'bytes=0-'}});
    const response=await onRequest({request,env:{PASSWORD:'local-test'}});
    assert.equal(response.status,401);
});

test('仅允许馆方 HTTPS 原片和单区间请求',async()=>{
    assert.equal(isArchiveStream(film),true);
    assert.equal(isArchiveStream(film.replace('.mkv','.m2ts')),true);
    const noRequest=()=>assert.fail('不应发出请求');
    for (const url of [film+'?a=b',film.replace('https:','http:'),film.replace('archive.org','archive.org.example.org'),
        film.replace('download','metadata'),film.replace('.mkv','.mp4'),film.replace('%20','%2F')]) {
        assert.equal((await archiveRange(url,'bytes=0-',undefined,noRequest)).status,400);
    }
    for (const range of [null,'bytes=-100','bytes=12-11','bytes=0-3,4-5','bytes=9007199254740992-']) {
        assert.equal((await archiveRange(film,range,undefined,noRequest)).status,416);
    }
});

test('原片不缓存，限制单次读取为 32 MiB 并透传上游流和取消信号',async()=>{
    const calls=[];
    const {signal}=new AbortController();
    const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array([7,8,9]));c.close();}});
    const result=await archiveRange(film,'bytes=100-',signal,async(url,options)=>{
        calls.push(url);
        assert.equal(options.signal,signal);
        assert.equal(options.redirect,'manual');
        assert.deepEqual(options.headers,{Range:'bytes=100-33554531','Accept-Encoding':'identity'});
        if (url===film) return Response.redirect('https://dn123.us.archive.org/0/items/movie.mkv');
        return new Response(stream,{status:206,headers:{'Content-Range':'bytes 100-102/103','Set-Cookie':'name=value'}});
    });
    assert.equal(calls.length,2);
    assert.equal(result.status,206);
    assert.equal(result.body,stream);
    assert.equal(result.headers.get('Content-Range'),'bytes 100-102/103');
    assert.equal(result.headers.get('Set-Cookie'),null);
    assert.match(result.headers.get('Cache-Control'),/no-store/);
    assert.deepEqual([...await result.bytes()],[7,8,9]);
});

test('忽略 Range、响应区间不匹配、非馆方跳转均会被拒绝',async()=>{
    for (const upstream of [new Response('full file'),
        new Response('wrong offset',{status:206,headers:{'Content-Range':'bytes 0-2/30'}}),
        new Response('oversized',{status:206,headers:{'Content-Range':'bytes 1-7/30'}}),
        Response.redirect('https://archive.org.example.com/other'),
        Response.redirect('http://node.archive.org/other')]) {
        let requests=0;
        const result=await archiveRange(film,'bytes=1-3',undefined,()=>{ requests++;return upstream; });
        assert.equal(result.status,502);
        assert.equal(requests,1);
    }
    const end=await archiveRange(film,'bytes=100-',undefined,()=>new Response(null,{status:416}));
    assert.equal(end.status,416);
});

test('4K 原片使用馆方指定的分区和完整文件名',async()=>{
    const path='charade-1963-4k-uhd-rip/Charade%20(1963)%20%5B4K%20Rip%5D.mkv';
    const calls=[];
    const result=await archiveRange('https://archive.org/download/'+path,'bytes=0-2',undefined,async target=>{
        calls.push(target);
        return new Response('abc',{status:206,headers:{'Content-Range':'bytes 0-2/81284651124'}});
    });
    assert.deepEqual(calls,['https://ia801009.us.archive.org/25/items/'+path]);
    assert.equal(result.status,206);
});

test('馆方优先节点失效时回到原始下载地址',async()=>{
    const url='https://archive.org/download/Night.Of.The.Living.Dead_1080p/NightOfTheLivingDead.m2ts';
    const calls=[];
    const result=await archiveRange(url,'bytes=0-2',undefined,async target=>{
        calls.push(target);
        if (target!==url) return new Response(null,{status:404});
        return new Response('abc',{status:206,headers:{'Content-Range':'bytes 0-2/100'}});
    });
    assert.equal(calls.length,2);
    assert.match(calls[0],/^https:\/\/dn\d+\.us\.archive\.org\/0\/items\//);
    assert.equal(calls[1],url);
    assert.equal(await result.text(),'abc');
});
