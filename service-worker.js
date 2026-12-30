self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

// 只为站内页面导航提供网络故障提示。不缓存访问配置、接口响应和视频。
self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.mode !== 'navigate' || request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin ||
        !/^\/(?:(?:index|player|watch|about|install)(?:\.html)?|s=[^/]*)?$/.test(url.pathname)) return;
    event.respondWith(fetch(request).catch(() => new Response(`<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>LibreTV · 暂时离线</title>
<style>body{margin:14vh 8%;color:#213931;text-align:center;font:16px/1.6 system-ui}
button{padding:10px 24px;background:#116653;color:white;border:0;border-radius:6px;font:inherit}</style>
<h1>LibreTV</h1><p>暂时无法连接，请检查网络后重试。</p>
<button onclick="location.reload()">重新连接</button></html>`, {
        status: 503, headers: { 'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store' }
    })));
});
