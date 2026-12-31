// 按屏幕中的方向和距离找下一项，优先保持行、列对齐。
function directionCost(from, to, key) {
    const horizontal=key==='ArrowLeft'||key==='ArrowRight';
    const sign=key==='ArrowLeft'||key==='ArrowUp' ? -1 : 1;
    const near=horizontal?'left':'top', far=horizontal?'right':'bottom';
    const low=horizontal?'top':'left', high=horizontal?'bottom':'right';
    const distance=sign*(to[near]+to[far]-from[near]-from[far])/2;
    if (distance<2) return Infinity;
    const across=Math.abs(to[low]+to[high]-from[low]-from[high])/2;
    const gap=Math.max(0,to[low]-from[high],from[low]-to[high]);
    const forward=sign===1?to[near]-from[far]:from[near]-to[far];
    if (forward < -2 && gap>0) return Infinity;
    return Math.max(0,forward) + distance*.08 + gap*3 + (gap>0?60:0) + across*.35;
}

// 片库和搜索结果为等宽网格。最后一行未铺满时停在该行末尾。
function gridStep(index,count,columns,key) {
    if (columns<1 || index<0 || index>=count) return -1;
    const col=index%columns;
    if (key==='ArrowLeft') return col>0 ? index-1 : -1;
    if (key==='ArrowRight') return col+1<columns && index+1<count ? index+1 : -1;
    if (key==='ArrowUp') return index>=columns ? index-columns : -1;
    if (key==='ArrowDown' && index-col+columns<count) return Math.min(count-1,index+columns);
    return -1;
}

// 只返回本站的浏览页。旧分享链接曾对 returnUrl 额外编码一次。
function playerReturnPage(href, referrer, previous, home=false) {
    const current=new URL(href);
    function page(value) {
        if (!value) return;
        try {
            if (/^(?:https?%3a|%2f)/i.test(value)) value=decodeURIComponent(value);
            const url=new URL(value,current.origin);
            if (url.origin===current.origin && !url.username && !url.password &&
                /^\/(?:index(?:\.html)?|about(?:\.html)?|s=[^/]*)?$/.test(url.pathname)) return url;
        } catch {}
    }
    const target=(!home && (page(current.searchParams.get('returnUrl')) || page(referrer))) ||
        new URL('/',current.origin);
    // 可读取前一条历史时以它为准。旧版 WebView 的 referrer 不含锚点。
    const prior=page(previous ?? referrer);
    const back=!!prior && (prior.href===target.href || (previous==null && !home &&
        prior.pathname===target.pathname && prior.search===target.search));
    return {href:target.href,back};
}

// 只接管向面板外侧的单指横滑。竖向滚动、双指缩放和表单手势交还给浏览器。
function bindPanelSwipe(panel, direction, mobile) {
    let start;
    function reset() {
        if (start?.dragging) {
            panel.classList.remove('dragging');
            panel.style.removeProperty('transform');
        }
        start=null;
    }
    panel.addEventListener('touchstart',event=>{
        reset();
        if (!mobile.matches || event.touches.length!==1 || !panel.classList.contains('show') ||
            event.target.closest('input,textarea,select,[contenteditable],[role=slider]')) return;
        const touch=event.touches[0];
        start={x:touch.clientX,y:touch.clientY,width:panel.clientWidth};
    },{passive:true});
    panel.addEventListener('touchmove',event=>{
        if (!start) return;
        if (event.touches.length!==1 || !panel.classList.contains('show')) return reset();
        const touch=event.touches[0];
        const dx=direction*(touch.clientX-start.x);
        const dy=Math.abs(touch.clientY-start.y);
        if (!start.dragging) {
            if (Math.max(Math.abs(dx),dy)<10) return;
            if (dx<dy*1.5 || !event.cancelable) return reset();
            start.dragging=true;
            panel.classList.add('dragging');
        }
        if (event.cancelable) event.preventDefault();
        const distance=Math.max(0,Math.min(dx,start.width));
        panel.style.transform='translateX('+direction*distance+'px)';
    },{passive:false});
    panel.addEventListener('touchend',event=>{
        if (start?.dragging && !event.touches.length &&
            direction*(event.changedTouches[0].clientX-start.x)>=start.width*.25) {
            panel.classList.remove('show');
        }
        reset();
    },{passive:true});
    panel.addEventListener('touchcancel',reset,{passive:true});
    mobile.addEventListener('change',reset);
    return reset;
}

