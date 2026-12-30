// 已经从主屏幕或 Android 客户端进入时，隐藏重复安装入口。
if (navigator.standalone || window.matchMedia('(display-mode: standalone)').matches ||
        navigator.userAgent.includes('LibreTVApp/')) {
    document.querySelectorAll('[data-install]').forEach(link => { link.hidden = true; });
}
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/service-worker.js').catch(error => {
            console.warn('离线提示未启用', error);
        });
    });
}
