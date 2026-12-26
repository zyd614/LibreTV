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
        picker.multiple=true;
        picker.accept='video/*,.mp4,.m4v,.webm,.mov,.mkv';
        picker.hidden=true;
        const choose=button('选择视频文件',()=>picker.click());
        choose.className='action-primary';
        const folder=picker.cloneNode();
        const directory=button('选择文件夹',()=>folder.click());
        directory.hidden=!('webkitdirectory' in folder);
        folder.webkitdirectory=true;
        const actions=element('div',undefined,'drive-menu');
        actions.append(choose,directory,picker,folder);
        const hint=element('p','可多选已挂载的网盘或本地视频。文件仅在本机打开。','feature-help');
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
        const help='支持 MP4、WebM 和 HLS。普通网盘分享页请在网盘中打开。';
        const tip=element('p',help,'feature-help');
        const panel=element('details',undefined,'drive-remote');
        const sources=element('div',undefined,'drive-sources');
        sources.append(actions,hint,form,tip,panel);
        const heading=modal.querySelector('header h2');
        const toggle=button('更换视频',()=>showSources(sources.hidden));
        toggle.hidden=true;
        heading.after(toggle);
        const box=element('div',undefined,'drive-screen');
        const bar=element('div',undefined,'drive-status');
        const status=element('span');
        status.setAttribute('role','status');
        const resolution=element('span'),control=element('label','画质'),select=element('select');
        resolution.id='driveResolution';
        control.id='driveControl';
        select.id='driveSelect';
        control.style.display='none';
        control.append(select);
        const tracks=button('音轨与字幕',null);
        tracks.hidden=true;
        tracks.setAttribute('aria-haspopup','dialog');
        bar.append(status,resolution,control,tracks);

        const playlist=element('div',undefined,'drive-menu drive-queue');
        const list=element('select');
        list.setAttribute('aria-label','选择播放文件');
        const previous=button('上一个',()=>playAt(index-1));
        const next=button('下一个',()=>playAt(index+1));
        const auto=element('input');
        auto.type='checkbox';
        const autoplay=element('label');
        autoplay.append(auto,' 自动连播');
        playlist.append(list,previous,next,autoplay);
        playlist.hidden=true;
        list.onchange=()=>playAt(Number(list.value));

        const repair=element('div',undefined,'drive-menu');
        const retry=button('重新播放',()=>playAt(index,failed?.record,true));
        const replace=button('更换直链续播',()=>{
            if (!failed) return;
            replacement=failed.record;
            showSources(true);
            input.value='';
            input.focus();
            submit.textContent='续播';
            tip.textContent='请粘贴同一视频的新直链。时长不符时将从头播放。';
        });
        const restart=button('从头播放',()=>{
            if (!job?.ready) return;
            job.resume=0;
            job.video.currentTime=0;
            if (job.key) DriveLibrary.remember(job.key,0,job.video.duration);
            restart.hidden=true;
            status.textContent=label();
        });
        retry.hidden=replace.hidden=restart.hidden=true;
        repair.append(retry,replace,restart);
        const privacy=element('div',undefined,'drive-menu drive-privacy');
        const remember=element('input');
        remember.type='checkbox';
        remember.checked=Library.read('rememberDriveProgress',true)!==false;
        const tracking=element('label');
        tracking.append(remember,' 本机记住进度');
        const clear=button('清除网盘进度',()=>{
            DriveLibrary.clear();
            if (job) job.skipSave=true;
            if (failed) failed.record=null;
            replacement=null;
            submit.textContent='播放';
            tip.textContent=help;
            restart.hidden=replace.hidden=true;
            clear.textContent='已清除';
        });
        remember.onchange=()=>{
            try { Library.save('rememberDriveProgress',remember.checked); } catch {}
            if (job) job.skipSave=!remember.checked;
        };
        privacy.append(tracking,clear);
        content.append(sources,playlist,box,bar,repair,privacy);

        let queue=[],index=-1,remote,job,failed,replacement;
        const resetBrowser=DriveLibrary.mountBrowser(panel,load,source=>{
            if (remote!==source) return;
            stop();
            remote=failed=replacement=null;
            queue=[];
            index=-1;
            list.replaceChildren();
            playlist.hidden=retry.hidden=replace.hidden=restart.hidden=true;
            showSources(true);
            status.textContent='网盘已断开';
        });

        function showSources(expanded) {
            const focused=sources.contains(document.activeElement);
            sources.hidden=!expanded;
            panel.open=!!remote && expanded;
            toggle.hidden=!queue.length;
            toggle.textContent=expanded?'收起':remote?'网盘目录':'更换视频';
            toggle.setAttribute('aria-expanded',String(expanded));
            heading.textContent=queue.length?'视频播放':'播放文件或直链';
            if (focused && !expanded) toggle.focus({preventScroll:true});
            modal.scrollTop=0;
        }
        const label=()=>queue[index]?.name || '直链播放';
        const clock=seconds=>[Math.floor(seconds/3600),Math.floor(seconds/60)%60,Math.floor(seconds)%60]
            .map(v=>String(v).padStart(2,'0')).join(':');
        function position(item) {
            const video=item.video;
            if (!item.ready || item.live || video.error || !Number.isFinite(video.duration) || video.duration<=0 ||
                !Number.isFinite(video.currentTime) || video.seeking) return item.last;
            return {position:video.currentTime,duration:video.duration};
        }
        function save(item,ended=false) {
            const record=position(item);
            if (record) item.last=record;
            if (!remember.checked || !item.key || item.skipSave || item.ended || !record || item.live || !item.ready) return;
            DriveLibrary.remember(item.key,record.position,record.duration,ended);
        }
        function stop() {
            const last=job;
            job=null;
            if (!last) return;
            save(last);
            last.controller.abort();
            clearTimeout(last.timer);
            last.unbind?.();
            last.unmount?.();
            tracks.hidden=true;
            last.hls?.destroy();
            const v=last.video;
            v.pause();
            v.removeAttribute('src');
            v.load();
            v.remove();
            if (last.object) URL.revokeObjectURL(last.object);
        }
        function load(files,start=0,source=null,record=null) {
            if (!files.length) {
                status.textContent='没有找到支持的视频文件。';
                return;
            }
            remote=source;
            queue=files;
            list.replaceChildren(...(files.length>1 ? files.map((v,i)=>new Option(v.name,String(i))) : []));
            playlist.hidden=files.length<=1;
            playAt(start,record);
        }

        async function playAt(i,record=null,refresh=false) {
            if (!modal.open || !queue[i]) return;
            stop();
            const item=queue[i],file=item.file;
            const video=element('video');
            video.controls=video.playsInline=true;
            const current=job={video,controller:new AbortController(),last:record,ready:false};
            const {signal}=current.controller;
            const active=()=>modal.open && job===current && !signal.aborted;
            index=i;
            list.value=String(i);
            previous.disabled=!i;
            next.disabled=i+1>=queue.length;
            failed=replacement=null;
            showSources(false);
            input.value='';
            submit.textContent='播放';
            tip.textContent=help;
            clear.textContent='清除网盘进度';
            retry.hidden=replace.hidden=restart.hidden=true;
            status.textContent=refresh && remote?'正在重新获取播放地址…':'正在打开视频…';
            function fail(message,renew=false) {
                if (!active()) return;
                const last=current.live ? null : position(current);
                if (renew && remote && !refresh) {
                    playAt(i,last,true);
                    return;
                }
                stop();
                failed={record:last};
                status.textContent=message+(last?.position>=3?' · 停在 '+clock(last.position):'');
                retry.textContent=remote?'刷新播放地址':'重新播放';
                retry.hidden=false;
                replace.hidden=!item.url || !(last?.position>=3);
            }
            function handleError() {
                const code=video.error?.code;
                if (file || code===3) return fail('无法解码视频，请更换浏览器支持的格式。');
                fail('无法读取视频，链接可能已过期或限制网页播放。',true);
            }
            function ready() {
                if (!active() || current.ready) return;
                if (!current.live && (!Number.isFinite(video.duration) || video.duration<=0)) return;
                if (video.readyState<1) return;
                current.ready=true;
                const resume=current.live?0:DriveLibrary.resume(current.last,video.duration);
                if (resume>0) {
                    video.currentTime=resume;
                    current.resume=resume;
                    restart.hidden=false;
                }
            }
            function start() {
                if (!active()) return;
                video.play().catch(error=>{
                    if (!active()) return;
                    if (error.name==='NotAllowedError') {
                        clearTimeout(current.timer);
                        status.textContent='点击画面播放';
                    } else if (error.name!=='AbortError') handleError();
                });
            }
            function listen(event,fn) { video.addEventListener(event,fn,{signal}); }
            listen('error',handleError);
            listen('loadedmetadata',ready);
            listen('durationchange',ready);
            listen('loadeddata',()=>{clearTimeout(current.timer);ready();});
            listen('playing',()=>{
                if (!active()) return;
                current.ended=false;
                clearTimeout(current.timer);
                ready();
                status.textContent=label()+(current.resume?' · 已从 '+clock(current.resume)+' 续播':'');
            });
            listen('timeupdate',()=>{
                if (video.seeking || !current.ready || current.live) return;
                current.last=position(current);
                if (Math.abs(video.currentTime-(current.savedAt||0))>=5) {
                    current.savedAt=video.currentTime;
                    save(current);
                }
            });
            listen('pause',()=>save(current));
            listen('seeked',()=>save(current));
            listen('ended',()=>{
                save(current,true);
                current.ended=true;
                current.resume=0;
                restart.hidden=true;
                if (active() && auto.checked && queue[i+1]) playAt(i+1);
            });
            function bind(hls) {
                current.unbind=bindVideoQuality(video,hls,'drive','preferredQualityHeight',undefined,modal);
                current.unmount=PlayerTracks.mount(video,hls,tracks,select);
                tracks.hidden=false;
            }
            try {
                current.key=await DriveLibrary.resumeKey(item).catch(()=>'');
                if (!active()) return;
                if (!current.last && remember.checked) current.last=DriveLibrary.saved(current.key);
                let url=item.url;
                if (remote) {
                    try { url=mediaUrl(await remote.resolve(item,signal,refresh)); }
                    catch (error) { return fail(error.message); }
                    if (!active()) return;
                    if (!url) return fail('此文件没有可直连的外部 HTTPS 视频地址。');
                }
                if (file) url=current.object=URL.createObjectURL(file);
                box.append(video);
                current.timer=setTimeout(()=>fail('视频加载超时，请重试或更换链接。',true),25000);
                if (!file && (detectMediaType(url)==='m3u8' || /\.m3u8$/i.test(item.name||''))) {
                    const Hls=await loadHlsLibrary();
                    if (!active()) return;
                    if (Hls?.isSupported()) {
                        const hls=current.hls=new Hls({
                            backBufferLength:30,capLevelToPlayerSize:false,
                            xhrSetup(_,resource) {
                                if (!mediaUrl(resource)) throw Error('不支持的媒体地址');
                            }
                        });
                        bind(hls);
                        hls.on(Hls.Events.LEVEL_LOADED,(_,data)=>{current.live=!!data.details?.live;});
                        hls.on(Hls.Events.ERROR,(_,data)=>{
                            if (!active()) return;
                            const code=data.response?.code || data.networkDetails?.status;
                            const expired=[401,403,410].includes(code);
                            if (!data.fatal && !(expired && data.type===Hls.ErrorTypes.NETWORK_ERROR &&
                                /^(?:frag|manifest|level)LoadError$/.test(data.details))) return;
                            if (data.type===Hls.ErrorTypes.MEDIA_ERROR) {
                                if (current.recovered) return fail('解码中断，请更换兼容的视频或链接。');
                                current.recovered=true;
                                hls.recoverMediaError();
                                return;
                            }
                            fail(expired?'视频链接已失效或没有访问权限。':'视频读取中断，请重试或检查直链。',
                                data.type===Hls.ErrorTypes.NETWORK_ERROR);
                        });
                        hls.on(Hls.Events.MANIFEST_PARSED,start);
                        hls.attachMedia(video);
                        hls.loadSource(url);
                        return;
                    }
                }
                bind(null);
                video.src=url;
                start();
            } catch { fail('无法打开视频，请确认地址和格式。'); }
        }
        function pick(control) {
            control.onchange=()=>{
                const files=DriveLibrary.localFiles(control.files);
                control.value='';
                load(files);
            };
        }
        pick(picker);
        pick(folder);
        form.onsubmit=e=>{
            e.preventDefault();
            const url=mediaUrl(input.value);
            if (!url) {
                status.textContent='请使用可直接播放的外部 HTTPS 视频地址，分享页无法直接播放。';
                return;
            }
            load([{url}],0,null,replacement);
        };
        function close() {
            stop();
            resetBrowser();
            queue=[];
            remote=failed=replacement=null;
            input.value='';
            if (modal.open) modal.close();
            window.removeEventListener('pagehide',close);
        }
        window.addEventListener('pagehide',close);
        modal.addEventListener('close',close,{once:true});
    }
    return {mediaUrl,open};
})();