if (typeof document!=='undefined') {
    window.SiteNavigation=(()=>{
        const byId=id=>document.getElementById(id);
        const html=document.documentElement;
        const tv=()=>html.dataset.tv==='on';
        const player=!!byId('playerContainer');
        const controls='button,a[href],input,select,textarea,summary,video[controls],[tabindex]';
        const editable='textarea,input:not([type=checkbox]):not([type=radio]):not([type=range]),[contenteditable]';
        const panels=['historyPanel','settingsPanel'].map(byId).filter(Boolean);
        const overlays=['passwordModal','disclaimerModal','messageBoxModal','modal',...panels.map(p=>p.id)];
        const shown=el=>el && el.getClientRects().length && getComputedStyle(el).visibility==='visible';
        function active() {
            const dialogs=document.querySelectorAll('dialog[open]');
            return dialogs[dialogs.length-1] || overlays.map(byId).find(el=>el && !el.inert && shown(el)) || document.body;
        }
        const available=el=>el.tabIndex>=0 && !el.matches(':disabled') &&
            !el.closest('[inert],dialog:not([open]),[aria-hidden=true]') && shown(el);
        const targets=root=>Array.from(root.querySelectorAll(controls)).filter(available);
        let keyboard=false;
        document.addEventListener('pointerdown',()=>{keyboard=false;},{capture:true,passive:true});

        function focus(el) {
            if (!el) return;
            el.focus({preventScroll:true});
            el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
        }
        function layout(enabled) {
            if (enabled) html.dataset.tv='on';
            else delete html.dataset.tv;
            if (byId('tvControls')) byId('tvControls').hidden=!enabled;
            if (byId('tvMode')) byId('tvMode').checked=enabled;
        }
        layout(tv());
        if (byId('tvMode')) byId('tvMode').onchange=e=>{
            const enabled=e.target.checked;
            layout(enabled);
            try { localStorage.setItem('tvMode',String(enabled)); }
            catch { showToast('显示设置仅本次生效','info'); }
        };
        if (player) {
            byId('tvPlayback').onclick=()=>art?.toggle();
            byId('tvFullscreen').onclick=()=>{ if (art) togglePlayerFullscreen(); };
        }
        window.addEventListener('storage',e=>{if (e.key==='tvMode') layout(e.newValue==='true');});

        const nav=byId('quickNav');
        const mobile=nav && window.matchMedia('(max-width:630px)');
        if (nav) {
            const home=byId('mobileHome'), search=byId('mobileSearch'), results=byId('resultsArea');
            byId('panelShade').onclick=()=>panels.forEach(panel=>panel.classList.remove('show'));
            home.onclick=()=>resetToHome();
            search.onclick=()=>{
                const input=byId('searchInput');
                window.scrollTo(0,0);
                input.focus({preventScroll:true});
                input.select();
            };
            function updatePage() {
                const searching=!results.classList.contains('hidden');
                (searching?home:search).removeAttribute('aria-current');
                (searching?search:home).setAttribute('aria-current','page');
            }
            new MutationObserver(updatePage).observe(results,{attributes:true,attributeFilter:['class']});
            updatePage();
        }

        // 隐藏的侧栏不参与 Tab 和遥控器导航。关闭后回到打开它的控件。
        for (const el of [...panels,byId('modal'),byId('disclaimerModal')].filter(Boolean)) {
            const panel=panels.includes(el);
            const trigger=panel && nav?.querySelector('[aria-controls="'+el.id+'"]');
            const resetDrag=panel && mobile && bindPanelSwipe(el,el.id==='historyPanel'?-1:1,mobile);
            let previous,wasOpen=false;
            function refresh() {
                const open=panel ? el.classList.contains('show') : !!shown(el);
                if (panel) {
                    el.inert=!open;
                    el.setAttribute('aria-hidden',String(!open));
                    trigger?.setAttribute('aria-expanded',String(open));
                    if (!open && resetDrag) resetDrag();
                }
                if (wasOpen===open) return;
                wasOpen=open;
                if (!open) {
                    if (keyboard && previous?.isConnected && active().contains(previous) && available(previous))
                        previous.focus({preventScroll:true});
                    return;
                }
                previous=document.activeElement;
                if (active()!==el || el.contains(previous)) return;
                const first=el.querySelector('#acceptDisclaimerBtn,.version-actions .action-primary,.episode-btn,#tvMode,#historySearch');
                const start=first || targets(el)[0];
                if (keyboard || el.id==='disclaimerModal') start?.focus({preventScroll:true});
            }
            new MutationObserver(refresh).observe(el,{attributes:true,attributeFilter:['class','style']});
            refresh();
        }
        byId('liveDialog')?.addEventListener('focusin',function enter(){
            if (keyboard && !this.dataset.started) {
                this.dataset.started='1';
                queueMicrotask(()=>{
                    if (this.open) focus(this.querySelector('#liveList [aria-current=true]') || this.querySelector('#liveList button, #liveList a'));
                });
            }
        });
        byId('liveDialog')?.addEventListener('close',()=>delete byId('liveDialog').dataset.started);

        function back(root) {
            if (window.LandscapePlayer?.active && (root.id==='liveDialog' || root===document.body)) {
                window.LandscapePlayer.exit();
                return true;
            }
            if (document.fullscreenElement) return false;
            if (document.querySelector('.art-fullscreen-web')) {
                if (!player || !art) return false;
                art.fullscreenWeb=false;
                return true;
            }
            // Android WebView 将系统返回键交给顶层文档。先处理续播窗口内的弹窗。
            const frame=byId('VideoPlayerFrame');
            if (frame) {
                if (!frame.contentDocument?.defaultView?.SiteNavigation?.back()) closeVideoPlayer();
                return true;
            }
            const expanded=root.id==='liveDialog' && root.querySelector('#livePicker [aria-expanded=true]');
            if (expanded) { expanded.click(); expanded.focus({preventScroll:true}); }
            else if (root.id==='modal') closeModal();
            else if (root.tagName==='DIALOG') root.close();
            else if (panels.includes(root)) root.classList.remove('show');
            else if (root.id==='messageBoxModal') byId('closeBoxModal')?.click();
            else if (root!==document.body) return false;
            else if (player) byId('goBack').click();
            else if (shown(byId('searchBack'))) byId('searchBack').click();
            else return false;
            return true;
        }
        // 原生 dialog 的遮罩点击也会以 dialog 为 target。只接受同一遮罩上开始、结束的轻点。
        let press;
        function onBackdrop(event,root) {
            if (event.target!==root) return false;
            if (root.id==='modal') return true;
            if (root.tagName!=='DIALOG' || !root.open) return false;
            const {left,right,top,bottom}=root.getBoundingClientRect();
            return event.clientX<left || event.clientX>=right || event.clientY<top || event.clientY>=bottom;
        }
        document.addEventListener('pointerdown',event=>{
            const root=event.target;
            press=event.isPrimary && event.button===0 && onBackdrop(event,root)
                ? {root,id:event.pointerId,x:event.clientX,y:event.clientY} : null;
        },true);
        document.addEventListener('pointercancel',()=>{press=null;},true);
        document.addEventListener('pointermove',event=>{
            if (press && Math.hypot(event.clientX-press.x,event.clientY-press.y)>8) press=null;
        },true);
        document.addEventListener('pointerup',event=>{
            if (press && (event.pointerId!==press.id || !onBackdrop(event,press.root))) press=null;
        },true);
        document.addEventListener('click',event=>{
            const down=press;
            press=null;
            if (!down || event.defaultPrevented || event.button!==0 || !onBackdrop(event,down.root) ||
                Math.hypot(event.clientX-down.x,event.clientY-down.y)>8 || active()!==down.root) return;
            if (down.root.id==='modal') closeModal();
            else down.root.close();
            event.preventDefault();
            event.stopPropagation();
        },true);
        function move(root,from,key) {
            if (!from || from===document.body || !root.contains(from) || !shown(from)) {
                const initial=root===document.body ? byId(player?'tvPlayback':'searchInput') : null;
                return shown(initial)?initial:targets(root)[0];
            }
            if (from.id==='searchInput' && key==='ArrowDown') {
                if (shown(byId('resultsArea'))) return byId('results').querySelector('[role=button]') || byId('searchBack');
                const next=root.querySelector('#recentSearches .search-tag') || root.querySelector('.catalog-links button');
                if (shown(next)) return next;
            }
            if (tv() && player && root===document.body) {
                if (from.id==='openQuality' && key==='ArrowUp') return byId('tvPlayback');
                if (from.id==='tvPlayback' && key==='ArrowDown') return byId('openQuality');
            }
            if (from.closest('#liveList') && (key==='ArrowUp'||key==='ArrowDown')) {
                const line=from.closest('.live-http') || from;
                const sibling=key==='ArrowUp'?line.previousElementSibling:line.nextElementSibling;
                if (sibling?.classList.contains('live-http')) return from.classList.contains('live-copy') ?
                    sibling.lastElementChild : sibling.firstElementChild;
                if (sibling) return sibling;
            }
            // 只读取一次当前列数，翻到几百部影片后也无须逐一测量所有按钮。
            if (from.matches('.poster-catalog .catalog-film,#results > .film-result')) {
                const grid=from.parentElement;
                const columns=getComputedStyle(grid).gridTemplateColumns.split(' ').length;
                const index=Array.prototype.indexOf.call(grid.children,from);
                const next=gridStep(index,grid.childElementCount,columns,key);
                if (next>=0) return grid.children[next];
                if (key==='ArrowLeft'||key==='ArrowRight') return from;
            }
            const rect=from.getBoundingClientRect();
            let best,score=Infinity;
            for (const el of targets(root)) {
                if (el===from || el.contains(from) || from.contains(el)) continue;
                const cost=directionCost(rect,el.getBoundingClientRect(),key);
                if (cost<score) {best=el;score=cost;}
            }
            return best;
        }

        document.addEventListener('keydown',event=>{
            if (event.defaultPrevented || event.isComposing || event.keyCode===229 ||
                event.metaKey || event.ctrlKey || event.altKey) return;
            keyboard=true;
            const {key,target}=event;
            const text=target.matches(editable);
            if (!key?.startsWith('Arrow') && !['Escape','BrowserBack','GoBack','Backspace','/','Tab','Enter'].includes(key)
                && ![10009,461].includes(event.keyCode)) return;
            const root=active();
            const consume=()=>{event.preventDefault();event.stopPropagation();};
            if (['Escape','BrowserBack','GoBack'].includes(key) || [10009,461].includes(event.keyCode) ||
                (key==='Backspace' && !text)) {
                if (event.repeat || back(root)) consume();
                return;
            }
            if (key==='Tab' && root!==document.body && root.tagName!=='DIALOG') {
                const items=targets(root);
                const first=items[0],last=items.at(-1);
                if (!root.contains(target) || target===(event.shiftKey?first:last)) {
                    consume();
                    focus(event.shiftKey?last:first);
                }
                return;
            }
            if (key==='/' && !text && root===document.body && !player) {
                consume();
                focus(byId('searchInput'));
                byId('searchInput').select();
                return;
            }
            if (key==='Enter' && target.matches('input[type=checkbox],input[type=radio]')) {
                consume();
                if (!event.repeat) target.click();
                return;
            }
            if (!key?.startsWith('Arrow') || event.shiftKey || target.matches('textarea,video,audio,input[type=range],[contenteditable]')) return;
            if (text && (key==='ArrowLeft' || key==='ArrowRight') && target.value) return;
            if (target.matches('select') && (!tv() || key==='ArrowUp' || key==='ArrowDown')) return;
            if (root===document.body && player && (target===document.body || target.closest('.art-video-player'))) {
                if (!tv() || key!=='ArrowDown' || document.fullscreenElement || art?.fullscreenWeb) return;
                consume();
                focus(byId('openQuality'));
                return;
            }
            if (target.matches('select:focus') && globalThis.CSS?.supports?.('selector(select:open)') && target.matches(':open')) return;
            const next=move(root,target,key);
            if (next) {
                consume();
                focus(next);
            }
        },true);
        // 旋转设备或调整窗口后，将原先用方向键选中的条目留在可视范围。
        let resizeFrame;
        window.addEventListener('resize',()=>{
            if (!keyboard) return;
            cancelAnimationFrame(resizeFrame);
            resizeFrame=requestAnimationFrame(()=>{
                const current=document.activeElement;
                if (keyboard && current?.matches('.catalog-film,.film-result,.pick,.episode-btn') && available(current))
                    current.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
            });
        });
        return {keyboard:()=>keyboard,back:()=>back(active())};
    })();
}
