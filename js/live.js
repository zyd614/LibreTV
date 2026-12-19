// 直播直接连接频道，不经过点播代理或其长时间缓存。
(() => {
    const byId = id => document.getElementById(id);
    const dialog = byId('liveDialog');
    const video = byId('liveVideo');
    const list = byId('liveList');
    const groups = byId('liveGroups');
    const channels = [
        { name: 'CCTV-4 中文国际（欧洲）', group: '央视', url: 'https://r.eu.cdn-redge.media/livehls/oeu/mt/live/cctv_4/live.livx/playlist.m3u8' },
        { name: 'Love Nature 自然纪实', group: '纪录', uhd: true, url: 'https://pb-ehs1glsha1juy.akamaized.net/Love_Nature_4K.m3u8' },
        { name: 'Bloomberg TV+ 财经', group: '新闻', uhd: true, url: 'https://d8975dc3.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/U2Ftc3VuZy1nYl9CbG9vbWJlcmdUVlBsdXNfSExT/playlist.m3u8' },
        { name: '安徽卫视', group: '地方', url: 'https://restream.pdtvhd.com/memfs/c1cd2ed0-3b2b-4c25-af98-a7fb0b1eb130.m3u8' },
        { name: '河北卫视', group: '地方', url: 'https://restream.pdtvhd.com/memfs/1db8c005-9365-4b32-94a4-3736987b5646.m3u8' },
        { name: '浙江国际', group: '地方', url: 'https://ali-m-l.cztv.com/channels/lantian/channel10/1080p.m3u8' },
        { name: '吉林生活', group: '地方', url: 'https://lsfb.avap.jilintv.cn/zqvk7vpj/channel/0a76740c72b74fabae611845aa21e06a/index.m3u8' },
        { name: '湖南经视', group: '地方', url: 'https://p8.vzan.com/slowlive/415983998730568937/live.m3u8' },
        { name: '吉林都市', group: '地方', url: 'https://lsfb.avap.jilintv.cn/zqvk7vpj/channel/7e8474e6daea44ccaa5aa2300191439e/index.m3u8' },
        { name: '吉林影视', group: '地方', url: 'https://lsfb.avap.jilintv.cn/zqvk7vpj/channel/906341e6f19b4c4bacdc89941eb85d12/index.m3u8' },
        { name: '哈尔滨影视', group: '地方', url: 'https://stream.hrbtv.net/yspd/playlist.m3u8' },
        { name: '延边汉语综合', group: '地方', url: 'https://srs.iybtv.cn/video/YBTV11/index.m3u8' },
        { name: '兰州新闻综合', group: '地方', url: 'https://liveplus.lzr.com.cn/xwzh/HD/live.m3u8' },
        { name: '兰州文旅', group: '地方', url: 'https://liveplus.lzr.com.cn/wlpd/HD/live.m3u8' },
        { name: 'CCTV+ 现场', group: '央视', url: 'https://cd-live-stream.news.cctvplus.com/live/smil:CHANNEL1.smil/playlist.m3u8' },
        { name: '金砖电视台中文频道', group: '新闻', url: 'https://chibrics.mediacdn.ru/cdn/brics/chinese/playlist.m3u8' },
        { name: 'CGTN 英语', group: '新闻', url: 'https://amg00405-rakutentv-cgtn-rakuten-i9tar.amagi.tv/master.m3u8' },
        { name: 'NatureTime 自然频道', group: '纪录', url: 'https://amg00090-blueantllc-lovenature-au-samsungau-wggcn.amagi.tv/playlist/amg00090-blueantllc-lovenature-au-samsungau/playlist.m3u8' },
        { name: 'CGTN 纪录', group: '纪录', url: 'https://amg00405-rakutentv-cgtndocumentary-rakuten-0ql8j.amagi.tv/master.m3u8' },
        { name: 'WildEarth 野生动物', group: '纪录', url: 'https://dqga3jatxofgx.cloudfront.net/WildEarth.m3u8' },
        { name: 'CNA Originals 纪实', group: '纪录', url: 'https://amg01082-cna-amg01082c1-rlaxx-us-11304.playouts.now.amagi.tv/playlist.m3u8' },
        { name: 'DW 英语', group: '新闻', url: 'https://dwamdstream103.akamaized.net/hls/live/2015526/dwstream103/index.m3u8' },
        { name: '半岛电视台英语', group: '新闻', url: 'https://live-hls-apps-aje-fa.getaj.net/AJE/index.m3u8' },
        { name: 'ABC News Live', group: '新闻', url: 'https://abcnews-livestreams.akamaized.net/out/v1/42a9b78d0a1f4b6599bbdfb1ae512bc4/abcn-live-01-cmaf-manifest/abcn-live-01-index.m3u8' }
    ];

    // 无稳定公开 HLS 的央视频道使用央视网直播页。
    const cctv = ['综合', '财经', '综艺', '中文国际', '体育', '电影', '国防军事', '电视剧',
        '纪录', '科教', '戏曲', '社会与法', '新闻', '少儿', '音乐', '奥林匹克', '农业农村'];
    cctv.forEach((title, i) => {
        const number = i + 1;
        const path = ({ 9: 'jilu', 14: 'child' })[number] || number;
        channels.push({ group: '央视', name: 'CCTV-' + number + ' ' + title, page: 'https://tv.cctv.com/live/cctv' + path + '/' });
        if (number === 5) channels.push({ group: '央视', name: 'CCTV-5+ 体育赛事', page: 'https://tv.cctv.com/live/cctv5plus/' });
    });

    let selected;
    let activeGroup = '全部';
    let instance;
    let disposeQuality;
    let timeout;
    let generation = 0;
    let loadingHls;

    function loadHls() {
        if (window.Hls) return Promise.resolve(window.Hls);
        if (!loadingHls) {
            loadingHls = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = 'libs/hls.min.js?v=1.7.5';
                script.onload = () => resolve(window.Hls);
                script.onerror = () => {
                    loadingHls = null;
                    script.remove();
                    reject(new Error('播放器加载失败'));
                };
                document.head.appendChild(script);
            });
        }
        return loadingHls;
    }

    function stop() {
        generation++;
        clearTimeout(timeout);
        disposeQuality?.();
        disposeQuality = null;
        instance?.destroy();
        instance = null;
        video.onplaying = video.onerror = null;
        video.pause();
        video.removeAttribute('src');
        video.load();
    }

    function notice(text, retry = false) {
        byId('liveNotice').hidden = !text;
        byId('liveMessage').textContent = text;
        byId('liveRetry').hidden = !retry;
    }

    async function play(channel) {
        stop();
        const id = generation;
        selected = channel;
        byId('liveName').textContent = channel.name;
        notice('正在连接直播…');
        for (const row of list.children) {
            row.setAttribute('aria-current', String(row.dataset.name === channel.name));
        }
        const fail = () => {
            if (id !== generation) return;
            stop();
            notice('频道暂时无法播放，可能受网络、地区或设备编码限制。请重试或切换频道。', true);
        };
        timeout = setTimeout(fail, 22000);
        video.onplaying = () => {
            clearTimeout(timeout);
            notice('');
        };
        video.onerror = fail;
        const start = () => {
            if (id !== generation) return;
            video.play().catch(error => {
                if (id !== generation) return;
                if (error.name === 'NotAllowedError') {
                    clearTimeout(timeout);
                    notice('');
                } else if (error.name !== 'AbortError') fail();
            });
        };
        try {
            const Hls = await loadHls();
            if (id !== generation) return;
            if (Hls?.isSupported()) {
                const hls = new Hls({ backBufferLength: 15, maxBufferLength: 15, capLevelToPlayerSize: false });
                instance = hls;
                disposeQuality = bindVideoQuality(video, hls, 'live', 'liveQualityHeight');
                hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) fail(); });
                hls.on(Hls.Events.MANIFEST_PARSED, start);
                hls.loadSource(channel.url);
                hls.attachMedia(video);
            } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
                disposeQuality = bindVideoQuality(video, null, 'live', 'liveQualityHeight');
                video.src = channel.url;
                start();
            } else fail();
        } catch { fail(); }
    }

    function render() {
        for (const button of groups.children) {
            button.setAttribute('aria-pressed', String(button.textContent === activeGroup));
        }
        list.replaceChildren();
        channels.forEach((channel, i) => {
            if (activeGroup !== '全部' && activeGroup !== channel.group && !(activeGroup === '4K' && channel.uhd)) return;
            const row = document.createElement(channel.page ? 'a' : 'button');
            row.dataset.name = channel.name;
            row.setAttribute('aria-current', String(selected === channel));
            if (channel.page) {
                row.href = channel.page;
                row.target = '_blank';
                row.rel = 'noopener noreferrer';
                row.onclick = () => video.pause();
            } else row.onclick = () => play(channel);
            const number = document.createElement('span');
            number.className = 'number';
            number.textContent = String(i + 1).padStart(2, '0');
            const badge = document.createElement('small');
            badge.textContent = channel.page ? '官网 ↗' : channel.uhd ? '4K' : channel.group;
            if (channel.uhd) badge.className = 'uhd';
            row.append(number, channel.name, badge);
            list.append(row);
        });
        list.scrollTop = 0;
    }

    for (const group of ['全部', '4K', '央视', '地方', '新闻', '纪录']) {
        const btn = document.createElement('button');
        btn.textContent = group;
        btn.onclick = () => { activeGroup = group; render(); };
        groups.append(btn);
    }

    function open() {
        if (dialog.open) return;
        try { window.ensurePasswordProtection(); } catch { return; }
        render();
        dialog.showModal();
        play(selected || channels[0]);
    }

    byId('openLive').onclick = open;
    byId('closeLive').onclick = () => dialog.close();
    byId('liveRetry').onclick = () => play(selected);
    dialog.addEventListener('close', stop);
    window.addEventListener('pagehide', () => { if (dialog.open) { stop(); dialog.close(); } });
    function openFromLink() {
        if (location.hash === '#live' && localStorage.getItem('hasSeenDisclaimer') && window.isPasswordVerified()) open();
    }
    window.addEventListener('hashchange', openFromLink);
    document.addEventListener('DOMContentLoaded', openFromLink);
    document.addEventListener('passwordVerified', openFromLink);
    byId('acceptDisclaimerBtn').addEventListener('click', () => setTimeout(openFromLink, 0));
    dialog.addEventListener('close', () => {
        if (location.hash === '#live') history.replaceState(history.state, '', location.pathname + location.search);
    });
})();
