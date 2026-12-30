const selectedAPIs = JSON.parse(localStorage.getItem('selectedAPIs') || '[]');
const customAPIs = JSON.parse(localStorage.getItem('customAPIs') || '[]'); // 存储自定义API列表

// 改进返回功能
function goBack(event) {
    // 防止默认链接行为
    if (event) event.preventDefault();
    
    // 1. 优先检查URL参数中的returnUrl
    const urlParams = new URLSearchParams(window.location.search);
    const returnUrl = urlParams.get('returnUrl');
    
    if (returnUrl) {
        // 如果URL中有returnUrl参数，优先使用
        window.location.href = decodeURIComponent(returnUrl);
        return;
    }
    
    // 2. 检查localStorage中保存的lastPageUrl
    const lastPageUrl = localStorage.getItem('lastPageUrl');
    if (lastPageUrl && lastPageUrl !== window.location.href) {
        window.location.href = lastPageUrl;
        return;
    }
    
    // 3. 检查是否是从搜索页面进入的播放器
    const referrer = document.referrer;
    
    // 检查 referrer 是否包含搜索参数
    if (referrer && (referrer.includes('/s=') || referrer.includes('?s='))) {
        // 如果是从搜索页面来的，返回到搜索页面
        window.location.href = referrer;
        return;
    }
    
    // 4. 如果是在iframe中打开的，尝试关闭iframe
    if (window.self !== window.top) {
        try {
            // 尝试调用父窗口的关闭播放器函数
            window.parent.closeVideoPlayer && window.parent.closeVideoPlayer();
            return;
        } catch (e) {
            console.error('调用父窗口closeVideoPlayer失败:', e);
        }
    }
    
    // 5. 无法确定上一页，则返回首页
    if (!referrer || referrer === '') {
        window.location.href = '/';
        return;
    }
    
    // 6. 以上都不满足，使用默认行为：返回上一页
    window.history.back();
}

// 页面加载时保存当前URL到localStorage，作为返回目标
window.addEventListener('load', function () {
    // 保存前一页面URL
    if (document.referrer && document.referrer !== window.location.href) {
        localStorage.setItem('lastPageUrl', document.referrer);
    }

    // 提取当前URL中的重要参数，以便在需要时能够恢复当前页面
    const urlParams = new URLSearchParams(window.location.search);
    const videoId = urlParams.get('id');
    const sourceCode = urlParams.get('source_code') || urlParams.get('source');

    if (videoId && sourceCode) {
        // 保存当前播放状态，以便其他页面可以返回
        localStorage.setItem('currentPlayingId', videoId);
        localStorage.setItem('currentPlayingSource', sourceCode);
    }
});


// =================================
// ============== PLAYER ==========
// =================================
// 全局变量
let currentVideoTitle = '';
let currentEpisodeIndex = 0;
let art = null; // 用于 ArtPlayer 实例
let currentHls = null; // 跟踪当前HLS实例
let releaseTracks;
let currentFlv = null; // 跟踪当前 FLV 实例
let currentEpisodes = [];
let episodesReversed = false;
let autoplayEnabled = true; // 默认开启自动连播
let videoHasEnded = false; // 跟踪视频是否已经自然结束
let userClickedPosition = null; // 记录用户点击的位置
let shortcutHintTimeout = null; // 用于控制快捷键提示显示时间
let adFilteringEnabled = true; // 默认开启广告过滤
let progressSaveInterval = null; // 定期保存进度的计时器
let currentVideoUrl = ''; // 记录当前实际的视频URL
let loadedVideoUrl;
let releaseQuality = null;
let recovery;
const autoSwitch = document.getElementById('autoSwitchSource');
autoSwitch.checked = localStorage.getItem('autoSwitchSource') !== 'false';
autoSwitch.onchange = () => {
    try { localStorage.setItem('autoSwitchSource',String(autoSwitch.checked)); } catch {}
    recovery?.recheck();
};
let playerGeneration = 0;
const isWebkit = (typeof window.webkitConvertPointFromNodeToPage === 'function')
Artplayer.FULLSCREEN_WEB_IN_BODY = true;

// 页面加载
document.addEventListener('DOMContentLoaded', function () {
    // 先检查用户是否已通过密码验证
    if (isPasswordRequired() || !isPasswordVerified()) {
        // 隐藏加载提示
        document.getElementById('player-loading').style.display = 'none';
        return;
    }

    initializePageContent();
});

// 监听密码验证成功事件
document.addEventListener('passwordVerified', () => {
    document.getElementById('player-loading').style.display = 'flex';

    initializePageContent();
});

// 初始化页面内容
function initializePageContent() {

    // 解析URL参数
    const urlParams = new URLSearchParams(window.location.search);
    let videoUrl = urlParams.get('url');
    const title = urlParams.get('title');
    const sourceCode = urlParams.get('source_code') || urlParams.get('source');
    let index = parseInt(urlParams.get('index') || '0');
    const episodesList = urlParams.get('episodes'); // 从URL获取集数信息
    // 解决历史记录问题：检查URL是否是player.html开头的链接
    // 如果是，说明这是历史记录重定向，需要解析真实的视频URL
    if (videoUrl && videoUrl.includes('player.html')) {
        try {
            // 尝试从嵌套URL中提取真实的视频链接
            const nestedUrlParams = new URLSearchParams(videoUrl.split('?')[1]);
            // 从嵌套参数中获取真实视频URL
            const nestedVideoUrl = nestedUrlParams.get('url');
            // 检查嵌套URL是否包含播放位置信息
            const nestedPosition = nestedUrlParams.get('position');
            const nestedIndex = nestedUrlParams.get('index');
            const nestedTitle = nestedUrlParams.get('title');

            if (nestedVideoUrl) {
                videoUrl = nestedVideoUrl;

                // 更新当前URL参数
                const url = new URL(window.location.href);
                if (!urlParams.has('position') && nestedPosition) {
                    url.searchParams.set('position', nestedPosition);
                }
                if (!urlParams.has('index') && nestedIndex) {
                    url.searchParams.set('index', nestedIndex);
                }
                if (!urlParams.has('title') && nestedTitle) {
                    url.searchParams.set('title', nestedTitle);
                }
                // 替换当前URL
                window.history.replaceState({}, '', url);
            } else {
                showError('历史记录链接无效，请返回首页重新访问');
            }
        } catch (e) {
        }
    }

    // 保存当前视频URL
    currentVideoUrl = videoUrl || '';

    // 从localStorage获取数据
    currentVideoTitle = title || localStorage.getItem('currentVideoTitle') || '未知视频';
    currentEpisodeIndex = index;

    // 设置自动连播开关状态
    autoplayEnabled = localStorage.getItem('autoplayEnabled') !== 'false'; // 默认为true
    document.getElementById('autoplayToggle').checked = autoplayEnabled;

    // 获取广告过滤设置
    adFilteringEnabled = localStorage.getItem(PLAYER_CONFIG.adFilteringStorage) !== 'false'; // 默认为true

    // 监听自动连播开关变化
    document.getElementById('autoplayToggle').addEventListener('change', function (e) {
        autoplayEnabled = e.target.checked;
        localStorage.setItem('autoplayEnabled', autoplayEnabled);
    });

    // 优先使用URL传递的集数信息，否则从localStorage获取
    try {
        if (episodesList) {
            // 如果URL中有集数数据，优先使用它
            currentEpisodes = JSON.parse(decodeURIComponent(episodesList));

        } else {
            // 否则从localStorage获取
            currentEpisodes = JSON.parse(localStorage.getItem('currentEpisodes') || '[]');

        }

        // 收藏链接可能属于另一部影片，不显示上次留在浏览器里的剧集。
        if (!Array.isArray(currentEpisodes) || (videoUrl && !currentEpisodes.includes(videoUrl))) {
            currentEpisodes = videoUrl ? [videoUrl] : [];
        }

        // 旧链接中的下标可能已因清单倒序而改变。先用实际播放地址定位。
        if (videoUrl && currentEpisodes[index]!==videoUrl) {
            index=currentEpisodes.indexOf(videoUrl);
            const corrected=new URL(location.href);
            corrected.searchParams.set('index',index);
            history.replaceState(history.state,'',corrected);
        }
        // 检查集数索引是否有效，如果无效则调整为0
        if (!Number.isInteger(index) || index < 0 || (currentEpisodes.length > 0 && index >= currentEpisodes.length)) {
            // 如果索引太大，则使用最大有效索引
            if (index >= currentEpisodes.length && currentEpisodes.length > 0) {
                index = currentEpisodes.length - 1;
            } else {
                index = 0;
            }

            // 更新URL以反映修正后的索引
            const newUrl = new URL(window.location.href);
            newUrl.searchParams.set('index', index);
            window.history.replaceState({}, '', newUrl);
        }

        // 更新当前索引为验证过的值
        currentEpisodeIndex = index;

        episodesReversed = localStorage.getItem('episodesReversed') === 'true';
    } catch (e) {
        currentEpisodes = [];
        currentEpisodeIndex = 0;
        episodesReversed = false;
    }

    // 设置页面标题
    document.title = currentVideoTitle + ' - LibreTV播放器';
    document.getElementById('videoTitle').textContent = currentVideoTitle;

    // 初始化播放器
    if (videoUrl) {
        initPlayer(videoUrl);
    } else {
        showError('无效的视频链接');
    }

    // 渲染源信息
    renderResourceInfoBar();
    FilmInfo.show(sourceCode, urlParams.get('id'));
    document.getElementById('episodePanel').hidden = currentEpisodes.length < 2;

    // 更新集数信息
    updateEpisodeInfo();

    // 渲染集数列表
    renderEpisodes();

    // 更新按钮状态
    updateButtonStates();

    // 更新排序按钮状态
    updateOrderButton();

    // 添加对进度条的监听，确保点击准确跳转
    setTimeout(() => {
        setupProgressBarPreciseClicks();
    }, 1000);

    // 添加键盘快捷键事件监听
    document.addEventListener('keydown', handleKeyboardShortcuts);

    // 添加页面离开事件监听，保存播放位置
    window.addEventListener('beforeunload', saveCurrentProgress);

    // 新增：页面隐藏（切后台/切标签）时也保存
    document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') {
            saveCurrentProgress();
        }
    });
}

