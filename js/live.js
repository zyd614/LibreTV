// 直播直接连接频道，不经过点播代理或其长时间缓存。
(() => {
    const byId = id => document.getElementById(id);
    const dialog = byId('liveDialog');
    const video = byId('liveVideo');
    const list = byId('liveList');
    const groups = byId('liveGroups');
    const search = byId('liveSearch');
    // 官方频道编号来自央视频电视直播页。直连地址只使用已在浏览器播放的 HTTPS 流。
    const satelliteChannels = [
        { name: '湖南卫视', pid: '600002475' },
        { name: '浙江卫视', pid: '600002520', url: 'https://ali-m-l.cztv.com/channels/lantian/channel001/1080p.m3u8' },
        { name: '江苏卫视', pid: '600002521' },
        { name: '东方卫视', pid: '600002483', url: 'https://bp-resource-dfl.bestv.cn/148/3/video.m3u8' },
        { name: '北京卫视', pid: '600002309' },
        { name: '广东卫视', pid: '600002485' },
        { name: '深圳卫视', pid: '600002481' },
        { name: '山东卫视', pid: '600002513' },
        { name: '安徽卫视', pid: '600002532', url: 'https://restream.pdtvhd.com/memfs/c1cd2ed0-3b2b-4c25-af98-a7fb0b1eb130.m3u8' },
        { name: '河北卫视', pid: '600002493', url: 'https://event.pull.hebtv.com/jishi/weishi_tingyun.m3u8' },
        { name: '黑龙江卫视', pid: '600002498', url: 'https://idclive.hljtv.com:4430/live/hljws_own.m3u8' },
        { name: '辽宁卫视', pid: '600002505' },
        { name: '天津卫视', pid: '600152137' },
        { name: '河南卫视', pid: '600002525' },
        { name: '湖北卫视', pid: '600002508' },
        { name: '江西卫视', pid: '600002503' },
        { name: '福建东南卫视', pid: '600002484' },
        { name: '四川卫视', pid: '600002516' },
        { name: '重庆卫视', pid: '600002531' },
        { name: '广西卫视', pid: '600002509' },
        { name: '海南卫视', pid: '600002506' },
        { name: '贵州卫视', pid: '600002490' },
        { name: '云南卫视', pid: '600190402' },
        { name: '新疆卫视', pid: '600152138' },
        { name: '内蒙古卫视', url: 'https://play1-qk.nmtv.cn/live/1769652018126032.m3u8' },
        { name: '延边卫视', url: 'https://srs.iyb983.cn/video/CYS/index.m3u8' }
    ].map(({ name, pid, url }) => ({
        name, group: '卫视', url,
        page: pid ? 'https://www.yangshipin.cn/tv/home?pid=' + pid : null
    }));

    const channels = [
        { name: 'CCTV-4 中文国际（欧洲）', group: '央视', url: 'https://r.eu.cdn-redge.media/livehls/oeu/mt/live/cctv_4/live.livx/playlist.m3u8' },
        { name: 'Love Nature 自然纪实', group: '纪录', uhd: true, url: 'https://pb-ehs1glsha1juy.akamaized.net/Love_Nature_4K.m3u8' },
        { name: 'Bloomberg TV+ 财经', group: '新闻', uhd: true, url: 'https://d8975dc3.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/U2Ftc3VuZy1nYl9CbG9vbWJlcmdUVlBsdXNfSExT/playlist.m3u8' },
        ...satelliteChannels.filter(channel => channel.url),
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

    // 站内直播优先，同一卫视有央视频入口时保留为播放失败的备用入口。
    channels.push(...satelliteChannels.filter(channel => !channel.url));

    // 无稳定公开 HLS 的央视频道使用央视网直播页。
    const cctv = ['综合', '财经', '综艺', '中文国际', '体育', '电影', '国防军事', '电视剧',
        '纪录', '科教', '戏曲', '社会与法', '新闻', '少儿', '音乐', '奥林匹克', '农业农村'];
    cctv.forEach((title, i) => {
        const number = i + 1;
        const path = ({ 9: 'jilu', 14: 'child' })[number] || number;
        channels.push({ group: '央视', name: 'CCTV-' + number + ' ' + title, page: 'https://tv.cctv.com/live/cctv' + path + '/' });
        if (number === 5) channels.push({ group: '央视', name: 'CCTV-5+ 体育赛事', page: 'https://tv.cctv.com/live/cctv5plus/' });
    });

    const liveLinks = ['#live', '#live-satellite'];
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

    function notice(text, retry = false, channel = null) {
        const backup = byId('liveBackup');
        backup.hidden = !channel?.page;
        if (channel?.page) {
            backup.href = channel.page;
            backup.textContent = channel.group === '卫视' ? '去央视频观看 ↗' : '去央视网观看 ↗';
        } else backup.removeAttribute('href');
        byId('liveNotice').hidden = !text;
        byId('liveMessage').textContent = text;
        byId('liveRetry').hidden = !retry;
    }

    async function play(channel) {
        stop();
        const id = generation;
        selected = channel;
        byId('liveName').textContent = channel.name;
        for (const row of list.children) {
            row.setAttribute('aria-current', String(row.dataset.name === channel.name));
        }
        if (!channel.url) {
            notice('此频道在官方直播页播放', false, channel);
            return;
        }
        notice('正在连接直播…', false, channel);
        const fail = () => {
            if (id !== generation) return;
            stop();
            notice('频道暂时无法播放，可能受网络、地区或设备编码限制。请重试或切换频道。', true, channel);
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
        const keyword = search.value.trim().toLowerCase();
        const visible = activeGroup === '卫视' ? satelliteChannels : channels;
        visible.forEach(channel => {
            if (activeGroup !== '全部' && activeGroup !== channel.group && !(activeGroup === '4K' && channel.uhd)) return;
            if (!channel.name.toLowerCase().includes(keyword)) return;
            const external = !channel.url;
            const row = document.createElement(external ? 'a' : 'button');
            row.dataset.name = channel.name;
            row.setAttribute('aria-current', String(selected === channel));
            if (external) {
                row.href = channel.page;
                row.target = '_blank';
                row.rel = 'noopener noreferrer';
            }
            row.onclick = () => play(channel);
            const number = document.createElement('span');
            number.className = 'number';
            number.textContent = String(list.childElementCount + 1).padStart(2, '0');
            const badge = document.createElement('small');
            if (external) badge.textContent = channel.group === '卫视' ? '央视频 ↗' : '央视网 ↗';
            else if (channel.uhd) badge.textContent = '4K';
            else badge.textContent = channel.group === '卫视' ? '站内播放' : channel.group;
            if (channel.uhd) badge.className = 'uhd';
            row.append(number, channel.name, badge);
            list.append(row);
        });
        byId('liveCount').textContent = list.childElementCount + ' 个频道';
        byId('liveEmpty').hidden = list.childElementCount !== 0;
        list.scrollTop = 0;
    }

    search.oninput = render;
    for (const group of ['全部', '央视', '卫视', '地方', '新闻', '纪录', '4K']) {
        const btn = document.createElement('button');
        btn.textContent = group;
        btn.onclick = () => {
            activeGroup = group;
            search.value = '';
            render();
        };
        groups.append(btn);
    }

    function open(satellite = false) {
        try { window.ensurePasswordProtection(); } catch { return; }
        search.value = '';
        activeGroup = satellite ? '卫视' : '全部';
        render();
        if (!dialog.open) dialog.showModal();
        const first = satellite ? satelliteChannels.find(channel => channel.url) : channels[0];
        const resume = selected?.url && (!satellite || selected.group === '卫视');
        play(resume ? selected : first);
    }

    byId('openLive').onclick = () => open();
    byId('closeLive').onclick = () => dialog.close();
    byId('liveRetry').onclick = () => play(selected);
    byId('liveBackup').onclick = () => {
        stop();
        notice('此频道在官方直播页播放', Boolean(selected?.url), selected);
    };
    dialog.addEventListener('close', stop);
    window.addEventListener('pagehide', () => { if (dialog.open) { stop(); dialog.close(); } });
    function openFromLink() {
        if (!liveLinks.includes(location.hash)) return;
        if (localStorage.getItem('hasSeenDisclaimer') && window.isPasswordVerified()) {
            open(location.hash === '#live-satellite');
        }
    }
    window.addEventListener('hashchange', openFromLink);
    document.addEventListener('DOMContentLoaded', openFromLink);
    document.addEventListener('passwordVerified', openFromLink);
    byId('acceptDisclaimerBtn').addEventListener('click', () => setTimeout(openFromLink, 0));
    dialog.addEventListener('close', () => {
        if (liveLinks.includes(location.hash)) history.replaceState(history.state, '', location.pathname + location.search);
    });
})();
