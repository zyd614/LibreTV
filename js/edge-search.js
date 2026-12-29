// 仅由已鉴权的 Pages Function 使用。只共享公开的内置 HTTPS 目录，不共享自定义参数。
import {sha256} from './sha256.js';

const endpoints=new Set([
    ...[
        'cj.rycjapi.com','cj.rytvapi.com','bfzyapi.com','tyyszy.com','zy.xmm.hk',
        'json.heimuer.xyz','360zy.com','www.iqiyizyapi.com','wolongzyw.com','cjhwba.com',
        'jszyapi.com','dbzy.tv','mozhuazy.com','www.mdzyapi.com','api.zuidapi.com',
        'yhzy.cc','m3u8.apiyhzy.com','api.apibdzy.com','api.wujinapi.me','wwzy.tv',
        'ikunzyapi.com','www.fantuan.tv','cj.lziapi.com','cj.lzcaiji.com','www.hongniuzy2.com',
        'www.huyaapi.com','api.changzhang.tv','mujiziyuan00.com','mujiziyuan01.com','lovedan.net',
        'caiji.xgzyapi.com','cdn.dzzyapi.com'
    ].map(host=>'https://'+host+'/api.php/provide/vod'),
    'https://jyzyapi.com/provide/vod',
    'https://api.yzzy-api.com/inc/apijson.php','https://api.1080zyku.com/inc/apijson.php'
]);

export function publicQuery(target) {
    try {
        const url=new URL(target);
        if (url.username || url.password || url.hash || !endpoints.has(url.origin+url.pathname.replace(/\/$/,''))) return false;
        const params=url.searchParams;
        const term=params.get('wd')?.trim();
        return params.get('ac')==='videolist' && !!term && term.length<=100 &&
            [...params.keys()].join(',')===(params.has('pg')?'ac,wd,pg':'ac,wd') &&
            (!params.has('pg') || /^[1-9]\d?$/.test(params.get('pg')));
    } catch { return false; }
}

function listing(text) {
    // 与浏览器的 parseCmsJson 保持一致，超长影片编号在解析前转换为字符串。
    const data=JSON.parse(text.replace(/"vod_id"\s*:\s*(-?\d{16,})(?=\s*[,}])|"(?:\\.|[^"\\])*"/g,
        (match,id)=>id ? '"vod_id":"'+id+'"' : match));
    if (!Array.isArray(data?.list)) return;
    const list=[];
    for (const row of data.list) {
        if (!row || row.vod_id==null || typeof row.vod_name!=='string' || !row.vod_name.trim()) continue;
        const {vod_id,vod_name,vod_year,vod_alias,vod_sub,vod_area,vod_remarks,type_id,type_name,vod_class,vod_total,
            vod_play_from,vod_play_note,vod_pic,qualityTags}=row;
        list.push({vod_id,vod_name,vod_year,vod_alias,vod_sub,vod_area,vod_remarks,type_id,type_name,vod_class,vod_total,
            vod_play_from,vod_play_note,vod_pic,qualityTags});
    }
    if (data.list.length && !list.length) return;
    return {code:data.code,pagecount:Number(data.pagecount)||1,list};
}

export async function searchResponse(context,target,fetchPage,cache=globalThis.caches?.default) {
    const {request}=context;
    const mode=request.headers.get('X-LibreTV-Search');
    if (request.method!=='GET' || !['list','refresh'].includes(mode) || !publicQuery(target)) return;
    const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'};
    const result=body=>new Response(body,{headers});
    const key=new URL('/proxy/.listing-v1/'+await sha256(target),request.url).href;
    if (mode==='list' && cache) {
        try {
            const hit=await cache.match(key);
            if (hit) return result(hit.body);
        } catch { /* 缓存故障时直接读取来源 */ }
    }
    const page=await fetchPage(target);
    if (page.isBinary) return new Response(null,{status:502,headers});
    if (page.content.length>4*1024*1024) return result(page.content);
    let data;
    try { data=listing(page.content); } catch { /* 非法数据交给前端的镜像重试处理 */ }
    if (!data) return new Response(null,{status:502,headers});
    const body=JSON.stringify(data);
    const meta=page.responseHeaders;
    if (cache && data.code!==0 && data.code!=='0' && data.list.length && body.length<=131072 && !page.redirected &&
        !meta.has('Set-Cookie') && (!meta.has('Vary') || /^accept-encoding$/i.test(meta.get('Vary'))) &&
        !/private|no-store|no-cache|max-age\s*=\s*0\b/i.test(meta.get('Cache-Control')||'')) {
        const entry=new Response(body,{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=30'}});
        context.waitUntil(Promise.resolve().then(()=>cache.put(key,entry)).catch(()=>{}));
    } else if (cache && mode==='refresh') {
        context.waitUntil(Promise.resolve().then(()=>cache.delete(key)).catch(()=>{}));
    }
    return result(body);
}