// 切集重建播放器时，保存进度的监听器也要绑定到新的视频元素。
function observeProgress(video,signal) {
    let lastSave=0;
    video.addEventListener('pause',saveCurrentProgress,{signal});
    video.addEventListener('timeupdate',()=>{
        const now=Date.now();
        if (now-lastSave>5000) {
            saveCurrentProgress();
            lastSave=now;
        }
    },{signal});
}

// 处理键盘快捷键
function handleKeyboardShortcuts(e) {
    if (!document.getElementById('modal').classList.contains('hidden')) {
        if (e.key === 'Escape') closeModal();
        return;
    }
    if (document.querySelector('dialog[open]')) return;
    // 忽略输入框中的按键事件
    if (e.target.closest('input,textarea,select,button,[contenteditable]')) return;

    // Alt + 左箭头 = 上一集
    if (e.altKey && e.key === 'ArrowLeft') {
        if (adjacentEpisode(-1)>=0) {
            playPreviousEpisode();
            showShortcutHint('上一集', 'left');
            e.preventDefault();
        }
    }

    // Alt + 右箭头 = 下一集
    if (e.altKey && e.key === 'ArrowRight') {
        if (adjacentEpisode(1)>=0) {
            playNextEpisode();
            showShortcutHint('下一集', 'right');
            e.preventDefault();
        }
    }

    // 左箭头 = 快退
    if (!e.altKey && e.key === 'ArrowLeft') {
        if (art && art.currentTime > 5) {
            art.currentTime -= 5;
            showShortcutHint('快退', 'left');
            e.preventDefault();
        }
    }

    // 右箭头 = 快进
    if (!e.altKey && e.key === 'ArrowRight') {
        if (art && art.currentTime < art.duration - 5) {
            art.currentTime += 5;
            showShortcutHint('快进', 'right');
            e.preventDefault();
        }
    }

    // 上箭头 = 音量+
    if (e.key === 'ArrowUp') {
        if (art && art.volume < 1) {
            art.volume += 0.1;
            showShortcutHint('音量+', 'up');
            e.preventDefault();
        }
    }

    // 下箭头 = 音量-
    if (e.key === 'ArrowDown') {
        if (art && art.volume > 0) {
            art.volume -= 0.1;
            showShortcutHint('音量-', 'down');
            e.preventDefault();
        }
    }

    // 空格 = 播放/暂停
    if (e.key === ' ') {
        if (art) {
            art.toggle();
            showShortcutHint('播放/暂停', 'play');
            e.preventDefault();
        }
    }

    // f 键 = 切换全屏
    if (e.key === 'f' || e.key === 'F') {
        if (art) {
            art.fullscreen = !art.fullscreen;
            showShortcutHint('切换全屏', 'fullscreen');
            e.preventDefault();
        }
    }
}

// 显示快捷键提示
function showShortcutHint(text, direction) {
    const hintElement = document.getElementById('shortcutHint');
    const textElement = document.getElementById('shortcutText');
    const iconElement = document.getElementById('shortcutIcon');

    // 清除之前的超时
    if (shortcutHintTimeout) {
        clearTimeout(shortcutHintTimeout);
    }

    // 设置文本和图标方向
    textElement.textContent = text;

    if (direction === 'left') {
        iconElement.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"></path>';
    } else if (direction === 'right') {
        iconElement.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"></path>';
    }  else if (direction === 'up') {
        iconElement.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 15l7-7 7 7"></path>';
    } else if (direction === 'down') {
        iconElement.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"></path>';
    } else if (direction === 'fullscreen') {
        iconElement.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5v-4m0 4h-4m4 0l-5-5"></path>';
    } else if (direction === 'play') {
        iconElement.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 3l14 9-14 9V3z"></path>';
    }

    // 显示提示
    hintElement.classList.add('show');

    // 两秒后隐藏
    shortcutHintTimeout = setTimeout(() => {
        hintElement.classList.remove('show');
    }, 2000);
}

function usesNativeVideo(videoUrl) {
    return /^https:\/\/(?:archive\.org\/download|[\w.-]+\.archive\.org\/\d+\/items|assets\.science\.nasa\.gov\/content)\//i.test(videoUrl);
}

