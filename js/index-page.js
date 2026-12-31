// 片单和选源功能就绪即可显示，不等待直播与版本检测脚本。
window.HomeFilms?.showPrepared();

// 直播组件只在通过验证并打开直播时加载。加载期间可以直接关掉窗口。
const liveLinks=new Map([
    ['#live','全部'],['#live-satellite','卫视'],['#live-world','海外'],['#live-4k','4K']
]);
function setupLiveEntry() {
    const dialog=document.getElementById('liveDialog');
    let request=0;
    async function open(group) {
        if (!localStorage.getItem('hasSeenDisclaimer') || window.isPasswordRequired() || !window.isPasswordVerified()) return;
        const current=++request;
        // 横屏脚本失败时保留原生全屏，下次打开直播时再试。
        if (!window.LandscapePlayer) Library.loadScript(dialog.dataset.landscape).catch(()=>{});
        if (!window.LiveTV) {
            dialog.setAttribute('aria-busy','true');
            if (!dialog.open) dialog.showModal();
            try {
                await Library.loadScript(dialog.dataset.tools);
                if (current!==request || !dialog.open) return;
                await Library.loadScript(dialog.dataset.live);
                if (!window.LiveTV) throw Error();
            } catch {
                if (current===request && dialog.open) {
                    dialog.close();
                    showToast('直播加载失败，请重新打开直播','error');
                }
                return;
            } finally {
                if (current===request) dialog.removeAttribute('aria-busy');
            }
            if (current!==request || !dialog.open) return;
        }
        window.LiveTV.open(group);
        if (window.SiteNavigation?.keyboard() && document.activeElement===document.getElementById('closeLive')) {
            dialog.querySelector('#liveList [aria-current=true], #liveList button, #liveList a')?.focus({preventScroll:true});
        }
    }
    const fromLink=()=>{
        if (liveLinks.has(location.hash)) open(liveLinks.get(location.hash));
        else if (dialog.hasAttribute('aria-busy')) dialog.close();
    };
    document.getElementById('openLive').onclick=()=>open('全部');
    document.getElementById('closeLive').onclick=()=>dialog.close();
    dialog.addEventListener('close',()=>{
        if (dialog.open) return;
        request++;
        dialog.removeAttribute('aria-busy');
        if (liveLinks.has(location.hash)) history.replaceState(history.state,'',location.pathname+location.search);
    });
    window.addEventListener('hashchange',fromLink);
    window.addEventListener('pagehide',()=>{
        if (dialog.open && dialog.hasAttribute('aria-busy')) dialog.close();
    });
    document.addEventListener('passwordVerified',fromLink);
    document.getElementById('acceptDisclaimerBtn').addEventListener('click',fromLink);
    fromLink();
}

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

    setupLiveEntry();
    // 片库分享链接与首页共用密码和首次确认流程。
    function openCatalogLink() {
        if (!localStorage.getItem('hasSeenDisclaimer') || !window.isPasswordVerified() ||
            window.isPasswordRequired() || document.querySelector('.catalog-dialog[open]')) return;
        if (location.hash==='#library') return OpenCatalog.open('电影');
        if (location.hash==='#shares') return OpenCatalog.open('网盘');
    }
    window.addEventListener('hashchange', openCatalogLink);
    document.addEventListener('passwordVerified', openCatalogLink);
    document.getElementById('acceptDisclaimerBtn').addEventListener('click', openCatalogLink);
    if (['#library','#shares'].includes(location.hash)) return openCatalogLink();

    // 分享的搜索链接等验证和首次确认完成后再执行。
    const keyword = searchQueryFromUrl();
    if (!keyword || liveLinks.has(location.hash)) return;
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
