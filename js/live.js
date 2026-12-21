// 直播直接连接频道，不经过点播代理或其长时间缓存。
(() => {
    const byId = id => document.getElementById(id);
    const dialog = byId('liveDialog');
    const video = byId('liveVideo');
    const list = byId('liveList');
    const groups = byId('liveGroups');
    const search = byId('liveSearch');
    const directOnly = byId('liveDirectOnly');
    directOnly.checked = true;
    try { directOnly.checked = localStorage.getItem('liveDirectOnly') !== 'false'; } catch {}

    // 官方频道编号来自央视频电视直播页。直连地址只使用已在浏览器播放的 HTTPS 流。
    const satelliteChannels = [
        { name: '湖南卫视', pid: '600002475' },
        { name: '浙江卫视', pid: '600002520', url: 'https://ali-m-l.cztv.com/channels/lantian/channel001/1080p.m3u8' },
        { name: '江苏卫视', pid: '600002521' },
        { name: '东方卫视', pid: '600002483', url: 'https://bp-resource-dfl.bestv.cn/148/3/video.m3u8' },
        { name: '北京卫视', pid: '600002309' },
        { name: '广东卫视', pid: '600002485', url: 'https://h5cdn3.kylintv.tv/live/gdtvhd_iphone.m3u8' },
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
        { name: '贵州卫视', pid: '600002490', uhd: true, url: 'https://gc6b9g2jvpee.gzstv.com/live/20261203zbtest_4K.m3u8' },
        { name: '云南卫视', pid: '600190402' },
        { name: '新疆卫视', pid: '600152138' },
        { name: '内蒙古卫视', url: 'https://play1-qk.nmtv.cn/live/1769652018126032.m3u8' },
        { name: '人间卫视', url: 'https://5ddce30eb4b55.streamlock.net/bltvhd/bltv1/playlist.m3u8' },
        { name: '延边卫视', url: 'https://srs.iyb983.cn/video/CYS/index.m3u8' }
    ].map(({ pid, ...channel }) => ({
        ...channel, group: '卫视',
        page: pid ? 'https://www.yangshipin.cn/tv/home?pid=' + pid : null
    }));

    // 公开频道目录 https://iptv-org.github.io/iptv/ ，保留来源标注和实测 4K 档。
    const internationalChannels = [
        { name: 'BBC Earth 自然', group: '纪录', url: 'https://amg00793-amg00793c6-vizio-us-2670.playouts.now.amagi.tv/playlist/amg00793-bbcstudios-bbcearthaall-vizious/playlist.m3u8' },
        { name: 'Clarity 4K 自然', group: '纪录', uhd: true, url: 'https://pb-qyrvophnifz47.akamaized.net/Clarity_4K.m3u8' },
        { name: 'FIFA+ 足球', group: '体育', url: 'https://95cedebd.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/Vml6aW9fRklGQVBsdXNFbmdsaXNoX0hMUw/playlist.m3u8' },
        { name: 'F1 Channel 赛车', group: '体育', url: 'https://amg12058-c15studio-amg12058c1-lg-us-5787.playouts.now.amagi.tv/playlist.m3u8' },
        { name: 'Tennis Channel 网球', group: '体育', url: 'https://cdn-ue1-prod.tsv2.amagi.tv/linear/amg01444-tennischannelth-tennischannelnl-samsungnl/playlist.m3u8' },
        { name: 'FUEL TV 极限运动', group: '体育', url: 'https://amg01074-fueltv-fueltvemeaen-rakuten-b6j62.amagi.tv/hls/amagi_hls_data_rakutenAA-fueltvemeaen/CDN/master.m3u8' },
        { name: 'Reuters TV 路透社', group: '新闻', url: 'https://amg00453-reuters-amg00453c1-rakuten-uk-2110.playouts.now.amagi.tv/playlist/amg00453-reuters-reuters-rakutenuk/playlist.m3u8' },
        { name: 'CNA 亚洲新闻台', group: '新闻', url: 'https://d2e1asnsl7br7b.cloudfront.net/7782e205e72f43aeb4a48ec97f66ebbe/index.m3u8' },
        { name: 'Euronews 欧洲新闻（波兰语）', group: '新闻', url: 'https://cdn-euronews.akamaized.net/live/eds/euronews-pl/26382/index.m3u8' },
        { name: 'NHK World Premium 日本', group: '综合', url: 'https://media-tyo.hls.nhkworld.jp/hls/wp/live/master.m3u8' },
        { name: 'Arirang UN 韩国', group: '综合', url: 'https://amdlive-ch02-ctnd-com.akamaized.net/arirang_2ch/smil:arirang_2ch.smil/playlist.m3u8' },
        { name: 'Sen 太空直播', group: '纪录', url: 'https://linear-1224.frequency.stream/dist/lg-uk/1224/hls/master/playlist.m3u8' },
        { name: 'Popular Science 大众科学', group: '纪录', url: 'https://amg13231-actve-amg13231c5-vizio-us-6143.playouts.now.amagi.tv/playlist.m3u8' },
        { name: 'Curiosity NOW 探索', group: '纪录', url: 'https://eafbca58.wurl.com/master/319dc4325e352117ff2ba16d22f2fb8968990c39/U2VsZWN0VFZfQ3VyaW9zaXR5Tk9XVVNfSExT/playlist.m3u8' },
        { name: 'MagellanTV 纪实', group: '纪录', url: 'https://amg00376-magellan-amg00376c5-samsung-au-1708.playouts.now.amagi.tv/playlist/amg00376-magellantv-magellantvnowww-samsungau/playlist.m3u8' },
        { name: 'Documentary+ 纪录片', group: '纪录', url: 'https://ef79b15c8c7c46c7a9de9d33001dbd07.mediatailor.us-west-2.amazonaws.com/v1/master/ba62fe743df0fe93366eba3a257d792884136c7f/LINEAR-859-DOCUMENTARYPLUS-DOCUMENTARYPLUS/mt/documentaryplus/859/hls/master/playlist.m3u8' },
        { name: 'ARTFLIX 经典电影', group: '电影', url: 'https://amogonetworx-artflix-1-nl.samsung.wurl.tv/playlist.m3u8' },
        { name: 'Cinevault 80 年代', group: '电影', url: 'https://gsn-cinevault-80s-2-us.roku.wurl.tv/playlist.m3u8' },
        { name: 'MovieSphere 电影', group: '电影', url: 'https://amg00353-lionsgatestudio-moviesphere-xumo-zh5u0.amagi.tv/playlist.m3u8' },
        { name: 'MovieSphere 英国', group: '电影', url: 'https://moviesphereuk-samsunguk.amagi.tv/playlist.m3u8' },
        { name: 'Vevo Pop 流行', group: '音乐', url: 'https://amg00056-amg00056c9-rakuten-fr-3243.playouts.now.amagi.tv/playlist/amg00056-vevotvfast-vevopopfr-rakutenfr/playlist.m3u8' },
        { name: 'KpopTV 韩国流行', group: '音乐', url: 'https://live.kpoptv.top/cdn/index.m3u8' },
        { name: 'NOW Rock 摇滚', group: '音乐', url: 'https://lightning-now90s-samsungnz.amagi.tv/playlist.m3u8' },
        { name: 'Qwest TV 爵士', group: '音乐', url: 'https://samsungau-qwestjazz-samsungtv-zw2jc.amagi.tv/playlist/samsungau-qwestjazz-samsungtv/playlist.m3u8' },
        { name: 'Deluxe Music 音乐', group: '音乐', url: 'https://sdn-global-live-streaming-packager-cache.3qsdn.com/13456/13456_264_live.m3u8' },
        { name: 'Vevo Latino 拉丁', group: '音乐', url: 'https://amg00056-amg00056c13-rakuten-es-3246.playouts.now.amagi.tv/playlist.m3u8' },
        { name: 'DanceTV Deep House', group: '音乐', url: 'https://m1b2.worldcast.tv/dancetelevisiontwo/dancetelevisiontwo.m3u8' }
    ].map(channel => ({ ...channel, international: true }));

    const channels = [
        { name: 'CCTV-4 中文国际（欧洲）', group: '央视', url: 'https://r.eu.cdn-redge.media/livehls/oeu/mt/live/cctv_4/live.livx/playlist.m3u8' },
        { name: 'Love Nature 自然纪实', international: true, group: '纪录', uhd: true, url: 'https://pb-ehs1glsha1juy.akamaized.net/Love_Nature_4K.m3u8' },
        { name: 'Bloomberg TV+ 财经', international: true, group: '新闻', uhd: true, url: 'https://d8975dc3.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/U2Ftc3VuZy1nYl9CbG9vbWJlcmdUVlBsdXNfSExT/playlist.m3u8' },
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
        { name: 'CCTV+ 现场二路', group: '央视', url: 'https://cd-live-stream.news.cctvplus.com/live/smil:CHANNEL2.smil/playlist.m3u8' },
        { name: 'TVB 无线新闻', group: '新闻', url: 'https://h5cdn3.kylintv.tv/live/tvbnews_iphone.m3u8' },
        { name: 'China Travel 中国旅行', group: '纪录', url: 'https://fastlive.cctvplus.com/out/v1/ca6f9297b7314a63959435028af287fc/index.m3u8' },
        { name: '金砖电视台中文频道', international: true, group: '新闻', url: 'https://chibrics.mediacdn.ru/cdn/brics/chinese/playlist.m3u8' },
        { name: 'CGTN 英语', group: '新闻', url: 'https://amg00405-rakutentv-cgtn-rakuten-i9tar.amagi.tv/master.m3u8' },
        { name: 'NatureTime 自然频道', international: true, group: '纪录', url: 'https://amg00090-blueantllc-lovenature-au-samsungau-wggcn.amagi.tv/playlist/amg00090-blueantllc-lovenature-au-samsungau/playlist.m3u8' },
        { name: 'CGTN 纪录', group: '纪录', url: 'https://amg00405-rakutentv-cgtndocumentary-rakuten-0ql8j.amagi.tv/master.m3u8' },
        { name: 'WildEarth 野生动物', international: true, group: '纪录', url: 'https://dqga3jatxofgx.cloudfront.net/WildEarth.m3u8' },
        { name: 'CNA Originals 纪实', international: true, group: '纪录', url: 'https://amg01082-cna-amg01082c1-rlaxx-us-11304.playouts.now.amagi.tv/playlist.m3u8' },
        { name: 'DW 英语', international: true, group: '新闻', url: 'https://dwamdstream103.akamaized.net/hls/live/2015526/dwstream103/index.m3u8' },
        { name: '半岛电视台英语', international: true, group: '新闻', url: 'https://live-hls-apps-aje-fa.getaj.net/AJE/index.m3u8' },
        { name: 'ABC News Live', international: true, group: '新闻', url: 'https://abcnews-livestreams.akamaized.net/out/v1/42a9b78d0a1f4b6599bbdfb1ae512bc4/abcn-live-01-cmaf-manifest/abcn-live-01-index.m3u8' }
    ];

    // 站内直播优先，同一卫视有央视频入口时保留为播放失败的备用入口。
    channels.push(...internationalChannels, ...satelliteChannels.filter(channel => !channel.url));

    // 无稳定公开 HLS 的央视频道使用央视网直播页。
    const cctv = ['综合', '财经', '综艺', '中文国际', '体育', '电影', '国防军事', '电视剧',
        '纪录', '科教', '戏曲', '社会与法', '新闻', '少儿', '音乐', '奥林匹克', '农业农村'];
    cctv.forEach((title, i) => {
        const number = i + 1;
        const path = ({ 9: 'jilu', 14: 'child' })[number] || number;
        channels.push({ group: '央视', name: 'CCTV-' + number + ' ' + title, page: 'https://tv.cctv.com/live/cctv' + path + '/' });
        if (number === 5) channels.push({ group: '央视', name: 'CCTV-5+ 体育赛事', page: 'https://tv.cctv.com/live/cctv5plus/' });
    });

    const liveLinks = new Map([
        ['#live', '全部'], ['#live-satellite', '卫视'], ['#live-world', '海外'], ['#live-4k', '4K']
    ]);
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

    function matchesGroup(channel) {
        if (activeGroup === '全部') return true;
        if (activeGroup === '4K') return channel.uhd;
        if (activeGroup === '海外') return channel.international;
        return channel.group === activeGroup;
    }

    function render() {
        for (const button of groups.children) {
            button.setAttribute('aria-pressed', String(button.textContent === activeGroup));
        }
        list.replaceChildren();
        const keyword = search.value.trim().toLowerCase();
        const visible = activeGroup === '卫视' ? satelliteChannels : channels;
        let hiddenLinks = 0;
        visible.forEach(channel => {
            if (!matchesGroup(channel)) return;
            if (!channel.name.toLowerCase().includes(keyword)) return;
            const external = !channel.url;
            if (external && directOnly.checked) {
                hiddenLinks++;
                return;
            }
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
        const empty = byId('liveEmpty');
        empty.hidden = list.childElementCount !== 0;
        empty.textContent = hiddenLinks ? '仅有官网入口，取消勾选“仅站内”即可查看。' : '当前分类没有匹配的频道';
        list.scrollTop = 0;
    }

    search.oninput = render;
    directOnly.onchange = () => {
        try { localStorage.setItem('liveDirectOnly', String(directOnly.checked)); } catch {}
        render();
    };
    for (const group of ['全部', '央视', '卫视', '地方', '海外', '4K', '新闻', '纪录', '体育', '电影', '音乐', '综合']) {
        const btn = document.createElement('button');
        btn.textContent = group;
        btn.onclick = () => {
            activeGroup = group;
            search.value = '';
            render();
        };
        groups.append(btn);
    }

    function open(group = '全部') {
        try { window.ensurePasswordProtection(); } catch { return; }
        search.value = '';
        activeGroup = group;
        render();
        if (!dialog.open) dialog.showModal();
        const first = channels.find(channel => channel.url && matchesGroup(channel));
        const resume = selected?.url && matchesGroup(selected);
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
        if (!liveLinks.has(location.hash)) return;
        if (localStorage.getItem('hasSeenDisclaimer') && window.isPasswordVerified()) {
            open(liveLinks.get(location.hash));
        }
    }
    window.addEventListener('hashchange', openFromLink);
    document.addEventListener('DOMContentLoaded', openFromLink);
    document.addEventListener('passwordVerified', openFromLink);
    byId('acceptDisclaimerBtn').addEventListener('click', () => setTimeout(openFromLink, 0));
    dialog.addEventListener('close', () => {
        if (liveLinks.has(location.hash)) history.replaceState(history.state, '', location.pathname + location.search);
    });
})();