// 初始化播放器
function initPlayer(videoUrl) {
    if (!videoUrl) {
        return
    }

    const params = new URLSearchParams(location.search);
    const disc = (params.get('source_code') || params.get('source')) === 'archive' && QualitySources.discFile(params.get('id'), videoUrl);
    const mediaType = disc ? 'disc' : detectMediaType(videoUrl);
    let stopDisc;
    // Archive 的下载节点允许原生视频播放，部分节点不提供跨域像素读取权限。
    const nativeVideo = usesNativeVideo(videoUrl);
    const generation = ++playerGeneration;

    function destroyFlv() {
        const player = currentFlv;
        currentFlv = null;
        try { player?.pause?.(); } catch {}
        try { player?.unload?.(); } catch {}
        try { player?.detachMediaElement?.(); } catch {}
        try { player?.destroy?.(); } catch {}
    }

    // 销毁旧实例
    if (art) {
        art.destroy();
        art = null;
    }
    destroyFlv();

    document.getElementById('recoveryControls').hidden=true;
    const controls = document.getElementById('discControls');
    controls.hidden = !disc;
    if (disc) {
        document.getElementById('discFormat').textContent = disc.file.split('.').pop().toUpperCase() + ' · 原文件';
        document.getElementById('useCompatible').onclick = async () => {
            try {
                const detail = await QualitySources.detail('archive', disc.id, AbortSignal.timeout(15000));
                if (generation !== playerGeneration) return;
                const destination = new URL(location.href);
                destination.searchParams.set('url',detail.episodes[0]);
                destination.searchParams.set('position',Math.floor(art.currentTime || 0));
                destination.searchParams.delete('episodes');
                location.replace(destination.href);
            } catch { showToast('兼容版暂时无法加载，请稍后重试','error'); }
        };
    }

    // 配置HLS.js选项
    const hlsConfig = {
        debug: false,
        fLoader: Offline.fragmentLoader,
        loader: adFilteringEnabled ? CustomHlsJsLoader : Hls.DefaultConfig.loader,
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 30,
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        maxBufferSize: 60 * 1000 * 1000,
        capLevelToPlayerSize: false,
        maxBufferHole: 0.5,
        fragLoadingMaxRetry: 2,
        fragLoadingMaxRetryTimeout: 4000,
        fragLoadingRetryDelay: 1000,
        manifestLoadingMaxRetry: 1,
        manifestLoadingRetryDelay: 1000,
        levelLoadingMaxRetry: 2,
        levelLoadingRetryDelay: 1000,
        startLevel: -1,
        // 直接播放按初始带宽估算选中的首段，后续用实际下载速度调节。
        testBandwidth: false,
        abrEwmaDefaultEstimate: 500000,
        abrBandWidthFactor: 0.95,
        abrBandWidthUpFactor: 0.7,
        abrMaxWithRealBitrate: true,
        stretchShortVideoTrack: true,
        appendErrorMaxRetry: 5,  // 增加尝试次数
        liveSyncDurationCount: 3,
        liveDurationInfinity: false
    };

    const episodeControls = currentEpisodes.length > 1 ? [
        { name:'previous',position:'left',index:12,html:'上一集',click:()=>playPreviousEpisode() },
        { name:'next',position:'left',index:13,html:'下一集',click:()=>playNextEpisode() }
    ] : [];
    // Create new ArtPlayer instance
    art = new Artplayer({
        container: '#player',
        controls: [...episodeControls, {
            name:'languages',position:'right',index:2,html:'音轨与字幕',
            click:()=>document.getElementById('openTracks').click()
        }],
        url: videoUrl,
        // 只有 HLS 和 FLV 需要自定义解码器，MP4/WebM 交给浏览器原生播放。
        type: ['m3u8', 'flv', 'disc'].includes(mediaType) ? mediaType : '',
        title: currentVideoTitle,
        volume: 0.8,
        isLive: false,
        muted: false,
        autoplay: true,
        pip: true,
        autoSize: false,
        autoMini: true,
        screenshot: !nativeVideo,
        setting: true,
        loop: false,
        flip: false,
        playbackRate: true,
        aspectRatio: false,
        fullscreen: true,
        fullscreenWeb: true,
        subtitleOffset: false,
        miniProgressBar: true,
        mutex: true,
        backdrop: true,
        playsInline: true,
        autoPlayback: false,
        airplay: true,
        hotkey: false,
        theme: '#73d6b0',
        lang: navigator.language.toLowerCase(),
        moreVideoAttr: nativeVideo ? {} : {
            crossOrigin: 'anonymous',
        },
        customType: {
            disc: function (video) {
                stopDisc?.();
                stopDisc = DiscPlayer.mount(video, disc, () => {
                    if (generation !== playerGeneration) return;
                    document.getElementById('discFormat').textContent = '蓝光播放中断，请切回兼容版';
                    showError('蓝光加载失败，当前网络或浏览器可能不支持。请选择“切回兼容版”。');
                });
            },
            m3u8: function (video, url) {
                recovery?.destroy();
                recovery=null;
                releaseQuality?.();
                releaseTracks?.();
                releaseTracks=null;
                currentHls?.destroy();
                currentHls = null;
                if (!Hls.isSupported()) {
                    if (video.canPlayType('application/vnd.apple.mpegurl')) {
                        releaseQuality = bindVideoQuality(video, null, 'quality', 'preferredQualityHeight');
                        releaseTracks=PlayerTracks.mount(video,null);
                        video.src = url;
                        video.play().catch(() => {});
                    } else {
                        showError('当前浏览器不支持 HLS 播放，请更换浏览器');
                    }
                    return;
                }
                // 续播直接从目标分片开始，不用先拉取片头。切集时重新读取当前地址的进度。
                const query=new URLSearchParams(location.search);
                const progress=Library.read('videoProgress_'+getVideoId(),null);
                const startPosition=PlaybackRecovery.startAt(query,progress);
                const hls = new Hls({...hlsConfig,startPosition,autoStartLoad:startPosition<=0});
                currentHls = hls;
                releaseTracks=PlayerTracks.mount(video,hls);
                releaseQuality = bindVideoQuality(video, hls, 'quality', 'preferredQualityHeight',
                    query.get('quality'));

                if (startPosition>0) {
                    // 单档清单在准备起播时已有片长。多档流需等选中档位的清单返回后再核对。
                    const validate=details=>{
                        if (!details || details.live || !Number.isFinite(details.totalduration)) return startPosition;
                        return PlaybackRecovery.startAt(query,progress,details.totalduration);
                    };
                    hls.once(Hls.Events.MANIFEST_PARSED,()=>{
                        if (currentHls!==hls) return;
                        const details=hls.levels[0]?.details;
                        if (!details) hls.once(Hls.Events.LEVEL_LOADED,(_,data)=>{
                            if (currentHls!==hls) return;
                            const valid=validate(data.details);
                            if (valid===startPosition) return;
                            hls.config.startPosition=valid;
                            hls.startLoad(Math.max(0,valid));
                        });
                        hls.config.startPosition=validate(details);
                        hls.startLoad(hls.config.startPosition);
                        hls.config.autoStartLoad=true;
                    });
                }
                recovery = monitorPlayback(video,hls,url);
                document.getElementById('recoveryControls').hidden=false;

                // enable airplay, from https://github.com/video-dev/hls.js/issues/5989
                // 检查是否已存在source元素，如果存在则更新，不存在则创建
                let sourceElement = video.querySelector('source');
                if (sourceElement) {
                    // 更新现有source元素的URL
                    sourceElement.src = url;
                } else {
                    // 创建新的source元素
                    sourceElement = document.createElement('source');
                    sourceElement.src = url;
                    video.appendChild(sourceElement);
                }
                video.disableRemotePlayback = false;

                hls.on(Hls.Events.MANIFEST_PARSED, function () {
                    video.play().catch(error => {
                        if (hls===currentHls && error.name === 'NotAllowedError') {
                            recovery?.blocked();
                            document.getElementById('player-loading').style.display = 'none';
                        }
                    });
                });

                hls.attachMedia(video);
                hls.loadSource(url);
            },
            // FLV 直播或点播使用 mpegts.js，按需加载避免增加首屏体积。
            flv: function (video, url) {
                releaseQuality?.();
                releaseQuality = null;
                destroyFlv();
                const setup = async () => {
                    try {
                        if (!window.mpegts) await Library.loadScript('libs/mpegts.js?v=1.8.2');
                        if (generation !== playerGeneration || !art || art.video !== video) return;
                        if (!window.mpegts?.isSupported()) {
                            showError('当前浏览器不支持 FLV 播放，请切换 MP4 或 HLS 播放源');
                            return;
                        }
                        const player = window.mpegts.createPlayer({ type: 'flv', isLive: false, url }, {
                            enableStashBuffer: true,
                            stashInitialSize: 384 * 1024
                        });
                        if (generation !== playerGeneration || !art || art.video !== video) {
                            try { player.destroy?.(); } catch {}
                            return;
                        }
                        currentFlv = player;
                        releaseQuality = bindVideoQuality(video, null, 'quality', 'preferredQualityHeight');
                        player.on(window.mpegts.Events.ERROR, () => {
                            if (player === currentFlv) showError('FLV 源加载失败，请切换播放源');
                        });
                        player.attachMediaElement(video);
                        player.load();
                        video.disableRemotePlayback = false;
                        video.play().catch(() => {});
                    } catch {
                        if (generation === playerGeneration) showError('FLV 播放器加载失败，请切换播放源');
                    }
                };
                setup();
            }
        }
    });

    const observations = new AbortController();
    const sourceKey = params.get('source_code') || params.get('source');
    if (mediaType!=='m3u8') releaseTracks=PlayerTracks.mount(art.video,null);
    observeProgress(art.video,observations.signal);
    SourceTrial.observe(art.video, sourceKey, observations.signal);
    art.on('destroy', () => observations.abort());

    // 原生 MP4/WebM 不经过 customType，直接监听解码尺寸以显示实际分辨率。
    if (mediaType !== 'm3u8' && mediaType !== 'flv' && art.video) {
        releaseQuality = bindVideoQuality(art.video, null, 'quality', 'preferredQualityHeight');
    }

    // artplayer 没有 'fullscreenWeb:enter', 'fullscreenWeb:exit' 等事件
    // 所以原控制栏隐藏代码并没有起作用
    // 实际起作用的是 artplayer 默认行为，它支持自动隐藏工具栏
    // 但有一个 bug： 在副屏全屏时，鼠标移出副屏后不会自动隐藏工具栏
    // 下面进一并重构和修复：
    let hideTimer;

    // 隐藏控制栏
    function hideControls() {
        if (art && art.controls) {
            art.controls.show = false;
        }
    }

    // 重置计时器，计时器超时时间与 artplayer 保持一致
    function resetHideTimer() {
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => {
            hideControls();
        }, Artplayer.CONTROL_HIDE_TIME);
    }

    // 处理鼠标离开浏览器窗口
    function handleMouseOut(e) {
        if (e && !e.relatedTarget) {
            resetHideTimer();
        }
    }

    // 全屏状态切换时注册/移除 mouseout 事件，监听鼠标移出屏幕事件
    // 从而对播放器状态栏进行隐藏倒计时
    function handleFullScreen(isFullScreen, isWeb) {
        if (isFullScreen) {
            document.addEventListener('mouseout', handleMouseOut);
        } else {
            document.removeEventListener('mouseout', handleMouseOut);
            // 退出全屏时清理计时器
            clearTimeout(hideTimer);
        }

        if (!isWeb) {
            if (window.screen.orientation && window.screen.orientation.lock) {
                window.screen.orientation.lock('landscape')
                    .then(() => {
                    })
                    .catch((error) => {
                    });
            }
        }
    }

    art.on('destroy', () => {
        recovery?.destroy();
        recovery=null;
        stopDisc?.();
        releaseTracks?.();
        releaseTracks=null;
        clearTimeout(hideTimer);
        document.removeEventListener('mouseout', handleMouseOut);
        releaseQuality?.();
        releaseQuality = null;
        currentHls?.destroy();
        currentHls = null;
        destroyFlv();
    });

    // 播放器加载完成后初始隐藏工具栏
    art.on('ready', () => {
        if (mediaType !== 'm3u8' && mediaType !== 'flv' && !releaseQuality && art.video) {
            releaseQuality = bindVideoQuality(art.video, null, 'quality', 'preferredQualityHeight');
        }
        hideControls();
    });

    // 全屏 Web 模式处理
    art.on('fullscreenWeb', function (isFullScreen) {
        handleFullScreen(isFullScreen, true);
    });

    // 全屏模式处理
    art.on('fullscreen', function (isFullScreen) {
        handleFullScreen(isFullScreen, false);
    });

    // 清单返回时还没有画面，等第一帧就绪再收起封面。
    art.on('video:loadeddata', () => {
        document.getElementById('player-loading').style.display = 'none';
    });
    art.on('video:playing', () => {
        document.getElementById('error').style.display='none';
    });

    loadedVideoUrl=null;
    // ArtPlayer 在切集的 loadedmetadata 事件中先归零，等它完成再恢复本集进度。
    art.on('video:loadedmetadata', () => queueMicrotask(restorePlayback));
    function restorePlayback() {
        // 重连或恢复解码时可能再次收到元数据，不能跳回第一次打开页面的位置。
        if (generation!==playerGeneration || loadedVideoUrl===currentVideoUrl) return;
        loadedVideoUrl=currentVideoUrl;
        WatchTools.attach(art.video);
        videoHasEnded = false; // 视频加载时重置结束标志
        const query=new URLSearchParams(location.search);
        const progressKey='videoProgress_'+getVideoId();
        const progress=Library.read(progressKey,null);
        const position=PlaybackRecovery.startAt(query,progress,art.duration);
        if (position>=0) {
            art.currentTime=position;
            showPositionRestoreHint(position);
        } else if (!progress) {
            const initialVideo=art.video;
            Library.get(progressKey).then(data=>{
                if (art?.video!==initialVideo || art.currentTime>=3 || progressKey!=='videoProgress_'+getVideoId()) return;
                const saved=PlaybackRecovery.startAt(query,data,art.duration);
                if (saved>10) {
                    art.currentTime=saved;
                    showPositionRestoreHint(saved);
                }
            }).catch(()=>{});
        }

        // 设置进度条点击监听
        setupProgressBarPreciseClicks();

        // 视频加载成功后，在稍微延迟后将其添加到观看历史
        const loadingUrl=currentVideoUrl;
        setTimeout(()=>{
            if (generation===playerGeneration && loadingUrl===currentVideoUrl) saveToHistory();
        },3000);

        // 启动定期保存播放进度
        startProgressSaveInterval();
    }

    // 错误处理
    art.on('video:error', function (error) {
        // 如果正在切换视频，忽略错误
        if (window.isSwitchingVideo || recovery || generation!==playerGeneration) {
            return;
        }

        // 隐藏所有加载指示器
        const loadingElements = document.querySelectorAll('#player-loading, .player-loading-container');
        loadingElements.forEach(el => {
            if (el) el.style.display = 'none';
        });

        const code=art.video.error?.code;
        showError(code===3 || code===4 ? '当前设备无法解码或打开此视频，请切换到 H.264 或其他片源。' :
            '视频播放失败，'+(error.message || '请重试或切换资源'));
    });

    // 添加移动端长按三倍速播放功能
    setupLongPressSpeedControl();

    // 视频播放结束事件
    art.on('video:ended', function () {
        videoHasEnded = true;

        clearVideoProgress();

        // 如果自动播放下一集开启，且确实有下一集
        if (autoplayEnabled && adjacentEpisode(1)>=0) {
            const endedUrl=currentVideoUrl;
            // 稍长延迟以确保所有事件处理完成
            setTimeout(() => {
                if (generation!==playerGeneration || endedUrl!==currentVideoUrl || !art.video.ended || !autoplayEnabled) return;
                playNextEpisode();
                videoHasEnded = false; // 重置标志
            }, 1000);
        } else {
            art.fullscreen = false;
        }
    });

    // 同一实例从缓冲恢复时会多次触发 playing，只绑定一次。
    art.video.addEventListener('dblclick', () => {
        art.fullscreen = !art.fullscreen;
        art.play();
    }, {signal:observations.signal});

    // 加载耗时较长时提供换源提示。
    const pendingPlayer = art;
    setTimeout(function () {
        if (pendingPlayer !== art || recovery) return;
        // 如果视频已经播放开始，则不显示错误
        if (art && art.video && art.video.currentTime > 0) {
            return;
        }

        const loadingElement = document.getElementById('player-loading');
        if (loadingElement && loadingElement.style.display !== 'none') {
            loadingElement.innerHTML = `
                <div class="loading-spinner"></div>
                <div>视频加载时间较长，请耐心等待...</div>
                <div style="font-size: 12px; color: #aaa; margin-top: 10px;">如长时间无响应，请尝试其他视频源</div>
            `;
        }
    }, 10000);
}

