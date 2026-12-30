// 点播 HLS 的恢复逻辑。每条播放地址独立计时，切集、手动换源和恢复播放都会取消待选线路。
const PlaybackRecovery = (() => {
    // 普通续播跳过过短的进度和片尾。换线保留精确位置，包括从头播放。
    function startAt(query, progress, duration) {
        const requested=Number(query.get('position'));
        const switching=query.has('quality') && query.has('position');
        const end=duration ?? Infinity;
        if (Number.isFinite(requested) && (switching ? requested>=0 && requested<end :
            requested>10 && requested<end-2)) return requested;
        const saved=progress?.position;
        const length=duration ?? progress?.duration;
        return Number.isFinite(saved) && Number.isFinite(length) && saved>10 && saved<length-2 ? saved : -1;
    }

    function watch({video, hls, url, enabled, busy, status, failure, find, switchTo, compatible, offerAuto, startPosition=-1}) {
        const lifetime = new AbortController();
        const {signal} = lifetime;
        let timer, search, started=false, blocked=false, failed=false, retried=false;
        let position=0, duration=0, healthySince, mediaRetries=0, networkRetries=0;
        let offline=navigator.onLine===false, reconnect=false;
        let previousCap, compatibilityLevel;
        function releaseCap() {
            if (previousCap==null) return;
            hls.autoLevelCapping=previousCap;
            previousCap=undefined;
        }
        const locked=()=>hls.levels.length>1 && !hls.autoLevelEnabled &&
            (compatibilityLevel==null || hls.loadLevel!==compatibilityLevel);
        const at=()=>started ? position : (hls.config?.startPosition ?? startPosition);
        const needsLoad=()=>video.error || video.readyState<3;
        const suspended=()=>signal.aborted || document.hidden || video.ended || video.seeking ||
            blocked || (started && video.paused && !video.error) || busy();
        function stop() {
            clearTimeout(timer);
            timer=undefined;
            search?.abort();
            search=undefined;
            offerAuto?.(false);
            status('');
        }
        function resume() {
            stop();
            failed=false;
            started=true;
            if (!offline) reconnect=false;
            blocked=false;
            retried=false;
            healthySince=performance.now();
            failure('');
        }
        function progress() {
            if (video.seeking || video.ended || video.paused || video.readyState<2) return;
            if (video.currentTime>position && (timer!=null || search || failed || reconnect && !offline)) resume();
            position=video.currentTime;
            if (!hls.autoLevelEnabled || performance.now()-healthySince>=20000) releaseCap();
            if (performance.now()-healthySince>=30000) mediaRetries=networkRetries=0;
        }
        async function replace(message) {
            if (search || failed || suspended()) return;
            clearTimeout(timer);
            timer=undefined;
            if (offline) return waitForNetwork();
            // 锁定画质的用户可以自行选择改用自动档或手动换线。
            if (locked()) {
                failed=true;
                offerAuto?.(true,true);
                status('');
                failure('当前画质无法继续播放，可改用自动画质或切换资源');
                return;
            }
            if (enabled()) {
                const job=search=new AbortController();
                status('正在验证同片同集的备用线路…');
                let entry;
                try { entry=await find(job.signal,{duration,position}); } catch {}
                if (job.signal.aborted || search!==job) return;
                search=undefined;
                status('');
                if (suspended()) return;
                if (entry && enabled()) {
                    failed=true;
                    switchTo(entry,position);
                    return;
                }
            }
            failed=true;
            status('');
            failure(message);
        }
        function waitForNetwork() {
            stop();
            reconnect=true;
            status('网络已断开，联网后自动继续');
        }
        function restart(lower=false) {
            if (!hls.levels.length) return hls.loadSource(url);
            if (lower && hls.autoLevelEnabled && hls.levels.length>1) {
                // 连续稳定播放一段时间再恢复升档，避免每隔一个分片就再次卡住。
                previousCap ??= hls.autoLevelCapping ?? -1;
                hls.autoLevelCapping=0;
                if (!started) hls.startLevel=0;
                hls.nextAutoLevel=0;
            }
            hls.startLoad(at());
        }
        function useAuto() {
            if (signal.aborted || !locked()) return;
            stop();
            failed=false;
            retried=true;
            hls.loadLevel=-1;
            failure('');
            if (offline) return waitForNetwork();
            status('正在改用自动画质…');
            if (video.error) hls.recoverMediaError();
            restart(true);
            video.play().catch(()=>{});
            arm();
        }
        function arm() {
            if (timer!=null || search || failed || suspended()) return;
            if (offline) return waitForNetwork();
            const startup=!started;
            // 播放中高档遇阻且有可降档位时提前恢复，首播、手动锁档仍使用原等待时间。
            const canDrop=!startup && hls.autoLevelEnabled && hls.levels.length>1 &&
                hls.loadLevel>0 && video.readyState<3;
            timer=setTimeout(()=>{
                timer=undefined;
                if (suspended()) return;
                if (retried) {
                    replace('当前线路长时间没有画面，请重试或切换资源');
                    return;
                }
                retried=true;
                if (locked()) {
                    offerAuto?.(true);
                    status('画质已锁定，正在重试当前档位…');
                } else {
                    status(startup?'起播较慢，正在重试…':'播放缓冲中，正在恢复…');
                }
                restart(true);
                arm();
            },retried ? 7000 : canDrop ? 1400 : hls.levels.length>1 ? 3000 : startup ? 8000 : 5000);
        }
        function error(_,data) {
            if (!data?.fatal || signal.aborted || search || failed) return;
            if (offline) return waitForNetwork();
            if (data.details===Hls.ErrorDetails.MANIFEST_INCOMPATIBLE_CODECS_ERROR) {
                replace('设备不支持此视频编码，请切换资源');
                return;
            }
            if (data.type===Hls.ErrorTypes.NETWORK_ERROR && networkRetries++===0) {
                status('网络请求失败，正在重连…');
                if (!hls.levels.length || /^manifest/i.test(data.details)) hls.loadSource(url);
                else restart(true);
            } else if (data.type===Hls.ErrorTypes.MEDIA_ERROR && mediaRetries++===0) {
                const changed=compatible?.();
                if (changed) compatibilityLevel=hls.loadLevel;
                status(changed?'正在换用 H.264 兼容档…':'正在恢复解码…');
                hls.recoverMediaError();
            } else {
                replace('当前线路播放中断，请重试或切换资源');
                return;
            }
            retried=true;
            clearTimeout(timer);
            timer=undefined;
            arm();
        }
        function listen(type,handler) { video.addEventListener(type,handler,{signal}); }
        listen('durationchange',()=>{ if (Number.isFinite(video.duration) && video.duration>0) duration=video.duration; });
        listen('playing',resume);
        listen('timeupdate',progress);
        listen('waiting',arm);
        listen('stalled',()=>{ if (video.readyState<3) arm(); });
        listen('seeking',stop);
        listen('seeked',()=>{ position=video.currentTime; if (!video.paused && video.readyState<3) arm(); });
        listen('pause',()=>{ if (!video.error) stop(); });
        // 个别解码器只报告原生错误，仍给 HLS 一次恢复机会。
        listen('error',arm);
        listen('play',()=>{
            blocked=false;
            failed=false;
            if (reconnect) recheck();
            else if (video.readyState<3) arm();
        });
        listen('ended',stop);
        function recheck() {
            stop();
            if (suspended()) return;
            if (failed && locked()) offerAuto?.(true,true);
            if (!offline && reconnect) {
                reconnect=false;
                retried=failed=false;
                networkRetries=0;
                status('网络已恢复，正在续播…');
                restart();
            }
            if (needsLoad()) arm();
        }
        // 不打断尚可播放的缓冲区，也不在离线期间耗尽重试和换源次数。
        window.addEventListener('offline',()=>{
            offline=true;
            if (timer!=null || search || (needsLoad() && !suspended())) waitForNetwork();
        },{signal});
        window.addEventListener('online',()=>{
            if (!offline) return;
            offline=false;
            if (reconnect) recheck();
        },{signal});
        document.addEventListener('visibilitychange',recheck,{signal});
        hls.on(Hls.Events.ERROR,error);
        arm();
        return {
            recheck,useAuto,
            changeQuality(){
                releaseCap();
                compatibilityLevel=undefined;
                failed=retried=false;
                recheck();
            },
            blocked(){ blocked=true; stop(); },
            destroy(){ lifetime.abort(); stop(); releaseCap(); hls.off(Hls.Events.ERROR,error); }
        };
    }

    // 只查询已选站点。优先使用同片搜索留下的编号，避免每次缓冲都向所有站点发起搜索。
    function candidates(film, selected, visited) {
        if (!film.year || !film.title || !film.source || visited.length>=2) return [];
        const known=new Set(film.matches?.map(v=>v.source_code));
        const eligible=selected.filter(key=>{
            const site=API_SITES[key] || (/^custom_\d+$/.test(key) && getCustomApiInfo(key.slice(7)));
            if (!site || site.qualitySource || site.adult || site.isAdult || visited.includes(key)) return false;
            if (key===film.source) return film.multipleLines;
            return known.has(key) || !site.indexOnly;
        });
        // 先用已知编号，陌生站点优先用本机曾试播成功、近期搜索正常的来源。
        const priority=key=>key===film.source ? 0 : known.has(key) ? 1 : 2;
        const preferred=new Set(['mdzy','ruyi','hongniu','yzzy']);
        function historyRank(key) {
            const health=TVSettings.health[key];
            if (health?.fail || health?.play?.failed?.length) return 4;
            if (health?.play?.width && Date.now()-health.play.at<7*86400000) return 0;
            if (preferred.has(key)) return 1;
            return health?.at && Date.now()-health.at<86400000 ? 2 : 3;
        }
        return eligible.sort((a,b)=>priority(a)-priority(b) ||
            SourceTrial.order({key:a,ms:0},{key:b,ms:0}) || historyRank(a)-historyRank(b)).slice(0,10);
    }
    // 进入播放器前只试电影正片或有明确集号的第 1 集，不把倒序清单首项当成首集。
    function preview(item) {
        const kind=item.indexed && item.kind || mediaKind(item);
        const site=API_SITES[item.source_code];
        if (!['电影','剧集'].includes(kind) || !item.vod_name || !/^(?:19|20)\d{2}$/.test(item.vod_year) ||
            !site || site.adult || site.isAdult || site.qualitySource || /预告|花絮|解说/.test(item.vod_remarks || '')) return;
        const film={title:item.vod_name,year:String(item.vod_year),kind,source:item.source_code,
            index:0,count:1,number:kind==='剧集' ? 1 : undefined};
        if (typeof OpenCatalog!=='undefined') film.matches=OpenCatalog.cachedLines?.(film);
        return film;
    }
    function unused(film,options,selected) {
        if (!film) return [];
        const used=new Set(options.map(item=>item.source_code));
        return candidates(film,selected.filter(key=>!used.has(key)),[]);
    }
    function compatible(film,entry) {
        const info=entry.data.videoInfo;
        const year=value=>String(value||'').match(/(?:18|19|20)\d{2}/)?.[0];
        if (!year(film.year) || year(film.year)!==year(info.year || entry.hit.vod_year)) return false;
        if (!info.title || !SourceQuality.matches(film,entry.hit,info)) return false;
        if (/预告|花絮|解说|伦理|成人|色情/.test([info.remarks,info.type].join(' '))) return false;
        const kind=mediaKind({type_name:info.type || entry.hit.type_name,source_code:entry.key,vod_remarks:info.remarks});
        if (film.kind && film.kind!=='其他' && kind!==film.kind) return false;
        if (film.kind==='电影' && film.count===1 && entry.data.episodes.length!==1) return false;
        if ((film.count>1 || film.kind==='剧集') && !film.number) return false;
        if (film.number && info.episodeNumbers?.[entry.index]!==film.number) return false;
        return SourceQuality.episodeIndex(film,entry.data)===entry.index;
    }
    async function find(keys,film,signal,verify,exclude=[]) {
        if (!keys.length || signal.aborted) return;
        const pool=new AbortController();
        const job=AbortSignal.any([signal,pool.signal,AbortSignal.timeout(14000)]);
        const seen=new Set([film.url,...exclude]);
        // 只有一两站时没有排队的候选，给慢线路留出解码时间，整轮仍以 14 秒为限。
        const timeout=keys.length<=2 ? 12000 : 7000;
        const sampleMs=keys.length<=2 ? 9500 : 6000;
        let winner;
        await Library.pool(keys,2,async key=>{
            const task=AbortSignal.any([job,AbortSignal.timeout(timeout)]);
            // 缓存编号可能已下架。仅对能在线检索的站点补查一次，沿用本轮超时和去重记录。
            const cached=film.matches?.find(hit=>hit.source_code===key && hit.indexed);
            const retry=cached && key!==film.source && API_SITES[key] && !API_SITES[key].indexOnly;
            const attempts=[film];
            if (retry) attempts.push({...film,matches:[],skipId:cached.vod_id});
            for (const lookup of attempts) {
                if (task.aborted) return;
                try {
                    const lines=await SourceQuality.discover(key,{...lookup,recovering:true},task);
                    for (const entry of lines || []) {
                        if (task.aborted) return;
                        if (seen.has(entry.url) || !compatible(film,entry)) continue;
                        seen.add(entry.url);
                        if (await verify(entry,task,sampleMs) && !task.aborted) {
                            winner=entry;
                            pool.abort();
                            return;
                        }
                    }
                } catch { /* 在原有时间内继续下一候选 */ }
            }
        },job);
        if (!signal.aborted) return winner;
    }
    return {startAt,watch,candidates,preview,unused,compatible,find};
})();
