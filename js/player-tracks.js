// 只在当前视频上挂载本地字幕。换集时释放字幕和事件监听，只保留用户主动选择的语言。
const PlayerTracks = (() => {
    function decode(bytes) {
        const [a,b]=new Uint8Array(bytes,0,Math.min(bytes.byteLength,2));
        if (a===255 && b===254) return new TextDecoder('utf-16le').decode(bytes);
        if (a===254 && b===255) return new TextDecoder('utf-16be').decode(bytes);
        try { return new TextDecoder('utf-8',{fatal:true}).decode(bytes); }
        catch { return new TextDecoder('gb18030',{fatal:true}).decode(bytes); }
    }

    function time(value) {
        const m=value.match(/^(?:(\d{1,3}):)?([0-5]\d):([0-5]\d)[.,](\d{1,3})$/);
        return m ? Number(m[1]||0)*3600 + Number(m[2])*60 + Number(m[3]) + Number('0.'+m[4]) : NaN;
    }
    function parse(text) {
        const cues=[];
        for (const block of text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim().split(/\n[ \t]*\n+/)) {
            const lines=block.split('\n');
            if (/^(?:WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/.test(lines[0])) continue;
            const i=lines[0].includes('-->')?0:1;
            const range=lines[i]?.match(/^\s*(\S+)\s+-->\s+(\S+)/);
            if (!range) continue;
            const start=time(range[1]),end=time(range[2]);
            const label=lines.slice(i+1).join('\n').replace(/<[^>\n]*>/g,'').replace(/\{\\[^}]*\}/g,'').trim();
            if (!(end>start) || !label) continue;
            // VTTCue 只接收纯文本，忽略样式、脚本和内嵌资源。
            cues.push({start,end,text:label.replace(/</g,'&lt;').replace(/>/g,'&gt;')});
            if (cues.length>20000) throw Error('字幕条目过多，请选择较小的文件');
        }
        if (!cues.length) throw Error('未找到有效时间轴，请检查 SRT 或 WebVTT 文件');
        return cues;
    }

    const language=t=>(t.lang||t.language||'').toLowerCase();
    const name=t=>String(t.name||t.label||'').trim();
    function description(t,i) {
        const lang=language(t);
        let text=name(t);
        if (!text && lang) {
            try { text=new Intl.DisplayNames(['zh-CN'],{type:'language'}).of(lang); } catch {}
        }
        return [text||lang||'轨道 '+(i+1),t.channels ? t.channels+' 声道' : ''].filter(Boolean).join(' · ');
    }
    function preferred(list,pref) {
        if (!pref || (!pref.lang && !pref.name)) return -1;
        const exact=list.findIndex(t=>name(t)===pref.name && language(t)===pref.lang);
        if (exact>=0 || !pref.lang) return exact;
        return list.findIndex(t=>language(t)===pref.lang && !t.forced);
    }
    function mount(video,hls,open=document.getElementById('openTracks'),quality=document.getElementById('qualitySelect')) {
        const lifetime=new AbortController();
        const {signal}=lifetime;
        const tool=video.closest('.art-video-player')?.querySelector('.art-control-languages');
        if (tool) {
            tool.title='音轨与字幕';
            tool.setAttribute('aria-label','音轨与字幕');
        }
        const prefs=Library.read('playerLanguages',{})||{};
        let view,local,pending,offset=0,loading=0,codec='',localActive=false;
        const size=()=>['small','large'].includes(prefs.size)?prefs.size:'normal';
        video.dataset.subtitleSize=size();
        const audio=()=>Array.from(hls?.audioTracks?.length?hls.audioTracks:video.audioTracks||[]);
        const subtitles=()=>hls?.subtitleTracks?.length ? hls.subtitleTracks :
            Array.from(video.textTracks||[]).filter(t=>t!==local?.track && t!==pending?.track && ['subtitles','captions'].includes(t.kind));
        const audioIndex=()=>hls?.audioTracks?.length?hls.audioTrack:audio().findIndex(t=>t.enabled);
        const subIndex=()=>hls?.subtitleTracks?.length?hls.subtitleTrack:subtitles().findIndex(t=>t.mode==='showing');
        function selectAudio(index) {
            const list=audio();
            if (!list[index] || index===audioIndex()) return;
            if (hls?.audioTracks?.length) hls.audioTrack=index;
            else list.forEach((track,i)=>{track.enabled=i===index;});
        }
        function selectSubtitle(index) {
            localActive=index===-2 && !!local;
            if (local) local.track.mode=localActive?'showing':'disabled';
            if (hls?.subtitleTracks?.length) {
                hls.subtitleDisplay=index>=0;
                if (hls.subtitleTrack!==Math.max(-1,index)) hls.subtitleTrack=Math.max(-1,index);
            } else {
                subtitles().forEach((track,i)=>{
                    const mode=i===index?'showing':'disabled';
                    if (track.mode!==mode) track.mode=mode;
                });
            }
        }
        function save(type,track) {
            prefs[type]=track?{lang:language(track),name:name(track)}:false;
            try { Library.save('playerLanguages',prefs); } catch {}
        }
        function restore() {
            if (signal.aborted) return;
            selectAudio(preferred(audio(),prefs.audio));
            const sub=preferred(subtitles(),prefs.subtitle);
            if (localActive) selectSubtitle(-2);
            else if (sub>=0 || prefs.subtitle===false) selectSubtitle(sub);
            refresh();
        }
        function fill(select,items,value) {
            const signature=JSON.stringify(items);
            if (signature!==select.dataset.items) {
                select.dataset.items=signature;
                select.replaceChildren(...items.map(([label,key])=>new Option(label,String(key))));
            }
            select.value=String(value);
            select.disabled=items.length<2;
        }
        function refresh() {
            if (!view?.modal.open) return;
            const {audioChoice,subChoice,sync,offsetText,source,device,compatible}=view;
            const sound=audio().map((t,i)=>[description(t,i),i]);
            fill(audioChoice,sound.length?sound:[['默认音轨',-1]],sound.length?Math.max(0,audioIndex()):-1);
            const captions=[['关闭',-1],...subtitles().map((t,i)=>[description(t,i),i])];
            if (local) captions.push(['本地 · '+local.filename,-2]);
            fill(subChoice,captions,localActive?-2:subIndex());
            sync.hidden=!localActive;
            view.sizes.hidden=!localActive && subIndex()<0;
            offsetText.textContent=offset===0?'同步':(offset>0?'延后 ':'提前 ')+Math.abs(offset/1000).toFixed(1)+' 秒';
            const level=hls?.levels?.[hls.currentLevel];
            const {width,height}=decodedVideoSize(video);
            const dimensions=video.readyState>=2 && formatVideoResolution(width,height);
            const media=streamFormat(level,codec);
            source.textContent=[dimensions,media].filter(Boolean).join(' · ') || '暂未取得画面信息';
            device.textContent=deviceFormat(video);
            const index=compatibleLevel(hls?.levels||[]);
            compatible.hidden=index<0 || index===hls.currentLevel || !needsCompatibility(level,codec);
        }
        function populate(track,cues,shift) {
            for (const cue of Array.from(track.cues||[])) track.removeCue(cue);
            for (const {start,end,text} of cues) {
                const stop=end+shift/1000;
                if (stop>0) track.addCue(new VTTCue(Math.max(0,start+shift/1000),stop,text));
            }
        }
        async function importFile(file) {
            if (!file) return;
            const token=++loading;
            const message=view.message;
            message.textContent='正在读取字幕…';
            try {
                if (!/\.(srt|vtt)$/i.test(file.name)) throw Error('请选择 .srt 或 .vtt 字幕');
                if (file.size>4*1024*1024) throw Error('字幕文件不能超过 4 MB');
                if (typeof VTTCue==='undefined') throw Error('当前浏览器不支持本地字幕');
                const cues=parse(decode(await file.arrayBuffer()));
                if (signal.aborted || token!==loading) return;
                // 等待空白 WebVTT 轨就绪后再写入字幕，避免浏览器的加载操作清空已添加的内容。
                const node=document.createElement('track');
                node.kind='captions';
                node.label='本地字幕';
                const ready=new Promise(resolve=>{
                    const timer=setTimeout(()=>finish(false),5000);
                    function finish(ok) {
                        clearTimeout(timer);
                        node.onload=node.onerror=null;
                        resolve(ok);
                    }
                    node.onload=()=>finish(true);
                    node.onerror=node.cancel=()=>finish(false);
                });
                pending?.cancel();
                pending=node;
                node.src='data:text/vtt;charset=utf-8,WEBVTT%0A%0A';
                video.append(node);
                const track=node.track;
                track.mode='hidden';
                const valid=await ready;
                if (pending===node) pending=null;
                if (!valid || token!==loading || signal.aborted) {
                    node.remove();
                    if (!valid) throw Error('浏览器未能创建字幕轨道');
                    return;
                }
                try { populate(track,cues,0); } catch (error) { node.remove(); throw error; }
                local?.node.remove();
                local={node,track,cues,filename:file.name};
                offset=0;
                selectSubtitle(-2);
                message.textContent='已载入 '+cues.length+' 条字幕，切集后自动清除';
                refresh();
            } catch (err) {
                if (!signal.aborted && token===loading) message.textContent=err.message || '字幕文件读取失败';
            }
        }

        function show() {
            if (signal.aborted || view?.modal.open) return;
            const {modal,content}=featureDialog('音轨与字幕');
            modal.classList.add('track-sheet');
            content.innerHTML=`
        <label>音轨<select data-track="audio"></select></label>
        <label>字幕<select data-track="subtitles"></select></label>
        <label data-track="sizes" hidden>字幕大小
            <select data-track="size">
                <option value="small">小</option>
                <option value="normal">标准</option>
                <option value="large">大</option>
            </select>
        </label>
        <div class="track-sync" data-track="sync" hidden>
            <span>字幕时间</span>
            <button data-shift="-500" type="button" aria-label="字幕提前半秒">−0.5 秒</button>
            <output data-track="offset">同步</output>
            <button data-shift="500" type="button" aria-label="字幕延后半秒">+0.5 秒</button>
            <button data-shift="reset" type="button">重置</button>
        </div>
        <input data-track="file" type="file" accept=".srt,.vtt" hidden>
        <div class="track-import">
            <button data-track="import" type="button">导入本地字幕</button>
            <small>SRT / VTT · 仅在本机读取</small>
        </div>
        <div data-track="message" role="status"></div>
        <div class="track-formats">
            <div><span>当前视频</span><strong data-track="source"></strong></div>
            <div><span>设备能力</span><small data-track="device"></small></div>
            <button data-track="compatible" type="button" hidden>切到 H.264 兼容档</button>
        </div>`;
            const field=key=>content.querySelector('[data-track="'+key+'"]');
            const audioChoice=field('audio'),subChoice=field('subtitles'),file=field('file');
            const message=field('message'),compatible=field('compatible');
            const sizes=field('sizes');
            view={modal,audioChoice,subChoice,message,compatible,sizes,sync:field('sync'),
                offsetText:field('offset'),source:field('source'),device:field('device')};
            modal.addEventListener('close',()=>{
                if (view?.modal===modal) {view=null;loading++;pending?.cancel();}
            },{once:true});
            audioChoice.onchange=()=>{
                const index=Number(audioChoice.value);
                save('audio',audio()[index]);
                selectAudio(index);
            };
            subChoice.onchange=()=>{
                const index=Number(subChoice.value);
                if (index!==-2) save('subtitle',subtitles()[index]);
                selectSubtitle(index);
                refresh();
            };
            const sizeChoice=field('size');
            sizeChoice.value=size();
            sizeChoice.onchange=()=>{
                prefs.size=sizeChoice.value;
                video.dataset.subtitleSize=size();
                try { Library.save('playerLanguages',prefs); } catch {}
            };
            field('import').onclick=()=>file.click();
            file.onchange=()=>{importFile(file.files[0]);file.value='';};
            field('sync').onclick=e=>{
                const step=e.target.closest('[data-shift]')?.dataset.shift;
                if (!step || !local) return;
                offset=step==='reset'?0:Math.max(-120000,Math.min(120000,offset+Number(step)));
                populate(local.track,local.cues,offset);
                refresh();
            };
            compatible.onclick=()=>{
                const index=compatibleLevel(hls.levels);
                if (index<0) return;
                hls.currentLevel=index;
                if (quality) quality.value=String(index);
                message.textContent='已选兼容档。可在画质中切回自动。';
            };
            refresh();
        }
        open.addEventListener('click',show,{signal});
        const changed=()=>queueMicrotask(restore);
        for (const list of [video.audioTracks,video.textTracks]) {
            list?.addEventListener('addtrack',changed,{signal});
            list?.addEventListener('removetrack',refresh,{signal});
            list?.addEventListener('change',refresh,{signal});
        }
        video.addEventListener('loadedmetadata',changed,{signal});
        video.addEventListener('resize',refresh,{signal});
        if (hls) {
            const listen=(event,fn)=>{
                if (!event) return;
                hls.on(event,fn);
                signal.addEventListener('abort',()=>hls.off(event,fn),{once:true});
            };
            for (const event of ['MANIFEST_PARSED','AUDIO_TRACKS_UPDATED','SUBTITLE_TRACKS_UPDATED'])
                listen(Hls.Events[event],changed);
            for (const event of ['AUDIO_TRACK_SWITCHED','SUBTITLE_TRACK_SWITCH','LEVEL_SWITCHED'])
                listen(Hls.Events[event],refresh);
            listen(Hls.Events.BUFFER_CODECS,(_,data)=>{
                codec=data.video?.codec || data.audiovideo?.codec || codec;
                refresh();
            });
        }
        changed();
        return ()=>{
            lifetime.abort();
            if (view?.modal.open) view.modal.close();
            pending?.cancel();
            local?.node.remove();
            local=null;
        };
    }

    function deviceFormat(video) {
        const support=codec=>video.canPlayType('video/mp4; codecs="'+codec+'"') ||
            globalThis.MediaSource?.isTypeSupported?.('video/mp4; codecs="'+codec+'"');
        const hevc=support('hvc1.1.6.L93.B0') || support('hev1.1.6.L93.B0');
        const hdr=globalThis.matchMedia?.('(dynamic-range: high)').matches;
        return (hevc?'HEVC 基础支持':'HEVC 未确认')+' · '+(hdr?'支持高动态范围显示':'HDR 显示未确认');
    }
    return {mount,parse,decode,preferred};
})();