// 自定义M3U8 Loader用于过滤广告
class CustomHlsJsLoader extends Hls.DefaultConfig.loader {
    constructor(config) {
        super(config);
        const load = this.load.bind(this);
        this.load = function (context, config, callbacks) {
            // 拦截manifest和level请求
            if (context.type === 'manifest' || context.type === 'level') {
                const onSuccess = callbacks.onSuccess;
                callbacks.onSuccess = function (response, stats, context) {
                    // 如果是m3u8文件，处理内容以移除广告分段
                    if (response.data && typeof response.data === 'string') {
                        // 过滤掉广告段 - 实现更精确的广告过滤逻辑
                        response.data = filterAdsFromM3U8(response.data);
                    }
                    return onSuccess(response, stats, context);
                };
            }
            // 执行原始load方法
            load(context, config, callbacks);
        };
    }
}

// 显示错误
function showError(message) {
    const loadingEl = document.getElementById('player-loading');
    if (loadingEl) loadingEl.style.display = 'none';
    const errorEl = document.getElementById('error');
    if (errorEl) errorEl.style.display = 'flex';
    const errorMsgEl = document.getElementById('error-message');
    if (errorMsgEl) errorMsgEl.textContent = message;
}

function currentFilmInfo() {
    const params = new URLSearchParams(location.search);
    const meta=FilmInfo.load(params.get('source_code') || params.get('source'),params.get('id')) || {};
    // 单条分享地址不一定是第一集，不能套用另一份整剧清单的集号。
    if (meta.episodeNumbers && meta.episodeNumbers.length!==currentEpisodes.length) {
        return {...meta,episodeNumbers:undefined,episodeLabels:undefined};
    }
    return meta;
}

// 更新集数信息
function updateEpisodeInfo() {
    if (currentEpisodes.length > 0) {
        const label=FilmInfo.episodeLabel(currentFilmInfo(),currentEpisodeIndex);
        document.getElementById('episodeInfo').textContent = typeof label==='string'
            ? label : '第 ' + label + ' 集 · 共 ' + currentEpisodes.length + ' 集';
    } else {
        document.getElementById('episodeInfo').textContent = '无集数信息';
    }
}

// 更新按钮状态
function updateButtonStates() {
    const prevButton = document.getElementById('prevButton');
    const nextButton = document.getElementById('nextButton');

    // 处理上一集按钮
    if (adjacentEpisode(-1)>=0) {
        prevButton.classList.remove('bg-gray-700', 'cursor-not-allowed');
        prevButton.classList.add('bg-[#222]', 'hover:bg-[#333]');
        prevButton.removeAttribute('disabled');
    } else {
        prevButton.classList.add('bg-gray-700', 'cursor-not-allowed');
        prevButton.classList.remove('bg-[#222]', 'hover:bg-[#333]');
        prevButton.setAttribute('disabled', '');
    }

    // 处理下一集按钮
    if (adjacentEpisode(1)>=0) {
        nextButton.classList.remove('bg-gray-700', 'cursor-not-allowed');
        nextButton.classList.add('bg-[#222]', 'hover:bg-[#333]');
        nextButton.removeAttribute('disabled');
    } else {
        nextButton.classList.add('bg-gray-700', 'cursor-not-allowed');
        nextButton.classList.remove('bg-[#222]', 'hover:bg-[#333]');
        nextButton.setAttribute('disabled', '');
    }
}

