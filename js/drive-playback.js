// 用户从系统文件选择器打开网盘文件，或粘贴可直接读取的媒体地址。
// 临时链接只在当前播放器中使用，不通过站点代理，也不写入观看历史。
const DrivePlayback = (() => {
    const {element,button}=Library;

    function mediaUrl(raw) {
        const href=Library.web(raw);
        if (!href) return '';
        const u=new URL(href);
        if (u.origin===location.origin || /(?:^|\.)(?:localhost|local|internal|lan)\.?$/i.test(u.hostname)) return '';
        if (/^\/s(?:\/|$)/i.test(u.pathname) &&
            /^(?:pan\.quark\.cn|pan\.baidu\.com|drive\.uc\.cn|(?:www\.)?(?:alipan|aliyundrive)\.com)\.?$/.test(u.hostname)) return '';
        return href;
    }

    function open() {
        window.ensurePasswordProtection();
        const {modal,content}=featureDialog('播放文件或直链');
        modal.classList.add('drive-dialog');
        const picker=element('input');
        picker.type='file';
        picker.accept='video/*,.mp4,.m4v,.webm,.mov,.mkv';
        picker.hidden=true;
        const choose=button('选择视频文件',()=>picker.click());
        choose.className='action-primary';
        const hint=element('p','可从系统文件选择器打开已挂载的网盘或本地视频。文件不会上传到本站。','feature-help');
        const form=element('form',undefined,'catalog-query');
        const input=element('input');
        input.type='url';
        input.autocomplete='off';
        input.spellcheck=false;
        input.required=true;
        input.placeholder='HTTPS 视频直链';
        input.setAttribute('aria-label','视频直链');
        const submit=element('button','播放');
        submit.type='submit';
        form.append(input,submit);
        const tip=element('p','支持 MP4、WebM 和 HLS（.m3u8）。普通网盘分享页请在网盘中打开。','feature-help');
        const box=element('div');
        const bar=element('div',undefined,'drive-status');
        const status=element('span');
        status.setAttribute('role','status');
        const resolution=element('span'),control=element('label','画质'),select=element('select');
        resolution.id='driveResolution';
        control.id='driveControl';
        select.id='driveSelect';
        control.style.display='none';
        control.append(select);
        bar.append(status,resolution,control);
        content.append(choose,picker,hint,form,tip,box,bar);

        let current;
        function stop() {
            const last=current;
            current=null;
            if (!last) return;
            clearTimeout(last.timer);
            last.unbind?.();
            last.hls?.destroy();
            const v=last.video;
            v.onerror=v.onplaying=v.onloadeddata=null;
            v.pause();
            v.removeAttribute('src');
            v.load();
            v.remove();
            if (last.object) URL.revokeObjectURL(last.object);
        }

        async function play(url,file) {
            stop();
            const video=element('video');
            video.controls=video.playsInline=true;
            const job=current={video};
            const active=()=>modal.open && current===job;
            function fail() {
                if (!active()) return;
                stop();
                status.textContent=file?'无法解码此文件，请尝试浏览器支持的视频格式。':
                    '无法播放，请检查链接是否过期、允许网页直连，或改用文件选择。';
            }
            job.timer=setTimeout(fail,25000);
            video.onerror=fail;
            video.onloadeddata=()=>{if (active()) clearTimeout(job.timer);};
            video.onplaying=()=>{if (active()) status.textContent=file?file.name:'直链播放';};
            box.append(video);
            status.textContent='正在打开视频…';
            const start=()=>{
                if (!active()) return;
                video.play().catch(error=>{
                    if (!active()) return;
                    if (error.name==='NotAllowedError') status.textContent='点击画面播放';
                    else if (error.name!=='AbortError') fail();
                });
            };
            try {
                if (file) url=job.object=URL.createObjectURL(file);
                if (!file && detectMediaType(url)==='m3u8') {
                    const Hls=await loadHlsLibrary();
                    if (!active()) return;
                    if (Hls?.isSupported()) {
                        const hls=job.hls=new Hls({
                            backBufferLength:30, capLevelToPlayerSize:false,
                            xhrSetup(_,resource) {
                                if (!mediaUrl(resource)) throw Error('不支持的媒体地址');
                            }
                        });
                        job.unbind=bindVideoQuality(video,hls,'drive','preferredQualityHeight');
                        hls.on(Hls.Events.ERROR,(_,data)=>{if (data.fatal) fail();});
                        hls.on(Hls.Events.MANIFEST_PARSED,start);
                        hls.loadSource(url);
                        hls.attachMedia(video);
                        return;
                    }
                }
                job.unbind=bindVideoQuality(video,null,'drive','preferredQualityHeight');
                video.src=url;
                start();
            } catch { fail(); }
        }

        picker.onchange=()=>{
            const file=picker.files[0];
            picker.value='';
            if (file) { input.value=''; play('',file); }
        };
        form.onsubmit=e=>{
            e.preventDefault();
            const url=mediaUrl(input.value);
            if (!url) {
                status.textContent='请使用可直接播放的外部 HTTPS 视频地址，分享页无法直接播放。';
                return;
            }
            input.value='';
            play(url);
        };
        const close=()=>modal.close();
        window.addEventListener('pagehide',close);
        modal.addEventListener('close',()=>{
            window.removeEventListener('pagehide',close);
            input.value='';
            stop();
        },{once:true});
    }
    return {mediaUrl,open};
})();
