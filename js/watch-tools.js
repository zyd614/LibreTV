// 本剧跳过区间以秒记录。片尾按距结束的时长换算，便于跨集复用。
function markedRanges(marks, duration) {
    if (!marks || marks.off || !Number.isFinite(duration) || duration<=0) return [];
    const all = [[0,marks.intro,'片头'], ...((marks.clips || []).map(([a,b])=>[a,b,'中段'])),
        [duration-marks.tail,duration,'片尾']];
    return all.filter(([start,end])=>Number.isFinite(start) && Number.isFinite(end) && start>=0 && end>start && end<=duration && end-start<duration);
}

const WatchTools = (() => {
    const id = key => document.getElementById(key);
    const settings = Library.read('videoPrefs',{});
    const store = Library.read('skipMarks',{});
    const titleKey = () => {
        const params = new URLSearchParams(location.search);
        const film = FilmInfo.load(params.get('source'), params.get('id'));
        const year = film?.year && film.year !== '0' ? ':' + film.year : '';
        return 'film:' + currentVideoTitle.trim().toLowerCase() + year;
    };
    let currentKey;
    const marks = () => store[currentKey || titleKey()] ||= {intro:0,tail:0,clips:[]};
    let from = null, ignored = null, lastVideo, undoTimer, lastEpisode;
    const remember = () => Library.save('skipMarks',store);
    const prefs = () => Library.save('videoPrefs',settings);
    const audioGraphs = new WeakMap();
    function volume(video, raised) {
        if (!video) return;
        try {
            if (raised && !audioGraphs.has(video)) {
                const context = new AudioContext();
                const gain = context.createGain();
                context.createMediaElementSource(video).connect(gain).connect(context.destination);
                audioGraphs.set(video,{context,gain});
            }
            const graph = audioGraphs.get(video);
            if (graph) {
                graph.gain.gain.value=raised?1.8:1;
                graph.context.resume().catch(()=>{});
            }
        } catch { showToast('此浏览器不支持音量增强','warning'); }
    }
    function status(message) { id('skipNote').textContent=message; }
    function seek(t) {
        if (!art) return;
        art.pause();
        art.currentTime=Math.max(0,t);
    }
    function drawMarks() {
        if (!currentVideoTitle) return;
        const box=id('skipRanges');
        const m=marks();
        id('enableSkips').checked=!m.off;
        box.replaceChildren();
        const add=(label,coords,apply,remove,tail=false)=>{
            const line=Library.element('div',undefined,'mark-row');
            line.append(Library.element('span',label));
            const inputs=coords.map(value=>{
                const input=Library.element('input');
                Object.assign(input,{type:'number',min:0,step:1,value});
                input.setAttribute('aria-label',label+'秒数');
                line.append(input);
                return input;
            });
            const update=()=>{
                const values=inputs.map(v=>Number(v.value));
                if (values.some(t=>!Number.isFinite(t)||t<0) || (values.length===2 && values[1]<=values[0])) {
                    status('请检查时间范围');return;
                }
                apply(...values);
                remember();paint();
            };
            inputs.forEach(v=>v.onchange=update);
            line.append(Library.button('试跳',()=>seek(tail?art.duration-inputs[0].value:Number(inputs[0].value))),
                Library.button('删除',()=>{remove();remember();drawMarks();}));
            box.append(line);
        };
        if (m.intro) add('片头结束',[m.intro],v=>m.intro=v,()=>m.intro=0);
        m.clips.forEach(([a,b],i)=>add('中段',[a,b],(x,y)=>m.clips[i]=[x,y],()=>m.clips.splice(i,1)));
        if (m.tail) add('片尾时长',[m.tail],v=>m.tail=v,()=>m.tail=0,true);
        paint();
    }
    function paint() {
        const bar=id('marksTrack');
        if (!bar || !art) return;
        bar.replaceChildren();
        for (const [a,b,label] of markedRanges(marks(),art.duration)) {
            const segment=Library.element('i');
            segment.title=label;
            segment.style.left=(a/art.duration*100)+'%';
            segment.style.width=((b-a)/art.duration*100)+'%';
            bar.append(segment);
        }
    }
    function mark(key) {
        if (!art || !Number.isFinite(art.duration) || !art.duration) return status('请等待影片加载');
        const m=marks();
        art.pause();
        const pos=Math.round(art.currentTime);
        if (key==='I') m.intro=pos;
        if (key==='O') m.tail=Math.round(art.duration-pos);
        if (key==='S') {
            from=pos;
            status('中段起点为 '+pos+' 秒，移动进度条后标记终点');
            return;
        }
        if (key==='E') {
            if (from===null || pos<=from) return status('请先标记更早的中段起点');
            m.clips.push([from,pos]);
            from=null;
        }
        remember();
        drawMarks();
        status('已保存到本剧，时间可按秒微调');
    }
    function tick(video) {
        if (video!==art?.video || video.paused || video.seeking || currentHls?.levels?.[currentHls.currentLevel]?.details?.live) return;
        const time=video.currentTime;
        const range=markedRanges(marks(),video.duration).find(([a,b])=>time>=a&&time<b-.15);
        if (!range) { ignored=null;return; }
        const [a,b,label]=range;
        if (ignored===a) return;
        const undo=id('undoSkip');
        undo.textContent='已跳过'+label+' · 撤销';
        undo.hidden=false;
        const wasEpisode=currentEpisodeIndex;
        let next;
        if (label==='片尾') {
            video.pause();
            clearVideoProgress();
            if (autoplayEnabled && currentEpisodeIndex<currentEpisodes.length-1) {
                next=setTimeout(()=>{ if (video===art?.video && video.paused && wasEpisode===currentEpisodeIndex) playNextEpisode(); },4200);
            } else video.currentTime=video.duration;
        } else video.currentTime=b;
        undo.onclick=()=>{
            clearTimeout(next);
            undo.hidden=true;
            if (video!==art?.video || wasEpisode!==currentEpisodeIndex) return;
            ignored=a;
            video.currentTime=time;
            video.play().catch(()=>{});
        };
        clearTimeout(undoTimer);
        undoTimer=setTimeout(()=>undo.hidden=true,4100);
    }
    function attach(video) {
        currentKey = titleKey();
        if (lastVideo!==video) {
            lastVideo=video;
            video.addEventListener('timeupdate',()=>tick(video));
        }
        if (lastEpisode!==currentEpisodeIndex) {
            lastEpisode=currentEpisodeIndex;
            from=ignored=null;
            id('undoSkip').hidden=true;
        }
        if (settings.boost) volume(video,true);
        drawMarks();
    }
    function wire() {
        const bar=id('watchExtras');
        bar.querySelectorAll('[data-mark]').forEach(b=>b.onclick=()=>mark(b.dataset.mark));
        id('enableSkips').onchange=e=>{marks().off=!e.target.checked;remember();paint();};
        id('boostAudio').checked=settings.boost===true;
        id('boostAudio').onchange=e=>{settings.boost=e.target.checked; prefs(); volume(art?.video,settings.boost);};
        id('miniBar').checked=settings.mini!==false;
        const toggleBar=()=>document.body.classList.toggle('hide-mini',settings.mini===false);
        id('miniBar').onchange=e=>{settings.mini=e.target.checked; prefs();toggleBar();};
        toggleBar();
        document.addEventListener('keydown', e=>{
            if (!art || !e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.repeat ||
                e.target.closest('input,textarea,select,[contenteditable]')) return;
            const key=e.key.toUpperCase();
            if (!['I','S','E','O'].includes(key)) return;
            e.preventDefault();bar.open=true;mark(key);
        });
    }
    wire();
    return { attach, settings };
})();