// 渲染集数按钮
function renderEpisodes() {
    const episodesList = document.getElementById('episodesList');
    if (!episodesList) return;

    if (!currentEpisodes || currentEpisodes.length === 0) {
        episodesList.innerHTML = '<div class="col-span-full text-center text-gray-400 py-8">没有可用的集数</div>';
        return;
    }

    const meta=currentFilmInfo();
    const episodes = episodesReversed ? [...currentEpisodes].reverse() : currentEpisodes;
    let html = '';

    episodes.forEach((episode, index) => {
        // 根据倒序状态计算真实的剧集索引
        const realIndex = episodesReversed ? currentEpisodes.length - 1 - index : index;
        const isActive = realIndex === currentEpisodeIndex;

        html += `
            <button id="episode-${realIndex}" 
                    onclick="playEpisode(${realIndex})" 
                    class="episode-btn ${isActive ? 'episode-active' : ''}">
                ${FilmInfo.episodeLabel(meta,realIndex)}
            </button>
        `;
    });

    episodesList.innerHTML = html;
    const grid = document.getElementById('episodesGrid');
    const active = episodesList.querySelector('.episode-active');
    if (active && grid.clientHeight) {
        grid.scrollTop = active.offsetTop - (grid.clientHeight - active.offsetHeight) / 2;
    }
}

// 播放指定集数
function playEpisode(index) {
    // 确保index在有效范围内
    if (!Number.isInteger(index) || index < 0 || index >= currentEpisodes.length) {
        return;
    }

    if (index===currentEpisodeIndex && currentVideoUrl===currentEpisodes[index]) {
        if (art?.video?.error || document.getElementById('error').style.display==='flex') retryPlayback();
        else if (art?.video?.paused) art.play();
        return;
    }
    recovery?.destroy();
    recovery=null;
    if (sourceSearch && !sourceSearch.signal.aborted) closeModal();
    // 暂停时拖动进度条后切集也要保留刚选的位置。
    if (!videoHasEnded) {
        saveCurrentProgress();
    }

    // 清除进度保存计时器
    if (progressSaveInterval) {
        clearInterval(progressSaveInterval);
        progressSaveInterval = null;
    }

    // 首先隐藏之前可能显示的错误
    document.getElementById('error').style.display = 'none';
    // 显示加载指示器
    document.getElementById('player-loading').style.display = 'flex';
    document.getElementById('player-loading').innerHTML = `
        <div class="loading-spinner"></div>
        <div>正在加载视频...</div>
    `;

    // 准备切换剧集的URL
    const url = currentEpisodes[index];

    // 更新当前剧集索引
    const oldType=detectMediaType(currentVideoUrl);
    currentEpisodeIndex = index;
    currentVideoUrl = url;
    videoHasEnded = false; // 重置视频结束标志
    // 旧元素的 pause 可能延后触发，不能把上一集的进度写入下一集。
    loadedVideoUrl=null;

    // 更新URL参数（不刷新页面）
    const currentUrl = new URL(window.location.href);
    currentUrl.searchParams.set('index', index);
    currentUrl.searchParams.set('url', url);
    currentUrl.searchParams.delete('position');
    currentUrl.searchParams.delete('quality');
    currentUrl.searchParams.delete('autoFrom');
    window.history.replaceState({}, '', currentUrl.toString());

    if (isWebkit || oldType!==detectMediaType(url) || art.url===url) {
        initPlayer(url);
    } else {
        if (oldType!=='m3u8') {
            releaseTracks?.();
            releaseTracks=PlayerTracks.mount(art.video,null);
        }
        art.switch = url;
    }

    // 更新UI
    updateEpisodeInfo();
    updateButtonStates();
    renderEpisodes();

    // 重置用户点击位置记录
    userClickedPosition = null;
}

function adjacentEpisode(step) {
    return SourceQuality.adjacent(currentFilmInfo().episodeNumbers,currentEpisodes.length,currentEpisodeIndex,step);
}

// 播放上一集
function playPreviousEpisode() {
    playEpisode(adjacentEpisode(-1));
}

// 播放下一集
function playNextEpisode() {
    playEpisode(adjacentEpisode(1));
}

// 复制播放链接
function copyLinks() {
    // 尝试从URL中获取参数
    const urlParams = new URLSearchParams(window.location.search);
    const linkUrl = urlParams.get('url') || '';
    if (linkUrl !== '') {
        navigator.clipboard.writeText(linkUrl).then(() => {
            showToast('播放链接已复制', 'success');
        }).catch(err => {
            showToast('复制失败，请检查浏览器权限', 'error');
        });
    }
}

// 切换集数排序
function toggleEpisodeOrder() {
    episodesReversed = !episodesReversed;

    // 保存到localStorage
    localStorage.setItem('episodesReversed', episodesReversed);

    // 重新渲染集数列表
    renderEpisodes();

    // 更新排序按钮
    updateOrderButton();
}

// 更新排序按钮状态
function updateOrderButton() {
    const orderText = document.getElementById('orderText');
    const orderIcon = document.getElementById('orderIcon');

    if (orderText && orderIcon) {
        orderText.textContent = episodesReversed ? '正序' : '倒序';
        orderIcon.style.transform = episodesReversed ? 'rotate(180deg)' : '';
    }
}

// 设置进度条准确点击处理
function setupProgressBarPreciseClicks() {
    // 查找DPlayer的进度条元素
    const progressBar = document.querySelector('.dplayer-bar-wrap');
    if (!progressBar || !art || !art.video) return;

    // 移除可能存在的旧事件监听器
    progressBar.removeEventListener('mousedown', handleProgressBarClick);

    // 添加新的事件监听器
    progressBar.addEventListener('mousedown', handleProgressBarClick);

    // 在移动端也添加触摸事件支持
    progressBar.removeEventListener('touchstart', handleProgressBarTouch);
    progressBar.addEventListener('touchstart', handleProgressBarTouch);

    // 处理进度条点击
    function handleProgressBarClick(e) {
        if (!art || !art.video) return;

        // 计算点击位置相对于进度条的比例
        const rect = e.currentTarget.getBoundingClientRect();
        const percentage = (e.clientX - rect.left) / rect.width;

        // 计算点击位置对应的视频时间
        const duration = art.video.duration;
        let clickTime = percentage * duration;

        // 处理视频接近结尾的情况
        if (duration - clickTime < 1) {
            // 如果点击位置非常接近结尾，稍微往前移一点
            clickTime = Math.min(clickTime, duration - 1.5);

        }

        // 记录用户点击的位置
        userClickedPosition = clickTime;

        // 阻止默认事件传播，避免DPlayer内部逻辑将视频跳至末尾
        e.stopPropagation();

        // 直接设置视频时间
        art.seek(clickTime);
    }

    // 处理移动端触摸事件
    function handleProgressBarTouch(e) {
        if (!art || !art.video || !e.touches[0]) return;

        const touch = e.touches[0];
        const rect = e.currentTarget.getBoundingClientRect();
        const percentage = (touch.clientX - rect.left) / rect.width;

        const duration = art.video.duration;
        let clickTime = percentage * duration;

        // 处理视频接近结尾的情况
        if (duration - clickTime < 1) {
            clickTime = Math.min(clickTime, duration - 1.5);
        }

        // 记录用户点击的位置
        userClickedPosition = clickTime;

        e.stopPropagation();
        art.seek(clickTime);
    }
}

