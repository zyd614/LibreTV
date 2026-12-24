// 页面加载后显示弹窗脚本
document.addEventListener('DOMContentLoaded', function() {
    // 弹窗显示脚本
    // 检查用户是否已经看过声明
    const hasSeenDisclaimer = localStorage.getItem('hasSeenDisclaimer');
    
    if (!hasSeenDisclaimer) {
        // 显示弹窗
        const disclaimerModal = document.getElementById('disclaimerModal');
        const showDisclaimer = () => { disclaimerModal.style.display = 'flex'; };
        if (window.isPasswordVerified() && !window.isPasswordRequired()) showDisclaimer();
        else document.addEventListener('passwordVerified', showDisclaimer, { once: true });
        
        // 添加接受按钮事件
        document.getElementById('acceptDisclaimerBtn').addEventListener('click', function() {
            // 保存用户已看过声明的状态
            localStorage.setItem('hasSeenDisclaimer', 'true');
            // 隐藏弹窗
            disclaimerModal.style.display = 'none';
        });
    }

    // 片库分享链接与首页共用密码和首次确认流程。
    function openCinemaLink() {
        if (!localStorage.getItem('hasSeenDisclaimer') || !window.isPasswordVerified() ||
            window.isPasswordRequired() || document.querySelector('.cinema-dialog[open],.catalog-dialog[open]')) return;
        if (location.hash==='#library') return OpenCatalog.open('电影');
        if (location.hash==='#shares') return OpenCatalog.open('网盘');
        if (['#cinema','#cinema-4k'].includes(location.hash)) document.getElementById('openCinema').click();
    }
    window.addEventListener('hashchange', openCinemaLink);
    document.addEventListener('passwordVerified', openCinemaLink);
    document.getElementById('acceptDisclaimerBtn').addEventListener('click', openCinemaLink);
    if (['#cinema','#cinema-4k','#library','#shares'].includes(location.hash)) return openCinemaLink();

    // 分享的搜索链接等验证和首次确认完成后再执行。
    const keyword = searchQueryFromUrl();
    if (!keyword || ['#live', '#live-satellite', '#live-world', '#live-4k'].includes(location.hash)) return;
    const submit = () => {
        document.getElementById('searchInput').value = keyword;
        search();
    };
    if (!hasSeenDisclaimer) {
        document.getElementById('acceptDisclaimerBtn').addEventListener('click', submit, { once: true });
    } else if (window.isPasswordVerified() && !window.isPasswordRequired()) {
        submit();
    } else {
        document.addEventListener('passwordVerified', submit, { once: true });
    }
});
