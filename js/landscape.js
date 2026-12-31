// 直播和点播共用。只改变播放容器的显示方式，切换时保留原视频、音轨和进度。
window.LandscapePlayer=(()=>{
    const button=document.getElementById('landscapeButton');
    const host=document.getElementById(button.getAttribute('aria-controls'));
    const frame=host.querySelector('.landscape-frame');
    const dialog=host.closest('dialog');
    const mobile=matchMedia('(pointer:coarse), (max-width:630px)');
    const portrait=matchMedia('(orientation:portrait)');
    const orientation=window.screen.orientation;
    const close=document.createElement('button');
    close.id='landscapeExit';
    close.type='button';
    close.textContent='退出横屏';
    frame.append(close);
    let mode='',timer,locked=false;

    function updateButton() {
        button.hidden=!mobile.matches;
        // 手机原生视频的全屏键只放大 video，会绕过包含退出按钮的横屏容器。
        if (dialog) host.querySelector('video').controlsList?.toggle('nofullscreen',mobile.matches);
    }
    updateButton();
    mobile.addEventListener('change',updateButton);
    function showExit() {
        if (!mode) return;
        clearTimeout(timer);
        close.classList.add('visible-exit');
        timer=setTimeout(()=>close.classList.remove('visible-exit'),2800);
    }
    // 系统未切换方向时，连同字幕和控件一起旋转。ArtPlayer 用同一坐标轴处理拖动。
    function resize() {
        const rotated=!!mode && portrait.matches;
        frame.classList.toggle('rotate-frame',rotated);
        if (!dialog && typeof art!=='undefined' && art) {
            art.isRotate=rotated;
            art.emit('resize');
        }
    }
    portrait.addEventListener('change',()=>{if (mode) resize();});

    function exit() {
        if (!mode) return;
        mode='';
        clearTimeout(timer);
        close.classList.remove('visible-exit');
        host.classList.remove('in-landscape');
        dialog?.classList.remove('watch-landscape');
        if (locked) {
            try { orientation.unlock(); } catch {}
            locked=false;
        }
        if (document.fullscreenElement===host) document.exitFullscreen().catch(()=>{});
        resize();
        if (close===document.activeElement) button.focus({preventScroll:true});
    }
    function enter(automatic=false) {
        if (mode || (dialog && !dialog.open)) return;
        mode=automatic?'auto':'page';
        host.classList.add('in-landscape');
        dialog?.classList.add('watch-landscape');
        resize();
        showExit();
        // 转动手机没有用户点击授权。此时保留网页横屏，转回竖屏时自动恢复。
        if (!automatic && host.requestFullscreen) {
            try { host.requestFullscreen().catch(()=>{}); } catch {}
        }
    }
    document.addEventListener('fullscreenchange',()=>{
        if (document.fullscreenElement===host) {
            if (!mode) return document.exitFullscreen().catch(()=>{});
            mode='native';
            if (orientation?.lock) {
                locked=true;
                try { orientation.lock('landscape').catch(()=>{}); } catch {}
            }
        } else if (mode==='native') exit();
    });
    // 屏幕实际转向时才进入自动横屏，避免输入法弹出、地址栏伸缩触发。
    function turned() {
        const horizontal=orientation?.type ? orientation.type.startsWith('landscape') :
            Math.abs(window.orientation)===90;
        if (mode==='auto' && !horizontal) return exit();
        if (mode || !horizontal || !mobile.matches || !navigator.maxTouchPoints ||
            document.hidden || document.fullscreenElement || document.pictureInPictureElement ||
            document.querySelector('dialog[open]:not(#liveDialog)')) return;
        const video=host.querySelector('video');
        if (!video || video.paused || video.ended || video.webkitDisplayingFullscreen) return;
        const rect=host.getBoundingClientRect();
        if (rect.bottom>0 && rect.top<innerHeight) enter(true);
    }
    if (orientation?.addEventListener) orientation.addEventListener('change',turned);
    else window.addEventListener('orientationchange',turned);
    function toggle() { if (mode) exit(); else enter(); }
    button.onclick=toggle;
    close.onclick=exit;
    host.addEventListener('pointerdown',showExit,{passive:true,capture:true});
    host.addEventListener('pointermove',event=>{if (event.pointerType==='mouse') showExit();},{passive:true});
    host.addEventListener('keydown',showExit);
    // 手机沿用播放器工具栏已有的全屏键，系统拒绝全屏时仍可以横屏观看。
    host.addEventListener('click',event=>{
        if ((!mobile.matches && !mode) || !event.target.closest('.art-control-fullscreen,.art-control-fullscreenWeb')) return;
        event.preventDefault();
        event.stopPropagation();
        toggle();
    },true);
    dialog?.addEventListener('cancel',event=>{
        if (!mode) return;
        event.preventDefault();
        exit();
    });
    dialog?.addEventListener('close',exit);
    window.addEventListener('pagehide',exit);
    return {get active(){return !!mode;},get mobile(){return mobile.matches;},toggle,exit,resize};
})();