// 在播放器初始化后添加视频到历史记录
function saveToHistory() {
    // 确保 currentEpisodes 非空且有当前视频URL
    if (!currentEpisodes || currentEpisodes.length === 0 || !currentVideoUrl) {
        return;
    }

    // 尝试从URL中获取参数
    const urlParams = new URLSearchParams(window.location.search);
    const sourceName = urlParams.get('source') || '';
    const sourceCode = urlParams.get('source_code') || sourceName;
    const meta=currentFilmInfo();
    const id_from_params = urlParams.get('id'); // Get video ID from player URL (passed as 'id')

    // 获取当前播放进度
    let currentPosition = 0;
    let videoDuration = 0;

    if (art && art.video) {
        currentPosition = art.video.currentTime;
        videoDuration = art.video.duration;
    }

    // Define a show identifier: Prioritize sourceName_id, fallback to first episode URL or current video URL
    let show_identifier_for_video_info;
    if (sourceName && id_from_params) {
        show_identifier_for_video_info = `${sourceName}_${id_from_params}`;
    } else {
        show_identifier_for_video_info = (currentEpisodes && currentEpisodes.length > 0) ? currentEpisodes[0] : currentVideoUrl;
    }

    // 构建要保存的视频信息对象
    const videoInfo = {
        title: currentVideoTitle,
        directVideoUrl: currentVideoUrl, // Current episode's direct URL
        url: `player.html?url=${encodeURIComponent(currentVideoUrl)}&title=${encodeURIComponent(currentVideoTitle)}&source=${encodeURIComponent(sourceName)}&source_code=${encodeURIComponent(sourceCode)}&id=${encodeURIComponent(id_from_params || '')}&index=${currentEpisodeIndex}&position=${Math.floor(currentPosition || 0)}`,
        episodeIndex: currentEpisodeIndex,
        episodeNumber:meta.episodeNumbers?.[currentEpisodeIndex],
        episodeLabel:meta.episodeLabels?.[currentEpisodeIndex],
        year:meta.year,
        type:meta.type,
        kind:mediaKind({source_code:sourceCode,type_name:meta.type,vod_remarks:meta.remarks}),
        sourceName: sourceName,
        vod_id: id_from_params || '', // Store the ID from params as vod_id in history item
        sourceCode: sourceCode,
        showIdentifier: show_identifier_for_video_info, // Identifier for the show/series
        timestamp: Date.now(),
        playbackPosition: currentPosition,
        duration: videoDuration,
        episodes: currentEpisodes && currentEpisodes.length > 0 ? [...currentEpisodes] : []
    };
    
    try {
        const history = JSON.parse(localStorage.getItem('viewingHistory') || '[]');

        // 检查是否已经存在相同的系列记录 (基于标题、来源和 showIdentifier)
        const existingIndex = history.findIndex(item => 
            item.title === videoInfo.title && 
            item.sourceName === videoInfo.sourceName && 
            item.showIdentifier === videoInfo.showIdentifier
        );

        if (existingIndex !== -1) {
            // 存在则更新现有记录的当前集数、时间戳、播放进度和URL等
            const existingItem = history[existingIndex];
            const sameEpisode=existingItem.episodeNumber && videoInfo.episodeNumber ?
                existingItem.episodeNumber===videoInfo.episodeNumber : existingItem.episodeIndex===videoInfo.episodeIndex;
            existingItem.episodeIndex = videoInfo.episodeIndex;
            for (const field of ['episodeNumber','episodeLabel']) {
                existingItem[field]=videoInfo[field] || (sameEpisode ? existingItem[field] : undefined);
            }
            if (videoInfo.year) existingItem.year=videoInfo.year;
            if (videoInfo.type) existingItem.type=videoInfo.type;
            if (videoInfo.kind!=='其他') existingItem.kind=videoInfo.kind;
            existingItem.timestamp = videoInfo.timestamp;
            existingItem.sourceName = videoInfo.sourceName; // Should be consistent, but update just in case
            existingItem.sourceCode = videoInfo.sourceCode;
            existingItem.vod_id = videoInfo.vod_id;
            
            // Update URLs to reflect the current episode being watched
            existingItem.directVideoUrl = videoInfo.directVideoUrl; // Current episode's direct URL
            existingItem.url = videoInfo.url; // Player link for the current episode

            // 更新播放进度信息
            existingItem.playbackPosition = videoInfo.playbackPosition > 10 ? videoInfo.playbackPosition : (sameEpisode && existingItem.playbackPosition || 0);
            existingItem.duration = videoInfo.duration || (sameEpisode ? existingItem.duration : 0);
            
            // 更新集数列表（如果新的集数列表与存储的不同，例如集数增加了）
            if (videoInfo.episodes && videoInfo.episodes.length > 0) {
                if (!existingItem.episodes || 
                    !Array.isArray(existingItem.episodes) || 
                    existingItem.episodes.length !== videoInfo.episodes.length || 
                    !videoInfo.episodes.every((ep, i) => ep === existingItem.episodes[i])) { // Basic check for content change
                    existingItem.episodes = [...videoInfo.episodes]; // Deep copy
                }
            }
            
            // 移到最前面
            const updatedItem = history.splice(existingIndex, 1)[0];
            history.unshift(updatedItem);
        } else {
            // 添加新记录到最前面
            history.unshift(videoInfo);
        }

        // 限制历史记录数量为50条
        if (history.length > 100) history.splice(100);

        Library.history(history);
    } catch (e) {
    }
}

// 显示恢复位置提示
function showPositionRestoreHint(position) {
    if (!position || position < 10) return;

    // 创建提示元素
    const hint = document.createElement('div');
    hint.className = 'position-restore-hint';
    hint.innerHTML = `
        <div class="hint-content">
            已从 ${formatTime(position)} 继续播放
        </div>
    `;

    // 添加到播放器容器
    const playerContainer = document.querySelector('.player-container'); // Ensure this selector is correct
    if (playerContainer) { // Check if playerContainer exists
        playerContainer.appendChild(hint);
    } else {
        return; // Exit if container not found
    }

    // 显示提示
    setTimeout(() => {
        hint.classList.add('show');

        // 3秒后隐藏
        setTimeout(() => {
            hint.classList.remove('show');
            setTimeout(() => hint.remove(), 300);
        }, 3000);
    }, 100);
}

// 格式化时间为 mm:ss 格式
function formatTime(seconds) {
    if (isNaN(seconds)) return '00:00';

    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = Math.floor(seconds % 60);

    return `${minutes.toString().padStart(2, '0')}:${remainingSeconds.toString().padStart(2, '0')}`;
}

// 开始定期保存播放进度
function startProgressSaveInterval() {
    // 清除可能存在的旧计时器
    if (progressSaveInterval) {
        clearInterval(progressSaveInterval);
    }

    // 每30秒保存一次播放进度
    progressSaveInterval = setInterval(saveCurrentProgress, 30000);
}

// 保存当前播放进度
function saveCurrentProgress() {
    if (!art || !art.video || loadedVideoUrl!==currentVideoUrl) return;
    const currentTime = art.video.currentTime;
    const duration = art.video.duration;
    if (!Number.isFinite(duration) || !duration || currentTime < 1 || art.video.ended) return;

    // 在localStorage中保存进度
    const progressKey = `videoProgress_${getVideoId()}`;
    const progressData = {
        position: currentTime,
        duration: duration,
        timestamp: Date.now()
    };
    try {
        Library.put(progressKey,progressData).catch(() => {});
        localStorage.setItem(progressKey, JSON.stringify(progressData));
        // --- 新增：同步更新 viewingHistory 中的进度 ---
        try {
            const historyRaw = localStorage.getItem('viewingHistory');
            if (historyRaw) {
                const history = JSON.parse(historyRaw);
                // 同名翻拍和倒序重排不能共享进度。
                const idx = history.findIndex(item =>
                    item.title === currentVideoTitle &&
                    (!item.directVideoUrl || item.directVideoUrl===currentVideoUrl) &&
                    (!item.sourceName || item.sourceName === new URLSearchParams(location.search).get('source')) &&
                    (item.episodeIndex === undefined || item.episodeIndex === currentEpisodeIndex)
                );
                if (idx !== -1) {
                    // 只在进度有明显变化时才更新，减少写入
                    if (
                        Math.abs((history[idx].playbackPosition || 0) - currentTime) > 2 ||
                        Math.abs((history[idx].duration || 0) - duration) > 2
                    ) {
                        history[idx].playbackPosition = currentTime;
                        history[idx].duration = duration;
                        history[idx].timestamp = Date.now();
                        Library.history(history);
                    }
                }
            }
        } catch (e) {
        }
    } catch (e) {
    }
}

