// 直播直接连接频道，不经过点播代理或其长时间缓存。
(() => {
    // 官方频道编号来自央视频电视直播页。直连地址只使用已在浏览器播放的 HTTPS 流。
    const satelliteChannels = [
        { name: '湖南卫视', pid: '600002475' },
        { name: '浙江卫视', pid: '600002520', url: 'https://ali-xwl.cztv.com/live/channel011080Plxw.m3u8', segmentClock: true, cztvGuide:true },
        { name: '江苏卫视', pid: '600002521' },
        { name: '东方卫视', pid: '600002483', url: 'https://bp-resource-dfl.bestv.cn/148/3/video.m3u8' },
        { name: '北京卫视', pid: '600002309' },
        { name: '广东卫视', pid: '600002485', url: 'https://h5cdn3.kylintv.tv/live/gdtvhd_iphone.m3u8' },
        { name: '深圳卫视', guideId:589965, pid: '600002481', uhd: true, url: 'https://livepull-tcyzb.sztv.com.cn/4KBack.m3u8' },
        { name: '山东卫视', pid: '600002513' },
        { name: '安徽卫视', pid: '600002532' },
        // live101 在多个时段仅有宣传画面。主线路使用有河北卫视台标的正播流。
        { name: '河北卫视', pid: '600002493', url:'https://event.pull.hebtv.com/jishi/weishi_tingyun.m3u8',
            favoriteId:'https://event.pull.hebtv.com/jishi/weishi_tingyun.m3u8',
            fallback:'https://restream.pdtvhd.com/memfs/1db8c005-9365-4b32-94a4-3736987b5646.m3u8' },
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
        { name: '甘肃卫视', url: 'https://live.gstv.com.cn/live/oxfhvoy.m3u8' },
        { name: '三沙卫视', url: 'https://livessws.hnntv.cn/live/ssws_260111hnntv.m3u8' },
        { name: '西藏卫视（藏语）', url: 'https://live.vtibet.cn/live/ZYWS20261016.stream.m3u8' },
        { name: '大湾区卫视', url: 'https://h5cul1yar48um3t.wcetv.com/hls/gdtv.m3u8' },
        { name: '人间卫视', url: 'https://5ddce30eb4b55.streamlock.net/bltvhd/bltv1/playlist.m3u8' },
        { name: '延边卫视', url: 'https://srs.iyb983.cn/video/CYS/index.m3u8' }
    ].map(({ pid, ...channel }) => ({
        ...channel, group: '卫视',
        page: pid ? 'https://www.yangshipin.cn/tv/home?pid=' + pid : null
    }));

    // 公开频道目录 https://iptv-org.github.io/iptv/ ，保留来源标注和实测 4K 档。
    const internationalChannels = [
        { name: '24 News 印度', group: '新闻', url: 'https://mumt07.tangotv.in/zHjX9OFlTWENTYFOURNEWS/index.m3u8' },
        { name: '24 News HD 巴基斯坦', group: '新闻', url: 'https://cdn4.mjunoon.tv:8087/streamtest/146M/chunks.m3u8' },
        { name: '360 新闻', group: '新闻', url: 'https://edge-tv-ll.facecast.io/evacoder_hls_hi/UBZfFgtKB1JwTwoDERNQVGGs/index.m3u8' },
        { name: 'AccuWeather 天气', group: '新闻', url: 'https://cdn-ue1-prod.tsv2.amagi.tv/linear/amg00684-accuweather-accuweather-plex/playlist.m3u8' },
        { name: 'Better Life 自然', group: '纪录', url: 'https://tgn.bozztv.com/betterlife/betternature/betternature/index.m3u8' },
        { name: 'TRT Haber 土耳其新闻', group: '新闻', url: 'https://tv-trthaber.medya.trt.com.tr/master.m3u8' },
        { name: 'teleSUR 英语', group: '新闻', url: 'https://mblenmain01.telesur.ultrabase.net/mblivev3/hd/playlist.m3u8' },
        { name: 'RTVE 24 Horas 西班牙新闻', group: '新闻', url: 'https://rtvelivestream.rtve.es/rtvesec/24h/24h_main_dvr.m3u8' },
        { name: 'RTVE 24 Horas 加泰罗尼亚', group: '新闻', url: 'https://rtvelivestream.rtve.es/rtvesec/cat/24h_cat_main_dvr.m3u8' },
        { name: 'Sky News 阿拉伯语', group: '新闻', url: 'https://stream.skynewsarabia.com/ott/ott.m3u8' },
        { name: 'Stingray Smooth Jazz 轻爵士', group: '音乐', url: 'https://lotus.stingray.com/manifest/ose-140ads-montreal/samsungtvplus/master.m3u8' },
        { name: 'Wild TV 户外', group: '纪录', url: 'https://dfhsahpa45kk2.cloudfront.net/scheduler/scheduleMaster/476.m3u8' },
        { name: 'China en Vivo 中国现场（西语）', group: '新闻', url: 'https://fastlive.cctvplus.com/out/v1/e5288609a5e946c2882c797ef969b826/index.m3u8' },
        { name: 'Close-Up China 中国特写', group: '纪录', url: 'https://fastlive.cctvplus.com/out/v1/8b4721e0e55f41c0b6dc1f62a79f4a2d/index.m3u8' },
        { name: 'Discovering China 探索中国', group: '纪录', url: 'https://fastlive.cctvplus.com/out/v1/8442c3bfd4c64a3984389328f6087879/index.m3u8' },
        { name: 'NatureTime 英国', group: '纪录', url: 'https://amg01515-amg01515c43-samsung-gb-9038.playouts.now.amagi.tv/playlist.m3u8' },
        { name: 'ANTENNA 华语电影', group: '电影', url: 'https://live.antenna-tv.com/kitay/index.m3u8' },
        { name: 'ANTENNA 韩国电影', group: '电影', url: 'https://live.antenna-tv.com/koreyskoe/index.m3u8' },
        { name: 'Real Music TV 音乐', group: '音乐', url: 'https://webtv.topwebhost.gr:3302/stream/play.m3u8' },
        { name: '半岛电视台现场', group: '新闻', url: 'https://live-hls-apps-ajm-fa.getaj.net/AJM/index.m3u8' },
        { name: 'BBC News 英国', group: '新闻', url: 'https://n-5-1.eu.cdn-redge.media/livehls/oeu/mt/live/bbc_news/live.livx/playlist.m3u8' },
        { name: 'Euronews 欧洲新闻（英语）', group: '新闻', url: 'https://dash4.antik.sk/live/test_euronews/playlist.m3u8' },
        { name: 'Euronews 欧洲新闻（意语）', group: '新闻', url: 'https://acb6ca89.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/UmxheHhUVi1ldV9FdXJvbmV3c0l0YWxpYW5vX0hMUw/playlist.m3u8' },
        { name: 'beIN SPORTS XTRA 西语', group: '体育', url: 'https://dc1644a9jazgj.cloudfront.net/beIN_Sports_Xtra_Espanol.m3u8' },
        { name: 'CBS Sports Golazo 足球', group: '体育', url: 'https://dai.google.com/linear/hls/event/7f3Wv6f7QEKfQna22jHqLQ/master.m3u8' },
        { name: 'FTF Sports 体育', group: '体育', url: 'https://1593604785.rsc.cdn77.org/FTF/FTF_SCTE.m3u8' },
        { name: 'More Than Sports 德国体育', group: '体育', url: 'https://mts1.iptv-playoutcenter.de/mts/mts-web/playlist.m3u8' },
        { name: 'Swerve Sports 搏击', group: '体育', url: 'https://a-cdn.klowdtv.com/live3/swervewomenssports_720p/playlist.m3u8' },
        { name: 'Euronews 欧洲新闻（法语）', group: '新闻', url: 'https://2f6c5bf4.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/UmxheHhUVi1ldV9FdXJvbmV3c0ZyYW5jYWlzX0hMUw/playlist.m3u8' },
        { name: 'Stingray Classica 古典音乐', group: '音乐', url: 'https://lotus.stingray.com/manifest/classica-cla008-montreal/samsungtvplus/master.m3u8' },
        { name: 'Stingray Naturescape 自然风光', group: '纪录', url: 'https://lotus.stingray.com/manifest/naturescape-a003-montreal/samsungtvplus/master.m3u8' },
        { name: 'PBS Kids 儿童', group: '综合', url: 'https://livestream.pbskids.org/out/v1/14507d931bbe48a69287e4850e53443c/est.m3u8' },
        { name: 'DW 阿拉伯语', group: '新闻', url: 'https://dwamdstream103.akamaized.net/hls/live/2015526/dwstream103/master.m3u8' },
        { name: 'FIFA+ 女足', group: '体育', url: 'https://cffda8ff.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/U2Ftc3VuZy1nYl9GSUZBUGx1c3dvbWVuX0hMUw/playlist.m3u8' },
        { name: 'FUEL TV 澳大利亚', group: '体育', url: 'https://amg01074-fueltv-fueltvau-samsungau-g09kq.amagi.tv/playlist/amg01074-fueltv-fueltvau-samsungau/playlist.m3u8' },
        { name: 'Cinevault 西部片', group: '电影', url: 'https://gsn-cinevault-westerns-2-us.roku.wurl.tv/playlist.m3u8' },
        { name: 'FailArmy 趣味短片', group: '综合', url: 'https://failarmy-international-au.samsung.wurl.tv/playlist.m3u8' },
        { name: 'WeatherNation 气象', group: '新闻', url: 'https://aka-live1050.delivery.roku.com/90ba101a-eef0-4c48-b464-b5ef935b5dcb/t2-origin/out/v1/live.m3u8' },
        { name: 'Motorvision+ 汽车', group: '体育', url: 'https://r.eu.cdn-redge.media/livehls/oeu/mt/live/motorvision_en/live.livx/playlist.m3u8' },
        { name: 'Red Bull TV 极限运动', group: '体育', url: 'https://3ea22335.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/UmFrdXRlblRWLWdiX1JlZEJ1bGxUVl9ITFM/playlist.m3u8' },
        { name: 'Billiard TV 台球', group: '体育', url: 'https://pb-wm04vonaerv0k.akamaized.net/billi.m3u8' },
        { name: 'TV Brasil Internacional 巴西国际', group: '综合', url: 'https://tvbrasilinternacional-stream.ebc.com.br/index.m3u8' },
        { name: 'France 24 英语', guideId:369726, guideName:'France 24 (English)', group: '新闻', url: 'https://live.france24.com/hls/live/2037218-b/F24_EN_HI_HLS/master_5000.m3u8' },
        { name: 'France 24 法语', group: '新闻', url: 'https://live.france24.com/hls/live/2037179-b/F24_FR_HI_HLS/master_5000.m3u8' },
        { name: 'France 24 西语', group: '新闻', url: 'https://live.france24.com/hls/live/2037220-b/F24_ES_HI_HLS/master_5000.m3u8' },
        { name: 'France 24 阿拉伯语', group: '新闻', url: 'https://live.france24.com/hls/live/2037222-b/F24_AR_HI_HLS/master_5000.m3u8' },
        { name: 'TRT World 土耳其', group: '新闻', url: 'https://dash2.antik.sk/live/test_trt_world_atktv/playlist.m3u8' },
        { name: 'Sky News 英国', group: '新闻', url: 'https://dash4.antik.sk/live/test_skynews/playlist.m3u8' },
        { name: 'Rai News 24 意大利', group: '新闻', url: 'https://d3k8wzt41aflvx.cloudfront.net/RAINEWS24/Live.m3u8' },
        { name: '半岛电视台阿拉伯语', group: '新闻', url: 'https://live-hls-apps-aja-fa.getaj.net/AJA/01.m3u8' },
        { name: 'CGTN 阿拉伯语', group: '新闻', url: 'https://arabic-liveali.cgtn.com/hls/LSveq57bErWLinBnxosqjisZ220802LSTefTAS9zc9mpU08y3np9TH220802cd/playlist.m3u8' },
        { name: 'CGTN 法语', group: '新闻', url: 'https://francais-liveali.cgtn.com/hls/LSvev95OuFZtKLc6CeKEFYXj220802LSTeV6PO0Ut9r71Uq3k5goCA220802cd/playlist.m3u8' },
        { name: 'CGTN 俄语', group: '新闻', url: 'https://russian-liveali.cgtn.com/hls/LSvexABhNipibK5KRuUkvHZ7220802LSTeze9o8tdFXMHsb1VosgoT220802cd/playlist.m3u8' },
        { name: 'CGTN 西语', group: '新闻', url: 'https://espanol-liveali.cgtn.com/hls/LSveOGBaBw41Ea7ukkVAUdKQ220802LSTexu6xAuFH8VZNBLE1ZNEa220802cd/playlist.m3u8' },
        { name: 'ABC News 澳大利亚', group: '新闻', url: 'https://abc-news-dmd-streams-1.akamaized.net/out/v1/701126012d044971b3fa89406a440133/index.m3u8' },
        { name: 'DW 西语', group: '新闻', url: 'https://dwamdstream104.akamaized.net/hls/live/2015530/dwstream104/master.m3u8' },
        { name: 'India Today 今日印度', group: '新闻', url: 'https://d2lk5u59tns74c.cloudfront.net/out/v1/d4435039c7d1433d9b9d0b6cdc9dd4ff/index.m3u8' },
        { name: 'Eurovision Sport 欧洲体育', group: '体育', url: 'https://amg26268-amg26268c34-amgplt0018.playout.now3.amagi.tv/ts-us-e2-n1/playlist/amg26268-amg26268c34-amgplt0018/playlist.m3u8' },
        { name: 'CGTN Global Biz 环球财经', group: '新闻', url: 'https://fastlive.cctvplus.com/out/v1/2b3d8a0c805d437f9dc85b764c2ac599/index.m3u8' },
        { name: 'KTV 韩国公共电视', group: '综合', url: 'https://hlive.ktv.go.kr/live/klive_h.stream/playlist.m3u8' },
        { name: 'TV5MONDE Chefs 美食', group: '纪录', url: 'https://tvf-tv5ch.otteravision.com/tvf/tv5ch/tv5ch.m3u8' },
        { name: 'Arirang TV 韩国', group: '综合', url: 'https://amdlive-ch01-g-ctnd-com.akamaized.net/arirang_1gch/smil:arirang_1gch.smil/playlist.m3u8' },
        { name: 'NHK WORLD-JAPAN 日本国际', guideId:410315, guideName:'NHK WORLD-JAPAN', group: '综合', url: 'https://media-osa.hls.nhkworld.jp/hls/w/live/master.m3u8' },
        { name: 'Real Madrid TV 皇家马德里', group: '体育', url: 'https://rmtv.akamaized.net/hls/live/2043154/rmtv-en-web/master.m3u8' },
        { name: 'Rally TV 拉力赛', group: '体育', url: 'https://rally-tv-live.akamaized.net/hls/live/2117704/RallyTV-Pri/master.m3u8' },
        { name: 'RACER International 赛车', group: '体育', url: 'https://amg00378-mavtv-amg00378c2-rakuten-us-1048.playouts.now.amagi.tv/playlist/amg00378-mavtvfast-motorsportsnetwork-rakutenus/playlist.m3u8' },
        { name: 'AMC 惊悚电影', group: '电影', url: 'https://amc-rushbyamc-1-us.vizio.wurl.tv/playlist.m3u8' },
        { name: 'GREAT! Movies 电影', group: '电影', url: 'https://amg01753-narrativeuk-amg01753c3-lg-gb-1833.playouts.now.amagi.tv/playlist/amg01753-narrativeuk-greatmovies-lggb/playlist.m3u8' },
        { name: 'GREAT! Romance 爱情片', group: '电影', url: 'https://amg01753-narrativeuk-amg01753c2-lg-gb-1832.playouts.now.amagi.tv/playlist/amg01753-narrativeuk-greatchristmas-lggb/playlist.m3u8' },
        { name: 'Grjngo 西部片', group: '电影', url: 'https://amogonetworx-grjngo-3-dk.samsung.wurl.tv/playlist.m3u8' },
        { name: 'Sony One 动作片', group: '电影', url: 'https://5098a8b860504a3690fd2e7c0a18d68f.mediatailor.us-west-2.amazonaws.com/v1/master/ba62fe743df0fe93366eba3a257d792884136c7f/LINEAR-817-FR-SONYONEHITSACTION-LG_FR/playlist.m3u8' },
        { name: 'Sony One 喜剧片', group: '电影', url: 'https://7aa9671895264ec9a384dfed1b992171.mediatailor.us-west-2.amazonaws.com/v1/master/ba62fe743df0fe93366eba3a257d792884136c7f/LINEAR-818-FR-SONYONEHITSCOMDIE-LG_FR/playlist.m3u8' },
        { name: 'Tribeca 独立电影', group: '电影', url: 'https://amg02042-amg02042c43-vizio-us-11531.playouts.now.amagi.tv/playlist.m3u8' },
        { name: 'wedotv 英国电影', group: '电影', url: 'https://videosolu-w4freemovies-samsunguk-jpmp3.amagi.tv/playlist/videosolu-w4freemovies-samsunguk/playlist.m3u8' },
        { name: 'BritBox 英伦悬疑', group: '综合', url: 'https://linear-796.frequency.stream/mt/vizio/796/hls/master/playlist.m3u8' },
        { name: 'Terra Mater WILD 野生世界', group: '纪录', url: 'https://53ff3982.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/UmxheHhUVi1ldV9UZXJyYU1hdGVyV2lsZF9ITFM/playlist.m3u8' },
        { name: 'WaterBear 自然人文', group: '纪录', url: 'https://amg01415-waterbearnetwor-waterbear-samsunguk-1h0y8.amagi.tv/playlist/amg01415-waterbearnetwor-waterbear-samsunguk/playlist.m3u8' },
        { name: 'Love The Planet 地球', group: '纪录', url: 'https://amg01821-lovetvchannels-lovetheplanetuksamsung-samsunguk-apopw.amagi.tv/playlist/amg01821-lovetvchannels-lovetheplanetuksamsung-samsunguk/playlist.m3u8' },
        { name: 'CNN Headlines 头条', group: '新闻', url: 'https://amg01918-cnnus-amg01918c1-vizio-us-1813.playouts.now.amagi.tv/playlist/amg01918-cnnus-cnnheadlines-vizious/playlist.m3u8' },
        { name: 'CNBC 英国财经', group: '新闻', url: 'https://amg01079-nbcuuk-amg01079c2-samsung-gb-1258.playouts.now.amagi.tv/playlist.m3u8' },
        { name: 'Africanews 非洲新闻', group: '新闻', url: 'https://cdn-euronews.akamaized.net/live/eds/africanews-en/25049/index.m3u8' },
        { name: 'USA Today 今日美国', group: '新闻', url: 'https://cdn-ue1-prod.tsv2.amagi.tv/linear/amg00731-gannettcoinc-usatodaynews-plex/playlist.m3u8' },
        { name: 'NOW 90s00s 金曲', group: '音乐', url: 'https://amg01076-amg01076c19-rakuten-gb-8653.playouts.now.amagi.tv/playlist/amg01076-lightning-now90s00s-rakutengb/playlist.m3u8' },
        { name: 'The Country Network 乡村音乐', group: '音乐', url: 'https://amg00600-amg00600c1-thecountrynetwork-us-5497.playouts.now.amagi.tv/playlist.m3u8' },
        { name: 'Classic Arts 古典艺术', group: '音乐', url: 'https://classicarts.akamaized.net/hls/live/1024257/CAS/master.m3u8' },
        { name: 'DroneTV 航拍', group: '纪录', url: 'https://airvuz-dronetv-1-us.ohlscdn.wurl.tv/playlist.m3u8' },
        { name: 'INTRAVEL 旅行', group: '纪录', url: 'https://amg00861-amg00861c10-rakuten-uk-3152.playouts.now.amagi.tv/playlist.m3u8' },
        { name: 'FloHockey 冰球', group: '体育', url: 'https://amg02278-amg02278c2-flosports-worldwide-9916.playouts.now.amagi.tv/playlist.m3u8' },
        { name: 'FloRacing 赛车', group: '体育', url: 'https://amg02278-amg02278c1-flosports-worldwide-7592.playouts.now.amagi.tv/playlist.m3u8' },
        { name: 'Strongman 大力士联赛', group: '体育', url: 'https://rightsboosterltd-scl-1-us.xumo.wurl.tv/playlist.m3u8' },
        { name: 'Swerve Combat 格斗', group: '体育', url: 'https://linear-253.frequency.stream/mt/roku/253/hls/master/playlist.m3u8' },
        { name: 'BBC News 英语', group: '新闻', url: 'https://vs-hls-push-ww-live.akamaized.net/x=4/i=urn:bbc:pips:service:bbc_news_channel_hd/t=3840/v=pv14/b=5070016/main.m3u8' },
        { name: 'Tastemade 英国美食', group: '综合', url: 'https://tastemade-tdint-rakuten.amagi.tv/playlist.m3u8' },
        { name: 'Top Gear 汽车', loop:true, group: '综合', url: 'https://amg00793-amg00793c5-vizio-us-2666.playouts.now.amagi.tv/playlist/amg00793-bbcstudios-bbctopgear8minother-vizious/playlist.m3u8' },
        { name: '憨豆先生动画版（西语）', loop:true, group: '综合', url: 'https://amg00627-amg00627c30-rakuten-es-3990.playouts.now.amagi.tv/playlist/amg00627-banijayfast-mrbeanescc-rakutenes/playlist.m3u8' },
        { name: '憨豆先生 真人版', loop:true, group: '综合', url: 'https://amg00627-amg00627c39-samsung-gb-5569.playouts.now.amagi.tv/playlist.m3u8' },
        { name: 'BBC Drama 英剧', group: '综合', url: 'https://amg00793-amg00793c40-rakuten-es-5444.playouts.now.amagi.tv/playlist.m3u8' },
        { name: 'Hell’s Kitchen 地狱厨房', loop:true, group: '综合', url: 'https://amg00654-itv-amg00654c1-samsung-au-1072.playouts.now.amagi.tv/itv-hellskitchen-samsung/playlist.m3u8' },
        { name: 'Action Hollywood 好莱坞动作', group: '电影', url: 'https://cdn-apse1-prod.tsv2.amagi.tv/linear/amg01076-lightningintern-actionhollywood-samsungnz/playlist.m3u8' },
        { name: 'Mango Mobile TV 印度电影', group: '电影', url: 'https://amg01911-mangotv-amg01911c1-xiaomi-in-1270.playouts.now.amagi.tv/playlist/amg01911-mangomassmedia-mangotv-xiaomiin/playlist.m3u8' },
        { name: 'The Pet Collective 萌宠', group: '综合', url: 'https://the-pet-collective-international-gb.samsung.wurl.tv/playlist.m3u8' },
        { name: 'Tiny Pop 动画', group: '综合', url: 'https://amg01753-narrativeuk-amg01753c1-lg-gb-1830.playouts.now.amagi.tv/playlist/amg01753-narrativeuk-tinypop-lggb/playlist.m3u8' },
        { name: 'Undercover Boss 卧底老板', group: '综合', url: 'https://all3media-international-undercoverboss-1-au.samsung.wurl.tv/playlist.m3u8' },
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
        { name: 'CCTV-4 中文国际（美洲）', group: '央视', url: 'https://h5cul1yar48um3t.wcetv.com/hls/cctv4.m3u8' },
        { name: 'CCTV-4 中文国际（欧洲）', group: '央视', url: 'https://r.eu.cdn-redge.media/livehls/oeu/mt/live/cctv_4/live.livx/playlist.m3u8' },
        { name: 'Love Nature 自然纪实', international: true, group: '纪录', uhd: true, url: 'https://pb-ehs1glsha1juy.akamaized.net/Love_Nature_4K.m3u8' },
        { name: 'Bloomberg TV+ 财经', international: true, group: '新闻', uhd: true, url: 'https://d8975dc3.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/U2Ftc3VuZy1nYl9CbG9vbWJlcmdUVlBsdXNfSExT/playlist.m3u8' },
        ...satelliteChannels.filter(channel => channel.url),
        // 该线路实播台标为花垣综合，即使转播央视节目也保留本台名称。
        { name: '花垣综合', group: '地方', url: 'https://liveplay-srs.voc.com.cn/hls/tv/134_180adf.m3u8' },
        { name: '白城新闻综合', group: '地方', url: 'https://stream2.jlntv.cn/baicheng1/sd/live.m3u8' },
        { name: '广州综合', group: '地方', url: 'https://tencentplaybusiness.gztv.com/live/zonghes.m3u8' },
        { name: '江宁综合', group: '地方', url: 'https://jiangning-tv-playing-t.cm.jstv.com/jiangning-tv/jnxwzh.m3u8' },
        { name: '吉林乡村', group: '地方', url: 'https://lsfb.avap.jilintv.cn/zqvk7vpj/channel/3ffc4824dce54b92be185555923ce382/index.m3u8' },
        { name: '萧山综合', group: '地方', url: 'https://l.cztvcloud.com/channels/lantian/SXxiaoshan1/720p.m3u8' },
        { name: '长春综合', group: '地方', url: 'https://stream2.jlntv.cn/jlcc/sd/live.m3u8' },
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
        const url = ({
            10: 'https://cdn4.skygo.mn/live/disk1/CCTV-10/HLSv3-FTA/CCTV-10.m3u8'
        })[number] || null;
        channels.push({ group: '央视', name: 'CCTV-' + number + ' ' + title, url, page: 'https://tv.cctv.com/live/cctv' + path + '/' });
        if (number === 5) channels.push({ group: '央视', name: 'CCTV-5+ 体育赛事', page: 'https://tv.cctv.com/live/cctv5plus/' });
    });

    // 只读巡检在没有 DOM 的环境中复用内置频道和播放器的直播判断。
    if (typeof document === 'undefined') return { channels, parseLiveManifest, currentWindow, advances };

    const byId = id => document.getElementById(id);
    const dialog = byId('liveDialog');
    const video = byId('liveVideo');
    const list = byId('liveList');
    const groups = byId('liveGroups');
    const search = byId('liveSearch');
    const directOnly = byId('liveDirectOnly');
    directOnly.checked = true;
    try { directOnly.checked = localStorage.getItem('liveDirectOnly') !== 'false'; } catch {}

    const builtInUrls=new Set(channels.flatMap(c=>[c.url,c.fallback]).filter(Boolean));
    const liveLinks = new Map([
        ['#live', '全部'], ['#live-satellite', '卫视'], ['#live-world', '海外'], ['#live-4k', '4K']
    ]);
    let selected;
    let activeGroup = '全部';
    let instance;
    let disposeQuality;
    let timeout;
    let monitor,stallTimer,request;
    let edgeTime=null,playingFragment;
    // 实测值只在本次打开的页面保留，不能沿用至另一个地址或下次访问。
    const measurements=new WeakMap();
    function observed(channel,sample,trial=false) {
        if (!sample?.playing || !sample.decoded || !(sample.width>0 && sample.height>0)) {
            if (trial) measurements.set(channel,{failed:true,at:Date.now()});
            return;
        }
        const value={width:sample.width,height:sample.height,at:Date.now()};
        const old=measurements.get(channel);
        measurements.set(channel,value);
        return !old || old.width!==value.width || old.height!==value.height;
    }
    function measured(channel) {
        const sample=measurements.get(channel);
        if (sample && Date.now()-sample.at<300000) return sample;
    }
    const state=byId('liveState');
    const catchUp=byId('liveCatchUp');
    let generation = 0;
    let flvPlayer;
    let filtered = [];
    const rowHeight = 46;
    let firstRow = 0;
    const extra = typeof LiveTools === 'undefined' ? null :
        LiveTools.mount(() => filtered, () => selected, () => render(true), play,
            {parseLiveManifest,currentWindow,advances,manifestClock,readLiveManifest,observed});

    function parseLiveManifest(text) {
        const source = String(text || '');
        const lines = source.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
        const endList = /#EXT-X-ENDLIST\b/i.test(source);
        const vod = /#EXT-X-PLAYLIST-TYPE\s*:\s*VOD\b/i.test(source);
        const targetMatch = source.match(/#EXT-X-TARGETDURATION\s*:\s*(\d+)/i);
        const sequenceMatch = source.match(/#EXT-X-MEDIA-SEQUENCE\s*:\s*(\d+)/i);
        const segments = lines.filter(line => !line.startsWith('#'));
        // 时间标签指向下一片的开头。累加到最后一片，避免把较长的直播窗口当成回放。
        let liveEdge = null, lastDuration;
        for (const line of lines) {
            if (line.startsWith('#EXT-X-PROGRAM-DATE-TIME:')) {
                const date = Date.parse(line.slice(line.indexOf(':')+1).trim().replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
                liveEdge = Number.isFinite(date) ? date : null;
            } else if (line.startsWith('#EXTINF:')) {
                lastDuration=parseFloat(line.slice(8)) || 0;
                if (liveEdge!==null) liveEdge+=lastDuration*1000;
            }
        }
        const variantIndex = lines.findIndex(line => /#EXT-X-STREAM-INF\b/i.test(line));
        const variant = variantIndex >= 0 ? lines.slice(variantIndex + 1).find(line => !line.startsWith('#')) : null;
        return {
            endList,
            vod,
            liveEdge,lastDuration,
            isMaster: variantIndex >= 0,
            variant,
            targetDuration: targetMatch ? Number(targetMatch[1]) : 4,
            mediaSequence: sequenceMatch ? Number(sequenceMatch[1]) : null,
            lastSegment: segments.at(-1) || null
        };
    }

    async function readLiveManifest(url, timeoutMs = 3500, signal, channel) {
        if (channel?.httpsUrl && !Library.web(url)) return null;
        if (channel?.directHttp && !Library.mediaAddress(url,undefined,true)) return null;
        if (typeof fetch !== 'function') return null;
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
        try {
            const response = await fetch(url, {
                cache: 'no-store',
                credentials: 'omit',
                referrerPolicy: channel?.httpsUrl || channel?.directHttp ? 'no-referrer' : undefined,
                signal: signal && controller ? AbortSignal.any([controller.signal,signal]) : controller?.signal
            });
            if (!response.ok) return null;
            const text = await response.text();
            if (!text.trimStart().startsWith('#EXTM3U')) return null;
            return { url: response.url || url, ...parseLiveManifest(text) };
        } catch {
            return null;
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    async function inspectLiveManifest(url,signal,channel) {
        const first = await readLiveManifest(url,3500,signal,channel);
        if (!first) return null;
        if (first.endList || first.vod) return { ok: false, reason: 'vod', manifest: first };
        if (!first.isMaster || !first.variant) return { ok: true, manifest: first };
        let childUrl;
        try { childUrl = new URL(first.variant, first.url).href; } catch { return null; }
        const child = await readLiveManifest(childUrl,3500,signal,channel);
        if (!child) return null;
        if (child.endList || child.vod) return { ok: false, reason: 'vod', manifest: child };
        return { ok: true, manifest: child };
    }

    function manifestClock(manifest, channel) {
        if (!manifest) return null;
        // 浙江卫视新版清单在分片名中给出毫秒时间戳。其他台的数字文件名可能只是序号。
        let edge = manifest.liveEdge;
        if (channel.segmentClock && edge === null) {
            const stamp = manifest.lastSegment?.match(/(?:^|\/)(\d{13})\.ts(?:[?#]|$)/);
            if (!stamp) return null;
            edge = Number(stamp[1]) + (manifest.lastDuration || manifest.targetDuration) * 1000;
        }
        return edge;
    }

    function currentWindow(manifest, channel) {
        const edge=manifestClock(manifest,channel);
        if (edge===null) return !channel.segmentClock;
        return Math.abs(Date.now()-edge) <= (channel.segmentClock ? 120000 : 600000);
    }

    function advances(before,next,channel) {
        if (!next.lastSegment || next.endList || next.vod || !currentWindow(next,channel)) return false;
        const oldClock=manifestClock(before,channel),newClock=manifestClock(next,channel);
        if (oldClock!==null && newClock!==null && newClock<=oldClock) return false;
        if (next.mediaSequence!==null && before.mediaSequence!==null) {
            if (next.mediaSequence!==before.mediaSequence) return next.mediaSequence>before.mediaSequence;
            // 追加式清单必须有独立的节目时间佐证，仅变更签名不能算更新。
            return next.liveEdge!==null && before.liveEdge!==null && next.liveEdge>before.liveEdge;
        }
        return next.lastSegment.split('?')[0]!==before.lastSegment?.split('?')[0] ||
            (oldClock!==null && newClock!==null && newClock>oldClock);
    }

    function watchManifest(first,id,channel,url,reconnect) {
        let previous=first,failures=0;
        const interval=Math.min(35000,Math.max(4000,first.targetDuration*1500));
        async function check() {
            if (id!==generation) return;
            if (document.hidden) {
                monitor=setTimeout(check,interval);
                return;
            }
            let next=await readLiveManifest(previous.url,5000,request?.signal,channel);
            // 子清单的临时地址可能过期，重新读取主清单确认后再判定失效。
            if (!next && id===generation && previous.url!==url) {
                const refreshed=await inspectLiveManifest(url,request?.signal,channel);
                next=refreshed?.manifest;
            }
            if (id!==generation) return;
            if (next?.endList || next?.vod) {
                stop();
                channel.liveState='vod';
                render(true);
                notice('该频道的直播已结束。',true,channel);
                return;
            }
            const ok=next && advances(previous,next,channel);
            if (ok) {
                previous=next;
                failures=0;
                edgeTime=manifestClock(next,channel);
            } else {
                failures++;
                edgeTime=null;
            }
            channel.liveState=ok?'live':next?'stale':'unknown';
            // 复查请求偶发超时不能打断仍在正常播放的画面。
            if (next && !video.paused && !video.seeking && failures>=2) return reconnect();
            paintState();
            render(true);
            monitor=setTimeout(check,ok?Math.max(20000,interval):interval);
        }
        monitor=setTimeout(check,interval);
    }

    function liveEnd() {
        const ranges=video.seekable;
        return ranges?.length ? ranges.end(ranges.length-1) : null;
    }
    // 只有当前正在解码的分片可用于估算画面时刻。清单尾端和播放头的间距仅表示播放器缓冲。
    function frameClock() {
        const frag=playingFragment;
        if (selected?.segmentClock && frag) {
            const offset=video.currentTime-frag.start;
            const file=frag.relurl || frag.url || '';
            const stamp=file.match(/(?:^|\/)(\d{13})\.ts(?:[?#]|$)/);
            if (stamp && offset>=0 && offset<=frag.duration) return Number(stamp[1])+offset*1000;
        }
        const date=instance?.playingDate?.getTime?.();
        return Number.isFinite(date) ? date : null;
    }

    function paintState() {
        const end=liveEnd();
        const lag=end===null?0:Math.max(0,end-video.currentTime);
        const sync=instance?.liveSyncPosition;
        const behind=Number.isFinite(sync) ? sync-video.currentTime>4 : lag>22;
        catchUp.hidden=!(end!==null && (behind || video.paused));
        const current=selected?.liveState;
        const at=frameClock();
        const age=at===null ? null : Math.round((Date.now()-at)/1000);
        const valid=age!==null && age>=0 && age<86400;
        const parts=[];
        if (video.paused) parts.push('已暂停');
        else if (current==='stale') parts.push('信号未更新');
        else if (current==='checking') parts.push('核对信号中');
        else if (current==='live') parts.push(edgeTime===null?'信号持续更新':'信号已核时');
        else parts.push('信号待核实');
        if (selected?.loop || selected?.custom && /轮播|輪播/.test(selected.group)) parts.push('节目轮播');
        else if (!selected?.cztvGuide && !selected?.guideId && !selected?.epg) parts.push('节目未核实');
        if (valid) parts.push((behind && lag>60?'时移约 ':'画面约慢 ')+age+' 秒');
        else if (end!==null) parts.push('距最新分片约 '+Math.round(lag)+' 秒');
        const text=parts.join(' · ');
        if (text!==state.textContent) state.textContent=text;
        extra?.time(valid ? at : null);
    }
    catchUp.onclick=()=>{
        const end=liveEnd();
        if (end===null || !selected?.url) return;
        const start=video.seekable.start(video.seekable.length-1);
        const sync=instance?.liveSyncPosition;
        video.currentTime=Math.max(start,Number.isFinite(sync) && sync<=end && sync>video.currentTime ? sync : end - 2);
        video.play().catch(()=>{});
    };

    function stop() {
        cancelTrial();
        generation++;
        clearTimeout(timeout);
        clearTimeout(monitor);
        clearTimeout(stallTimer);
        request?.abort();
        request=null;
        edgeTime=null;
        playingFragment=null;
        extra?.time(null);
        state.textContent='';
        catchUp.hidden=true;
        if (['checking','live'].includes(selected?.liveState)) selected.liveState='unknown';
        video.onplaying=video.onerror=video.onwaiting=video.onended=null;
        video.ontimeupdate=video.onpause=video.onseeked=video.onseeking=null;
        disposeQuality?.();
        disposeQuality = null;
        if (flvPlayer) {
            flvPlayer.pause();
            flvPlayer.unload();
            flvPlayer.detachMediaElement();
            flvPlayer.destroy();
            flvPlayer = null;
        }
        instance?.destroy();
        instance = null;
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

    function displayName(channel) {
        const name=channel.name.replace(/^CCTV-(\d+) 央视/, (full,n)=>cctv[n-1]?'CCTV-'+n+' '+cctv[n-1]:full);
        return channel.httpsUrl || channel.directHttp ? name.replace(/\((\d{3,4}[pi])\)/i,'（源标 $1）') : name;
    }
    async function play(channel,retry=false) {
        if (!channel) return;
        stop();
        const id = generation;
        request=typeof AbortController==='function'?new AbortController():null;
        const old = selected;
        selected = channel;
        extra?.change(old, selected);
        byId('liveName').textContent = displayName(channel);
        for (const row of list.children) {
            (row.classList?.contains('live-http') ? row.firstElementChild : row).setAttribute('aria-current', String(row.channel === (channel.original || channel)));
        }
        if (!channel.url) {
            notice('此频道在官方直播页播放', false, channel);
            return;
        }
        const backup=channel.fallback && (retry || globalThis.navigator?.connection?.saveData);
        const url=backup ? channel.fallback : channel.url;
        notice(backup?'正在连接兼容线路…':retry?'信号中断，正在重新连接…':'正在连接直播…');
        const mediaType = detectMediaType(url, channel.contentType || '');
        channel.liveState = channel.flv || mediaType === 'flv' ? 'unknown' : 'checking';
        render(true);
        let manifestInfo = null;
        if (!channel.flv && mediaType !== 'flv') {
            manifestInfo = await inspectLiveManifest(url,request?.signal,channel);
            if (id !== generation) return;
            if (channel.fallback && !backup && (!manifestInfo?.ok || !currentWindow(manifestInfo.manifest,channel)))
                return play(channel,true);
            if (manifestInfo?.ok === false) {
                channel.liveState = 'vod';
                render(true);
                notice('这个地址是点播清单，已阻止当作直播播放。', true, channel);
                return;
            }
            if (!currentWindow(manifestInfo?.manifest, channel)) {
                channel.liveState = 'stale';
                render(true);
                notice('无法确认这是当前时段的直播，已停止加载。请重试或换台。', true, channel);
                return;
            }
        }
        const fail = () => {
            if (id !== generation) return;
            if (!retry && !document.hidden && globalThis.navigator?.onLine!==false) return play(channel,true);
            stop();
            channel.liveState = 'offline';
            render(true);
            notice('频道暂时无法播放，可能受网络、地区或设备编码限制。请重试或切换频道。', true, channel);
        };
        timeout = setTimeout(fail, 15000);
        let watching=false,lastTime=0,stalled=false;
        const cancelStall=()=>{ clearTimeout(stallTimer);stalled=false; };
        video.onpause=video.onseeking=()=>{ cancelStall();if(watching) paintState(); };
        video.onseeked=()=>{ lastTime=video.currentTime;paintState(); };
        video.onwaiting=()=>{
            if (!watching || stalled || video.paused || video.seeking) return;
            stalled=true;
            state.textContent='信号缓冲中…';
            stallTimer=setTimeout(()=>{
                stalled=false;
                if (id===generation && !video.paused && !video.seeking && !document.hidden && video.readyState<3) fail();
            },Math.max(10000,(manifestInfo?.manifest?.targetDuration||4)*2200));
        };
        video.ontimeupdate=()=>{
            if (id!==generation || !watching) return;
            if (video.currentTime>lastTime && video.readyState>=3 && !video.paused && !video.seeking) {
                cancelStall();
                if (observed(channel,{playing:true,decoded:true,width:video.videoWidth,height:video.videoHeight})) render(true);
            }
            lastTime=video.currentTime;
            if (!stalled) paintState();
        };
        video.onended=fail;
        video.onplaying = () => {
            if (id !== generation) return;
            cancelStall();
            clearTimeout(timeout);
            notice('');
            paintState();
            if (watching) return;
            watching=true;
            // 清单复检只更新频道列表，不能遮挡已开始播放的画面。
            if (!manifestInfo?.manifest || typeof fetch !== 'function') {
                channel.liveState = 'unknown';
                render(true);
                return;
            }
            watchManifest(manifestInfo.manifest,id,channel,url,fail);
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
            if (channel.flv || mediaType==='flv') {
                if (!window.mpegts) await Library.loadScript('libs/mpegts.js?v=1.8.2');
                if (id !== generation) return;
                if (!window.mpegts?.isSupported()) return fail();
                flvPlayer = window.mpegts.createPlayer({ type:'flv', isLive:true, url }, {enableStashBuffer:false});
                flvPlayer.on(window.mpegts.Events.ERROR, fail);
                disposeQuality = bindVideoQuality(video, null, 'live', 'liveQualityHeight');
                flvPlayer.attachMediaElement(video);
                flvPlayer.load();
                start();
                return;
            }
            const Hls = await loadHlsLibrary();
            if (id !== generation) return;
            if (Hls?.isSupported()) {
                const options={ backBufferLength: 15, maxBufferLength: 15, capLevelToPlayerSize: false };
                if (channel.httpsUrl || channel.directHttp) {
                    // 播放和检测使用相同的协议与凭据限制。
                    options.progressive=true;
                    options.fetchSetup=(context,init)=>{
                        if (!Library.mediaAddress(context.url,undefined,channel.directHttp)) throw new Error('无效的媒体地址');
                        return new Request(context.url,{...init,credentials:'omit',referrerPolicy:'no-referrer'});
                    };
                }
                const hls = new Hls(options);
                instance = hls;
                disposeQuality = bindVideoQuality(video, hls, 'live', 'liveQualityHeight');
                hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) fail(); });
                hls.on(Hls.Events.LEVEL_LOADED,(_,data)=>{
                    if (generation!==id || data.details?.live!==false) return;
                    stop();
                    channel.liveState='vod';
                    render(true);
                    notice('该线路是点播或直播已结束。',true,channel);
                });
                hls.on(Hls.Events.FRAG_CHANGED,(_,data)=>{
                    if (id===generation && data.frag?.type==='main') playingFragment=data.frag;
                });
                hls.on(Hls.Events.MANIFEST_PARSED, start);
                hls.loadSource(url);
                hls.attachMedia(video);
            } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
                disposeQuality = bindVideoQuality(video, null, 'live', 'liveQualityHeight');
                video.src = url;
                start();
            } else fail();
        } catch { fail(); }
    }

    const directories=byId('liveDirectories'),directoryInfo=byId('liveDirectoryInfo');
    const picker=byId('livePicker'),directoryButton=byId('liveDirectoryToggle');
    const quickGroups=['全部','央视','卫视','地方','海外'];
    function showDirectories(visible=false) {
        directories.hidden=!visible;
        directoryButton.setAttribute('aria-expanded',String(visible));
    }
    directoryButton.setAttribute('aria-controls','liveDirectories');
    directoryButton.onclick=event=>{
        showDirectories(directories.hidden);
        if (event?.detail===0 && !directories.hidden)
            (directories.querySelector('[aria-pressed=true]') || directories.firstElementChild)?.focus();
    };
    showDirectories();
    const dismiss=event=>{ if (!picker.contains(event.target) || event.target===search) showDirectories(); };
    dialog.addEventListener('pointerdown',dismiss);
    dialog.addEventListener('focusin',dismiss);
    dialog.addEventListener('close',()=>{showDirectories();endSearch();});

    let directory=null, siteDirect=directOnly.checked, directoryDirect=false;
    let trying,connectionError='';
    function cancelTrial() {
        trying?.controller.abort();
        trying=null;
        connectionError='';
    }
    async function tryLine(channel,original=false) {
        if (trying?.channel===channel && trying.original===original) return;
        cancelTrial();
        // 手动直连只用于本次播放，不会改变目录的默认线路或 HTTPS 检测缓存。
        const target=original ? {...channel,httpsUrl:undefined,url:channel.playerUrl,directHttp:true,original:channel} : channel;
        const task=trying={channel,original,controller:new AbortController()};
        const timer=setTimeout(()=>task.controller.abort(),9000);
        render(true);
        let ready=false;
        try {
            await extra.checkLine(target,task.controller.signal);
            ready=!!target.url;
        } catch { /* 当前节目继续播放 */ }
        finally { clearTimeout(timer); }
        if (trying!==task) return;
        trying=null;
        if (task.controller.signal.aborted || !ready) {
            if (!original) channel.httpsFailed=true;
            connectionError=original ? 'HTTP 直连失败，可能被浏览器拦截或源站限制跨域。可复制原地址到外部播放器。'
                : 'HTTPS 暂未连通，可点 HTTP 尝试直连或复制原地址。';
            render(true);
            return;
        }
        return play(target);
    }
    // 直播面板、搜索和按来源浏览使用同一批清单，不为每个频道预先发播放请求。
    const presets=typeof Feeds==='undefined'?[]:Feeds.presets || [];
    const custom=()=>typeof Feeds==='undefined'?[]:Feeds.live;
    const resultsBySource=new Map(),pendingSources=new Map();
    const groupsByName=new Map();
    const address=c=>c.playerUrl || c.url || c.page;
    const order=c=>c.url?0:c.httpsUrl?1:2;
    let keyword='',searchScroll=0,directoryTask,updatedAt=0,missingLists=0;
    function endSearch() {
        if (!keyword) return;
        keyword='';
        extra?.searching?.(false);
        directOnly.checked=directory ? directoryDirect : siteDirect;
    }
    const topicGroups=['新闻','纪录','体育','电影','音乐','综合'];
    const cctvCode=c=>c.name.match(/^CCTV[\s-]*(\d+)(?![\dK])/i)?.[1] || c.tvg?.match(/^CCTV(\d+)(?:Plus)?\./i)?.[1];
    function classify(c,source) {
        const tags=new Set((c.group || '').split(/[·;,，、|/]/).map(t=>t.trim()));
        const id=c.tvg || '';
        const region=id.match(/\.([a-z]{2})(?:@|$)/i)?.[1].toLowerCase();
        const name=c.name;
        const domestic=region ? /^(cn|hk|mo|tw)$/.test(region) : source?.name==='中国频道';
        const foreign=region && !domestic;
        if (!foreign && (/^(?:CCTV|CGTN)/i.test(id) || /^(?:CCTV[\s\-+\d]|CGTN|央视|中央电视台)/i.test(name))) tags.add('央视');
        else if (!foreign && (/卫视|衛視/.test(name) || domestic && /SatelliteTV|SatelliteChannel/i.test(id))) tags.add('卫视');
        else if (domestic && !/^(CETV|CHC|ChinaWeatherChannel)/i.test(id)) tags.add('地方');
        else if (foreign || c.international || !region && source?.name==='全球频道') tags.add('海外');
        if (source?.name==='新闻频道') tags.add('新闻');
        if (/\b(?:2160[pi]|3840x2160)\b/i.test(name) || /\b4K\b/i.test(name) && !/\b\d{3,4}[pi]\b/i.test(name)) c.uhd=true;
        if (c.uhd) tags.add('4K');
        return tags;
    }
    function rebuildGroups() {
        // 同一地址以站内核过的台名为准，保留不同线路。节目类型和地区可同时命中。
        const unique=new Map();
        function add(c,tags) {
            const key=address(c);
            const prev=unique.get(key);
            if (!prev) unique.set(key,{channel:c,tags});
            else for (const tag of tags) if (topicGroups.includes(tag)) prev.tags.add(tag);
        }
        for (const c of channels) {
            const tags=new Set([c.group]);
            if (c.international) tags.add('海外');
            if (c.uhd) tags.add('4K');
            add(c,tags);
        }
        for (const source of presets) {
            for (const c of resultsBySource.get(source)?.items || []) {
                if (!builtInUrls.has(address(c)) || unique.has(address(c))) add(c,classify(c,source));
            }
        }
        for (const c of custom()) if (!builtInUrls.has(address(c))) add(c,classify(c));
        groupsByName.clear();
        function insert(group,channel) {
            if (!groupsByName.has(group)) groupsByName.set(group,[]);
            groupsByName.get(group).push(channel);
        }
        for (const {channel,tags} of unique.values()) {
            insert('全部',channel);
            for (const tag of tags) if (tag && tag!=='全部') insert(tag,channel);
        }
        const cctvNumber=c=>Number(cctvCode(c)) || 100;
        for (const [group,rows] of groupsByName) {
            if (group==='央视') rows.sort((a,b)=>cctvNumber(a)-cctvNumber(b) || order(a)-order(b));
            else rows.sort((a,b)=>order(a)-order(b));
        }
    }
    function readSource(source) {
        if (pendingSources.has(source)) return pendingSources.get(source);
        const task=Feeds.directory(source).then(data=>{
            for (const item of data.items) if (item.httpsUrl) extra?.restoreHttps?.(item);
            resultsBySource.set(source,data);
            rebuildGroups();
            return data;
        }).finally(()=>pendingSources.delete(source));
        pendingSources.set(source,task);
        return task;
    }
    function loadDirectories() {
        if (!presets.length || directoryTask || updatedAt && Date.now()-updatedAt<(missingLists?30000:86400000)) return directoryTask;
        missingLists=0;
        directoryTask=Promise.all(presets.map(async source=>{
            try {
                const data=await readSource(source);
                if (data.stale) missingLists++;
            } catch { missingLists++; }
            if (keyword || dialog.open && !directory) render(true);
        })).finally(()=>{
            updatedAt=Date.now();
            directoryTask=null;
            if (keyword || dialog.open && !directory) render(true);
        });
        return directoryTask;
    }
    const chineseNumbers='一 二 三 四 五 六 七 八 九 十 十一 十二 十三 十四 十五 十六 十七'.split(' ');
    const compact=text=>text.normalize('NFKC').toLowerCase().replace(/[\s-]+/g,'');
    function stationNumber(term) {
        const match=term.match(/^(cctv|央视?|中央(?:电视台)?)?第?(\d+|[一二三四五六七八九十]+)(\+|plus|加)?(台|套|频道)?$/);
        if (!match) return;
        const [,prefix,digits,plus,suffix]=match;
        const code=Number(digits) || chineseNumbers.indexOf(digits)+1;
        if (code) return {code:String(code),plus:!!plus,exact:!!(prefix || suffix || plus)};
    }
    // 频道目录可有上万条。名称只整理一次，不缓存会变动的可播放状态。
    const searchFields=new WeakMap();
    function fieldsFor(c) {
        if (searchFields.has(c)) return searchFields.get(c);
        const names=[c.name,c.alias].filter(Boolean).map(compact);
        const named=/^(?:央视|中央|cctv)/.test(names[0]) && stationNumber(names[0]);
        const code=named?.code || cctvCode(c);
        const plus=code==='5' && (!!named?.plus || /^cctv5(?:\+|plus)/.test(names[0]) || /^CCTV5Plus\./i.test(c.tvg));
        // 保留 F1、TVB 81 等真正的台名数字，排除清晰度、播出时段和线路标注。
        const numbers=[c.name,c.alias].filter(Boolean).join(' ').normalize('NFKC')
            .replace(/\[[^\]]*\]|\d{3,4}[pi]\b|\d+k\b/gi,' ').match(/\d+/g) || [];
        const title=plus?'体育赛事':cctv[code-1];
        if (title) names.push(title,'央视'+title);
        const fields={names,numbers,code,plus,group:compact(c.group || ''),id:compact(c.tvg || '')};
        searchFields.set(c,fields);
        return fields;
    }
    function searchAll(keyword) {
        const term=compact(keyword);
        if (!term) return [];
        if (term==='4k') return groupsByName.get('4K') || [];
        const station=stationNumber(term);
        const digits=/^\d+$/.test(term);
        const endsInDigit=/\d$/.test(term);
        function rank({names,numbers,code,plus,group,id}) {
            if (station) {
                if (code===station.code && plus===station.plus) return 0;
                if (station.exact) return;
            }
            if (digits) return numbers.includes(term) ? 1 : undefined;
            let best;
            for (const name of names) {
                if (name===term) return 0;
                const start=name.indexOf(term);
                if (start<0 || endsInDigit && /\d/.test(name[start+term.length])) continue;
                if (start===0) best=1;
                else best ??= 2;
            }
            if (best!==undefined) return best;
            if (group.includes(term) || (endsInDigit ? id===term || id.startsWith(term+'.') : id.includes(term))) return 3;
        }
        const found=new Map();
        if (topicGroups.includes(term)) {
            for (const channel of groupsByName.get(term) || []) found.set(address(channel),{channel,rank:3});
        }
        function include(channel) {
            const score=rank(fieldsFor(channel));
            if (score===undefined) return;
            const key=address(channel);
            if (!found.has(key) || score<found.get(key).rank) found.set(key,{channel,rank:score});
        }
        channels.forEach(include);
        custom().forEach(include);
        for (const {items} of resultsBySource.values()) items.forEach(include);
        return [...found.values()].sort((a,b)=>a.rank-b.rank || order(a.channel)-order(b.channel)).map(r=>r.channel);
    }
    function leaveDirectory() {
        endSearch();
        if (directory) directOnly.checked=siteDirect;
        directory=null;
    }
    function subscriptionItems(source) {
        return custom().filter(c=>c.feedIds?.includes(source.id));
    }
    async function browse(source) {
        endSearch();
        showDirectories();
        directoryButton.focus?.({preventScroll:true});
        if (!directory) siteDirect=directOnly.checked;
        directOnly.checked=directoryDirect;
        search.value='';
        const view=directory={source,items:[],loading:true};
        render();
        try {
            const data=source.id ? {items:subscriptionItems(source)} :
                resultsBySource.get(source) || await readSource(source);
            if (directory!==view) return;
            view.items=data.items;
            view.stale=data.stale;
        } catch {
            view.error=true;
        } finally {
            view.loading=false;
            if (directory===view) render();
        }
    }
    async function copyAddress(value,message) {
        try {
            await navigator.clipboard.writeText(value);
            byId('liveProbeState').textContent=message;
        } catch { window.prompt('复制到外部播放器',value); }
    }
    byId('liveCopyList').onclick=()=>{
        if (directory?.source.url) copyAddress(directory.source.url,'已复制订阅链接');
    };
    function sourceButtons() {
        const feeds=typeof Feeds==='undefined'?[]:Feeds.feeds || [];
        const sources=presets.concat(feeds.filter(f=>f.enabled && f.count && !presets.some(p=>p.url===f.url)));
        directories.replaceChildren();
        for (const source of sources) {
            const btn=document.createElement('button');
            btn.textContent=source.name;
            btn.title=(source.id?'订阅':'IPTV-org')+' · '+source.name;
            btn.source=source;
            btn.onclick=()=>browse(source);
            directories.append(btn);
        }
        directoryButton.hidden=!sources.length;
        if (directory?.source.id) {
            if (!sources.includes(directory.source)) leaveDirectory();
            else directory.items=subscriptionItems(directory.source);
        }
    }
    sourceButtons();
    rebuildGroups();
    function render(preserve = false) {
        if (preserve!==true) cancelTrial();
        const scroll = preserve === true ? list.scrollTop : 0;

        const searching=!!keyword;
        const category=!searching && !directory;
        for (const button of groups.children) {
            button.setAttribute('aria-pressed',String(category && button.textContent===activeGroup));
        }
        directoryButton.dataset.active=String(!searching && !!directory);
        for (const button of directories.children) {
            button.setAttribute('aria-pressed',String(directory?.source===button.source));
        }
        byId('liveCopyList').hidden=!directory?.source.url || !!directory?.source.id || searching;
        const visible=searching ? searchAll(keyword) : directory ? directory.items : groupsByName.get(activeGroup) || [];
        let hiddenLinks=0,candidates=0;
        filtered=visible.filter(channel=>{
            if (extra && !extra.visible(channel)) return false;
            if (!channel.url && channel.httpsUrl) candidates++;
            if (!channel.url && !channel.httpsUrl && directOnly.checked) { hiddenLinks++; return false; }
            return true;
        });
        byId('liveCount').textContent = filtered.length + ' 条线路';
        if (!directory || searching) {
            directoryInfo.textContent=directoryTask?(searching?'正在搜索全部频道…':'正在更新频道…'):
                missingLists?'部分来源未更新，已显示可用频道':'';
            directoryInfo.hidden=!directoryInfo.textContent;
        } else {
            directoryInfo.hidden=false;
            const playable=filtered.reduce((sum,c)=>sum+Number(!!c.url),0);
            const counts=[playable+' 条直连线路'];
            if (candidates) counts.push(candidates+' 条可试 HTTPS / HTTP');
            const external=filtered.length+hiddenLinks-playable-candidates;
            if (external) counts.push(external+' 条仅复制');
            directoryInfo.textContent=directory.loading ? '正在加载 '+directory.source.name+'…' :
                directory.error ? '目录读取失败，请再点一次'+directory.source.name+'重试。' :
                directory.source.name+' · '+(directory.stale?'上次缓存 · ':'')+counts.join(' · ');
        }
        byId('liveMeasure').hidden=!searching || keyword!=='4k' || !filtered.some(c=>c.url && c.uhd);
        if (connectionError) {
            directoryInfo.hidden=false;
            directoryInfo.textContent=connectionError;
        }
        if (preserve!==true) extra?.leaveQuality();
        const empty = byId('liveEmpty');
        empty.hidden = filtered.length !== 0 || (!directory || searching ? !!directoryTask : !!(directory.loading || directory.error));
        empty.textContent = searching ? (hiddenLinks?'取消“仅站内”可查看其他线路。':'没有匹配的频道') : hiddenLinks ? '取消勾选“仅站内”可查看其他线路。' : '当前分类没有匹配的频道';
        renderWindow(scroll);
    }

    function renderWindow(scroll) {
        const focused=document.activeElement;
        const keep=focused && list.contains?.(focused) && focused.channel;
        const large = filtered.length > 200;
        firstRow = large ? Math.max(0, Math.floor(scroll / rowHeight) - 12) : 0;
        const end = large ? Math.min(firstRow+64,filtered.length) : filtered.length;
        list.replaceChildren();
        list.dataset.windowed = String(large);
        if (list.style) {
            list.style.setProperty('--before', firstRow * rowHeight + 'px');
            list.style.setProperty('--after', (filtered.length-end) * rowHeight + 'px');
        }
        filtered.slice(firstRow,end).forEach(channel => {
            const external = !channel.url && !!channel.page;
            const row = document.createElement(external ? 'a' : 'button');
            if (directory || keyword || channel.custom || channel.playerUrl) row.className='directory-line';
            row.dataset.name = channel.name;
            row.channel = channel;
            row.setAttribute('aria-current', String((selected?.original || selected) === channel));
            if (external) {
                row.href = channel.page;
                row.target = '_blank';
                row.rel = 'noopener noreferrer';
            }
            if (channel.httpsUrl && !channel.url) {
                row.title='自动尝试同地址 HTTPS，成功后站内播放';
                row.onclick=()=>tryLine(channel);
            } else if (channel.playerUrl && !channel.url) {
                row.title=channel.reason+' · 点击复制到外部播放器';
                row.onclick=()=>copyAddress(channel.playerUrl,'已复制频道地址');
            } else if (!external) row.onclick = () => play(channel);
            const number = document.createElement('span');
            number.className = 'number';
            number.textContent = String(firstRow + list.childElementCount + 1).padStart(2, '0');
            const badge = document.createElement('small');
            const check=extra?.label(channel);
            const sample=measured(channel);
            const current=channel===selected;
            const loop=channel.loop || channel.custom && /轮播|輪播/.test(channel.group);
            if (selected?.original===channel) badge.textContent=selected.liveState==='offline'?'直连失败':'HTTP 直连';
            else if (channel.httpsUrl && !channel.url) badge.textContent=trying?.channel===channel && !trying.original?'检测中…':
                channel.httpsFailed || check==='未连通'?'重试 HTTPS':'试 HTTPS';
            else if (channel.playerUrl && !channel.url) badge.textContent=channel.reason+' · 复制';
            else if (external) badge.textContent = channel.group === '卫视' ? '央视频 ↗' : '央视网 ↗';
            else if (channel.liveState==='vod') badge.textContent='回放或已结束';
            else if (channel.liveState==='stale') badge.textContent='未更新';
            else if (channel.liveState==='offline') badge.textContent='源不可用';
            else if (sample && channel.uhd) {
                badge.textContent=sample.failed ? '未测出尺寸' : '实测 '+sample.width+'×'+sample.height;
                if (!sample.failed && isUHD(sample)) badge.className='uhd';
            } else if (loop) badge.textContent='节目轮播';
            else if (current && channel.liveState==='live') badge.textContent=edgeTime!==null?'信号已核时':'持续更新';
            else if (current && channel.liveState==='checking') badge.textContent='检查中';
            else if (channel.httpsUrl) badge.textContent='HTTPS 直连';
            else if (check) badge.textContent=check;
            else if (channel.uhd) badge.textContent='源标 4K';
            else badge.textContent=channel.group==='卫视' ? '待核实' : channel.group;
            if (check && !external) badge.title='信号检测 · '+check;
            const name=(extra?.favorite(channel) ? '★ ' : '')+displayName(channel);
            if (row.className==='directory-line') {
                const title=document.createElement('span');
                title.className='directory-title';
                title.textContent=name;
                title.title=channel.alias || name;
                row.append(number,title,badge);
            } else row.append(number,name,badge);
            if (channel.httpsUrl) {
                const wrapper=document.createElement('div');
                wrapper.className='live-http';
                wrapper.channel=channel;
                const copy=document.createElement('button');
                copy.type='button';
                copy.className='live-copy';
                copy.textContent='复制';
                copy.setAttribute('aria-label','复制'+channel.name+'的原 HTTP 地址');
                copy.channel=channel;
                copy.onclick=()=>copyAddress(channel.playerUrl,'已复制 HTTP 地址');
                const direct=document.createElement('button');
                direct.type='button';
                direct.className='live-original';
                direct.textContent=trying?.channel===channel && trying.original?'检测中':'HTTP';
                direct.title='尝试 HTTP 原址直连，浏览器可能拦截';
                direct.setAttribute('aria-label','尝试 HTTP 直连'+channel.name);
                direct.channel=channel;
                direct.onclick=()=>tryLine(channel,true);
                wrapper.append(row,direct,copy);
                list.append(wrapper);
            } else list.append(row);
        });
        list.scrollTop = scroll;
        // 检测及收藏会重建列表，保留正在浏览的频道。
        if (keep) {
            const next=Array.from(list.children).find(row=>row.channel===keep) || list.firstElementChild;
            const target=next?.classList.contains('live-http') ?
                (focused.classList.contains('live-copy')?next.lastElementChild:
                    focused.classList.contains('live-original')?next.children[1]:next.firstElementChild) : next;
            (target || search).focus({preventScroll:true});
        }
    }

    list.onscroll = () => {
        if (filtered.length <= 200) return;
        const row = Math.floor(list.scrollTop / rowHeight);
        if ((row < firstRow + 5 && firstRow) || row >= firstRow + 34) renderWindow(list.scrollTop);
    };
    document.addEventListener('channelsChanged', () => {
        sourceButtons();
        rebuildGroups();
        if (dialog.open) render(true);
    });
    function updateSearch() {
        const next=search.value.normalize('NFKC').trim().toLowerCase();
        if (next===keyword) return directoryTask;
        if (next) {
            if (!keyword) {
                searchScroll=list.scrollTop || 0;
                directOnly.checked=false;
                extra?.searching?.(true);
            }
            keyword=next;
            const loading=loadDirectories();
            render();
            return loading;
        }
        endSearch();
        render();
        if (searchScroll) renderWindow(searchScroll);
    }
    search.oninput = event => {
        // 拼音还在组字时保留上次结果，输入法给出汉字后即可显示匹配频道。
        if (event?.isComposing && !/\p{Script=Han}/u.test(event.data ?? search.value)) return;
        return updateSearch();
    };
    // 部分浏览器最后一次 input 仍标为组字中，选字结束后不会再发普通 input。
    search.addEventListener('compositionend',updateSearch);
    directOnly.onchange = () => {
        if (keyword) return render();
        if (directory) directoryDirect=directOnly.checked;
        else {
            siteDirect=directOnly.checked;
            try { localStorage.setItem('liveDirectOnly', String(directOnly.checked)); } catch {}
        }
        render();
    };
    for (const group of quickGroups) {
        const btn = document.createElement('button');
        btn.textContent = group;
        btn.onclick = () => {
            showDirectories();
            leaveDirectory();
            activeGroup = group;
            search.value = '';
            render();
        };
        groups.append(btn);
    }

    function open(group = '全部') {
        try { window.ensurePasswordProtection(); } catch { return; }
        showDirectories();
        leaveDirectory();
        activeGroup=group==='4K'?'全部':group;
        search.value=group==='4K'?'4K':'';
        if (search.value) search.oninput();
        else render();
        if (!dialog.open) dialog.showModal();
        if (typeof Feeds!=='undefined') Feeds.openLive?.();
        loadDirectories();
        const options=groupsByName.get(group) || [];
        const first=options.find(c=>c.url);
        const resume=selected?.url && !selected.directHttp && options.includes(selected);
        return play(resume ? selected : first);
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