// 设置移动端长按三倍速播放功能
function setupLongPressSpeedControl() {
    if (!art || !art.video) return;

    const playerElement = document.getElementById('player');
    let longPressTimer = null;
    let originalPlaybackRate = 1.0;
    let isLongPress = false;

    // 显示快速提示
    function showSpeedHint(speed) {
        showShortcutHint(`${speed}倍速`, 'right');
    }

    // 禁用右键
    playerElement.oncontextmenu = () => {
        // 检测是否为移动设备
        const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

        // 只在移动设备上禁用右键
        if (isMobile) {
            const dplayerMenu = document.querySelector(".dplayer-menu");
            const dplayerMask = document.querySelector(".dplayer-mask");
            if (dplayerMenu) dplayerMenu.style.display = "none";
            if (dplayerMask) dplayerMask.style.display = "none";
            return false;
        }
        return true; // 在桌面设备上允许右键菜单
    };

    // 触摸开始事件
    playerElement.addEventListener('touchstart', function (e) {
        // 检查视频是否正在播放，如果没有播放则不触发长按功能
        if (art.video.paused) {
            return; // 视频暂停时不触发长按功能
        }

        // 保存原始播放速度
        originalPlaybackRate = art.video.playbackRate;

        // 设置长按计时器
        longPressTimer = setTimeout(() => {
            // 再次检查视频是否仍在播放
            if (art.video.paused) {
                clearTimeout(longPressTimer);
                longPressTimer = null;
                return;
            }

            // 长按超过500ms，设置为3倍速
            art.video.playbackRate = 3.0;
            isLongPress = true;
            showSpeedHint(3.0);

            // 只在确认为长按时阻止默认行为
            e.preventDefault();
        }, 500);
    }, { passive: false });

    // 触摸结束事件
    playerElement.addEventListener('touchend', function (e) {
        // 清除长按计时器
        if (longPressTimer) {
            clearTimeout(longPressTimer);
            longPressTimer = null;
        }

        // 如果是长按状态，恢复原始播放速度
        if (isLongPress) {
            art.video.playbackRate = originalPlaybackRate;
            isLongPress = false;
            showSpeedHint(originalPlaybackRate);

            // 阻止长按后的点击事件
            e.preventDefault();
        }
        // 如果不是长按，则允许正常的点击事件（暂停/播放）
    });

    // 触摸取消事件
    playerElement.addEventListener('touchcancel', function () {
        // 清除长按计时器
        if (longPressTimer) {
            clearTimeout(longPressTimer);
            longPressTimer = null;
        }

        // 如果是长按状态，恢复原始播放速度
        if (isLongPress) {
            art.video.playbackRate = originalPlaybackRate;
            isLongPress = false;
        }
    });

    // 触摸移动事件 - 防止在长按时触发页面滚动
    playerElement.addEventListener('touchmove', function (e) {
        if (isLongPress) {
            e.preventDefault();
        }
    }, { passive: false });

    // 视频暂停时取消长按状态
    art.video.addEventListener('pause', function () {
        if (isLongPress) {
            art.video.playbackRate = originalPlaybackRate;
            isLongPress = false;
        }

        if (longPressTimer) {
            clearTimeout(longPressTimer);
            longPressTimer = null;
        }
    });
}

// 清除视频进度记录
function clearVideoProgress() {
    const progressKey = `videoProgress_${getVideoId()}`;
    try {
        Library.remove(progressKey).catch(() => {});
        localStorage.removeItem(progressKey);
    } catch (e) {
    }
}

// 获取视频唯一标识
function getVideoId() {
    // 使用视频标题和集数索引作为唯一标识
    // If currentVideoUrl is available and more unique, prefer it. Otherwise, fallback.
    if (currentVideoUrl) {
        return `${encodeURIComponent(currentVideoUrl)}`;
    }
    return `${encodeURIComponent(currentVideoTitle)}_${currentEpisodeIndex}`;
}

let controlsLocked = false;
function toggleControlsLock() {
    const container = document.getElementById('playerContainer');
    controlsLocked = !controlsLocked;
    container.classList.toggle('controls-locked', controlsLocked);
    const icon = document.getElementById('lockIcon');
    // 切换图标：锁 / 解锁
    icon.innerHTML = controlsLocked
        ? '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d=\"M12 15v2m0-8V7a4 4 0 00-8 0v2m8 0H4v8h16v-8H6v-6z\"/>'
        : '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d=\"M15 11V7a3 3 0 00-6 0v4m-3 4h12v6H6v-6z\"/>';
}

// 支持在iframe中关闭播放器
function closeEmbeddedPlayer() {
    try {
        if (window.self !== window.top) {
            // 如果在iframe中，尝试调用父窗口的关闭方法
            if (window.parent && typeof window.parent.closeVideoPlayer === 'function') {
                window.parent.closeVideoPlayer();
                return true;
            }
        }
    } catch (e) {
        console.error('尝试关闭嵌入式播放器失败:', e);
    }
    return false;
}

function renderResourceInfoBar() {
    const params = new URLSearchParams(location.search);
    const source = params.get('source_code') || params.get('source') || '';
    const custom = source.startsWith('custom_') ? getCustomApiInfo(source.slice(7)) : null;
    document.getElementById('playingSourceName').textContent =
        API_SITES[source]?.name || custom?.name || source || '当前播放源';
}

function playbackFilm() {
    const params=new URLSearchParams(location.search);
    const source=params.get('source_code') || params.get('source');
    const meta=currentFilmInfo();
    return {
        title:currentVideoTitle, year:meta.year, index:currentEpisodeIndex, source, id:params.get('id'),
        number:meta.episodeNumbers?.[currentEpisodeIndex], count:currentEpisodes.length,
        url:currentVideoUrl, matches:meta.matches, multipleLines:meta.multipleLines,
        kind:mediaKind({type_name:meta.type,source_code:source,vod_remarks:meta.remarks})
    };
}

function resumePosition(position) {
    if (position>0) return position;
    const saved=Number(new URLSearchParams(location.search).get('position'));
    if (saved>0 && Number.isFinite(saved)) return saved;
    const progress=Library.read('videoProgress_'+getVideoId(),null);
    return progress?.position>10 && progress.position<progress.duration-2 ? progress.position : 0;
}

function retryPlayback() {
    const next=new URL(location.href);
    const position=resumePosition(art?.video?.currentTime);
    if (position>0) {
        next.searchParams.set('position',position);
        if (!next.searchParams.has('quality')) next.searchParams.set('quality','auto');
    }
    next.searchParams.delete('autoFrom');
    saveCurrentProgress();
    if (next.href===location.href) location.reload();
    else location.replace(next.href);
}

function switchToSource(film,entry,position,target,visited) {
    if (film.url!==currentVideoUrl || film.index!==currentEpisodeIndex) return;
    const destination=new URL(SourceQuality.destination(location.href,film.title,entry,position,target));
    if (visited) destination.searchParams.set('autoFrom',[...visited,film.source].join(','));
    saveCurrentProgress();
    FilmInfo.save(entry.key,entry.hit.vod_id,entry.data.videoInfo || {},{...entry.hit,alternatives:film.matches});
    try {
        localStorage.setItem('currentVideoTitle',film.title);
        localStorage.setItem('currentEpisodes',JSON.stringify(entry.data.episodes));
        localStorage.setItem('currentEpisodeIndex',entry.index);
        localStorage.setItem('currentSourceCode',entry.key);
        localStorage.setItem('lastPlayTime',Date.now());
    } catch {}
    recovery?.destroy();
    recovery=null;
    closeModal();
    location.replace(destination.href);
}

const autoQualityButtons=document.querySelectorAll('[data-recover-auto]');
for (const button of autoQualityButtons) button.addEventListener('click',()=>{
    if (!recovery) return;
    document.getElementById('qualitySelect').value='-1';
    recovery.useAuto();
});

function monitorPlayback(video,hls,url) {
    const visited=(new URLSearchParams(location.search).get('autoFrom')||'').split(',').filter(Boolean);
    const loading=document.getElementById('player-loading');
    const state=document.getElementById('recoveryStatus');
    const status=text=>{
        state.textContent=text;
        state.hidden=loading.style.display!=='none';
        if (state.hidden && loading.lastElementChild) {
            loading.lastElementChild.textContent=text || '正在加载视频…';
        }
    };
    return PlaybackRecovery.watch({
        video,hls,url,status,startPosition:hls.config.startPosition,
        offerAuto:(visible,failed=false)=>{
            for (const button of autoQualityButtons) {
                button.hidden=!visible || Boolean(button.closest('#error'))!==failed;
            }
        },
        compatible:()=>{
            const current=hls.levels[hls.currentLevel] || hls.levels[hls.loadLevel];
            const next=compatibleLevel(hls.levels);
            if (!hls.autoLevelEnabled || next<0 || !needsCompatibility(current)) return false;
            hls.loadLevel=next;
            document.getElementById('qualitySelect').value=String(next);
            return true;
        },
        enabled:()=>autoSwitch.checked,
        busy:()=>hls!==currentHls || url!==currentVideoUrl || Boolean(sourceSearch && !sourceSearch.signal.aborted),
        failure:message=>{
            if (message) return showError(message);
            loading.style.display='none';
            document.getElementById('error').style.display='none';
        },
        async find(signal,{duration,position}) {
            const film=playbackFilm();
            const keys=PlaybackRecovery.candidates(film,TVSettings.active(selectedAPIs),visited);
            const at=resumePosition(position);
            return PlaybackRecovery.find(keys,film,signal,async (entry,task,sampleMs)=>{
                const actual=await probeDecodedResolution(entry.url,sampleMs,task,{
                    directOnly:true,verify:true,sample:true,startPosition:at,crossOrigin:!usesNativeVideo(entry.url),
                    loader:adFilteringEnabled ? CustomHlsJsLoader : undefined
                });
                return actual.playing && actual.decoded && (duration>0 || actual.duration>=60) &&
                    SourceQuality.compatibleDuration(duration,actual.duration,at);
            });
        },
        switchTo:(entry,position)=>switchToSource(playbackFilm(),entry,resumePosition(position),null,visited)
    });
}

// 用户打开面板后才进行完整扫描，关闭后中止未完成的请求。
let sourceSearch;
let qualityCache;

document.getElementById('qualitySelect').addEventListener('change', () => {
    recovery?.changeQuality();
    const current = new URL(location.href);
    current.searchParams.delete('quality');
    current.searchParams.delete('position');
    history.replaceState(history.state, '', current);
    closeModal();
});

async function showSwitchResourceModal(view = 'source', refresh = false) {
    window.ensurePasswordProtection();
    sourceSearch?.abort();
    sourceSearch = new AbortController();
    const {signal} = sourceSearch;
    const film=playbackFilm();
    const {source}=film;
    recovery?.recheck();
    signal.addEventListener('abort',()=>recovery?.recheck(),{once:true});
    const byId = id => document.getElementById(id);
    const modal = byId('modal');
    const state = byId('qualityStatus');
    const list = Library.element('div', undefined, 'switch-list');
    const stale = () => signal.aborted || modal.classList.contains('hidden') ||
        film.url !== currentVideoUrl || film.index !== currentEpisodeIndex;
    const sources = TVSettings.active(selectedAPIs).filter(key => (key !== source || film.multipleLines) &&
        (API_SITES[key] || /^custom_\d+$/.test(key)));
    const known = new Set(film.matches?.map(item => item.source_code));
    sources.sort((a,b) => Number(known.has(b)) - Number(known.has(a)));
    const cacheKey = JSON.stringify([film.url, film.year, film.index, sources]);
    if (refresh || qualityCache?.key !== cacheKey || qualityCache.expires < Date.now()) {
        qualityCache = {key:cacheKey, expires:Date.now()+120000, results:new Map(), completed:new Set()};
    }
    const {results,completed} = qualityCache;
    let checking = false;
    let warning = '';
    byId('modalTitle').textContent = film.title + (film.count > 1 ? ' · 第' + (film.number || film.index+1) + '集' : '');
    byId('modalContent').replaceChildren(list);
    modal.classList.remove('hidden');
    byId('byQuality').onclick = () => changeView('quality');
    byId('bySource').onclick = () => changeView('source');
    byId('refreshQuality').onclick = () => showSwitchResourceModal(view, true);
    const updateCurrent = () => {
        const video=art?.video;
        const size=formatVideoResolution(video?.videoWidth,video?.videoHeight);
        const text=[byId('playingSourceName').textContent,size?'实际 '+size:'等待画面'];
        if (video && size) {
            const ranges=video.buffered;
            for (let i=0;i<ranges.length;i++) {
                if (ranges.start(i)<=video.currentTime && video.currentTime<ranges.end(i)) {
                    text.push('已缓冲 '+Math.floor(ranges.end(i)-video.currentTime)+' 秒');
                    break;
                }
            }
        }
        const label=text.join(' · ');
        if (byId('qualityNow').textContent!==label) byId('qualityNow').textContent=label;
    };
    updateCurrent();
    for (const event of ['loadeddata','resize','progress','timeupdate'])
        art?.video?.addEventListener(event,updateCurrent,{signal});

    function changeView(next) {
        if (checking) return;
        view = next;
        warning = '';
        byId('byQuality').setAttribute('aria-pressed', String(view === 'quality'));
        byId('bySource').setAttribute('aria-pressed', String(view === 'source'));
        byId('modalContent').scrollTop = 0;
        render();
    }
    function render() {
        if (checking || stale()) return;
        const entries = [...results.values()];
        const groups = SourceQuality.groups(entries, SourceTrial.order);
        const rows = [];
        function row(label, hint, action, disabled = false) {
            const button = Library.button('', action);
            button.append(Library.element('span', label), Library.element('span', hint));
            button.disabled = disabled;
            rows.push(button);
        }
        if (view === 'quality') {
            for (const {width,height,options,confirmed} of groups) {
                const target = {width,height};
                const proof=!confirmed ? '清单标注' : confirmed===options.length ? '实测' : confirmed+' 条实测';
                const hint = (options.length > 1 ? options.length+' 条线路' : options[0].name)+' · '+proof;
                row(SourceQuality.label(target), hint, () => select(options, target));
            }
        } else {
            for (const entry of entries.slice().sort(SourceTrial.order)) {
                const dims=entry.levels.map(level=>{
                    const size=SourceQuality.size(level);
                    return (entry.actual && SourceQuality.size(entry.actual)===size ? '实测 ' : '标称 ')+size;
                }).join(' / ');
                const hint = entry.failed ? '校验失败' : dims ? dims+' · '+entry.ms+' ms' : '未测出尺寸 · 点击重试';
                row(entry.name, hint, () => select([entry]), entry.failed);
            }
        }
        const index = [...list.children].indexOf(document.activeElement);
        const focused = list.children[index]?.firstChild.textContent;
        list.replaceChildren(...rows);
        if (focused) rows.find(r => r.firstChild.textContent === focused)?.focus({preventScroll:true});
        const probing = completed.size < sources.length;
        let message = probing ? '已检测 '+completed.size+' / '+sources.length+' 个片源…' :
            rows.length ? '选择后先试播，验证通过后从当前进度继续' : '没有找到同片同集的可用线路';
        if (!probing && !groups.length && view === 'quality' && entries.some(e=>!e.failed)) {
            message = '其他线路未测出分辨率，可在“按片源”中重试';
        }
        state.textContent = warning || message;
    }

    async function select(options, target) {
        if (checking || stale()) return;
        checking = true;
        for (const button of list.children) button.disabled = true;
        const verified = await SourceQuality.verify(options, target, signal, async (entry, level) => {
            state.textContent = '正在试播 '+entry.name+'，校验画面与时长…';
            const actual = await probeDecodedResolution(entry.url, 9000, signal, {
                directOnly:true, verify:true, sample:true, target:level, startPosition:resumePosition(art?.video?.currentTime),
                crossOrigin:!usesNativeVideo(entry.url),
                loader:adFilteringEnabled ? CustomHlsJsLoader : undefined
            });
            if (actual.playing && actual.decoded &&
                SourceQuality.compatibleDuration(art?.video?.duration,actual.duration,resumePosition(art?.video?.currentTime))) {
                return actual;
            }
        });
        if (stale()) return;
        if (!verified) {
            checking = false;
            warning = '线路不可播、尺寸或时长不符，已保留原片。可换一档或重新检测';
            render();
            return;
        }
        switchToSource(film,verified.entry,resumePosition(art?.video?.currentTime),target);
    }

    changeView(view);
    byId(view === 'quality' ? 'byQuality' : 'bySource').focus();
    // 一站可能返回多条线路。全部探测共享并发上限，首条就绪即可选择。
    const pending = new Set(results.keys());
    const queue = sources.filter(key => !completed.has(key)).map(key => async () => {
        let lines;
        try { lines = await SourceQuality.discover(key, film, signal); } catch {}
        if (stale()) return;
        const fresh = (lines || []).filter(line => !pending.has(line.url || line.key));
        if (!fresh.length) {
            completed.add(key);
            render();
            return;
        }
        let remaining = fresh.length;
        const tasks = fresh.map(line => {
            const id = line.url || line.key;
            pending.add(id);
            return async () => {
                try {
                    const entry = await SourceQuality.measure(line, signal);
                    if (!stale()) results.set(id, entry);
                } catch {}
                if (stale()) return;
                if (--remaining === 0) completed.add(key);
                render();
            };
        });
        // 先测各站的首选线路，其余线路加入同一个队列。
        queue.push(...tasks.slice(1));
        await tasks[0]();
    });
    await Library.pool(queue, 4, run => run(), signal);
}
