// 馆藏文件打开时再核对公开状态和文件信息。嵌入影片只保存已实测的公开播放编号。
const FilmCatalog = {
    youtube: [
        {id:'qE6wok22soI', name:'抓娃娃', year:'2024', resolution:'3838×2160', duration:8019, channel:'优酷华语剧场',
            backup:{id:'F02csBXiU_k', channel:'优酷微剧频道', resolution:'3838×2160'}},
        {id:'8fheMc1Jf64', name:'好东西', year:'2024', resolution:'3840×1608', duration:7398, channel:'泰阁影视'},
        {id:'kmGrKobQp_o', name:'飞驰人生2', year:'2024', resolution:'3840×1636', duration:7265, channel:'华语TV'},
        {id:'AC0AdytljZM', name:'火锅艺术家', year:'2025', resolution:'3840×1608', duration:5871, channel:'华语TV'},
        {id:'aW_yANOSlww', name:'龙骨遗冢', year:'2024', resolution:'3840×1634', duration:5691, channel:'唐阁影院'},
        {id:'C6XboYo9_lE', name:'生还', year:'2025', resolution:'3840×2160', duration:6444, channel:'优酷电影'},
        {id:'hF-FqN-A_Mo', name:'洛桑的家事', year:'2025', resolution:'3840×2160', duration:5667, channel:'优酷电影'},
        {id:'CPLinNfr0BE', name:'缉毒使命', year:'2026', resolution:'3838×2160', duration:5875, channel:'优酷电影'},
        {id:'LFWZNnrsF-E', name:'时间旅馆', year:'2026', resolution:'3838×2160', duration:5593, channel:'优酷电影'},
        {id:'4aYtQjpogSY', name:'梁祝传说', year:'2026', resolution:'3840×2160', duration:5103, channel:'优酷电影'},
        {id:'hnRtb4judqA', name:'黑金村传说', year:'2025', resolution:'3840×2160', duration:3976, channel:'优酷电影'},
        {id:'gC_xmZ37-0g', name:'冰雪猴', year:'2026', resolution:'3838×2160', duration:3747, channel:'优酷电影'},
        {id:'wmECljBSzcU', name:'战无不胜', year:'2026', resolution:'3838×2160', duration:5415, channel:'优酷电影'},
        {id:'wkHXjXqTbD8', name:'斩毒行动', year:'2026', resolution:'3838×2160', duration:5429, channel:'优酷电影'},
        {id:'q50OED60kLE', name:'断魂剑', year:'2026', resolution:'3838×2160', duration:5239, channel:'优酷电影'},
        {id:'DOc56r5e1Zo', name:'八面埋伏', year:'2026', resolution:'3838×2160', duration:4822, channel:'优酷电影'},
        {id:'caF4wncoI3o', name:'雷霆营救', year:'2025', resolution:'3838×2160', duration:4453, channel:'优酷电影'},
        {id:'y8ey3AADpe0', name:'一起过家家', year:'2025', resolution:'3838×2160', duration:6020, channel:'优酷电影'},
        {id:'iEizVVA1DWk', name:'绝命狙击', year:'2024', resolution:'3840×2160', duration:5218, channel:'优酷电影'},
        {id:'zeR3VewT4Fo', name:'狙击精英之纳米危机', year:'2024', resolution:'3840×2160', duration:4936, channel:'优酷电影'},
        {id:'mIxdSpu-3d0', name:'铁血女枪手', year:'2024', resolution:'3840×2160', duration:4326, channel:'优酷电影'},
        {id:'1eCcmqez6Jo', name:'关中诡事之雾隐藏棺', year:'2024', resolution:'3840×2160', duration:4424, channel:'优酷电影'},
        {id:'-GRC1QyQ5qE', name:'除恶：飞车党', year:'2023', resolution:'3838×2160', duration:5418, channel:'优酷电影'},
        {id:'fmIqPn2lBZg', name:'蛛仙', year:'2026', resolution:'3838×2160', duration:7563, channel:'优酷电影'},
        {id:'n8_OkcishII', name:'紧箍咒之不法山', year:'2025', resolution:'3840×2160', duration:5757, channel:'优酷电影'},
        {id:'5_v4o4idLA0', name:'猎魔行动', year:'2026', resolution:'3838×2160', duration:5973, channel:'优酷电影'},
        {id:'U8YVwYCwM78', name:'破毒行动', year:'2024', resolution:'3840×2160', duration:4496, channel:'优酷电影'},
        {id:'JCXGzNrbGH0', name:'千鹤先生', year:'2024', resolution:'3840×2160', duration:4695, channel:'优酷电影'},
        {id:'LWjTAFe8I_g', name:'双塔英雄', year:'2025', resolution:'3840×2160', duration:5689, channel:'优酷电影'},
        {id:'isBHVzP5Z1Y', name:'血战到底', year:'2025', resolution:'3838×2160', duration:5895, channel:'优酷电影'},
        {id:'f9j2MTYsF0o', name:'狼蛇行动', year:'2026', resolution:'3840×2160', duration:4194, channel:'优酷电影'},
        {id:'Lnfg4hnKBwA', name:'碟仙怪谈', year:'2026', resolution:'3840×2160', duration:5313, channel:'优酷电影'},
        {id:'UstwGTm-Msw', name:'楚幽秘境', year:'2025', resolution:'3838×2160', duration:5237, channel:'优酷电影'},
        {id:'Is_CH7PSITU', name:'夺命狙击3破晓', year:'2023', resolution:'3840×2160', duration:5508, channel:'优酷电影'},
        {id:'IMqBwLJLOMc', name:'狙击英雄', year:'2022', resolution:'3838×2160', duration:5144, channel:'优酷电影'},
        {id:'WMaQVPuKN-k', name:'奇门暗刃', year:'2022', resolution:'3840×2160', duration:5700, channel:'爱奇艺大电影'},
        {id:'732uCNStnjA', name:'蓬莱龙棺之徐福宝藏', year:'2022', resolution:'3840×1632', duration:4245, channel:'爱奇艺大电影'},
        {id:'ipxv8LmKxbE', name:'重装机甲4巨兽来袭', year:'2022', resolution:'3840×1636', duration:4011, channel:'企鹅大影院'},
        {id:'Xcxo8gC5TZw', name:'狄仁杰之飞头罗刹', year:'2020', resolution:'3840×2160', duration:5217, channel:'优酷电影'},
        {id:'HmEoE95E4Ew', name:'楼兰传说：幽灵军队', year:'2021', resolution:'3840×2160', duration:4178, channel:'优酷电影'},
        {id:'laz7ccS2AXM', name:'狄仁杰之迷雾神都', year:'2021', resolution:'3840×2160', duration:4573, channel:'优酷电影'},
        {id:'1YXqP67QyYs', name:'狄仁杰：长安变', year:'2021', resolution:'3838×2160', duration:4402, channel:'优酷电影'},
        {id:'MM1YMsYWLb4', name:'有匪·破雪斩', year:'2021', resolution:'3840×1604', duration:5479, channel:'企鹅大影院'},
        {id:'4CbfbCZvjeo', name:'白发魔女传', year:'2020', resolution:'3840×2160', duration:4142, channel:'优酷电影'},
        {id:'R_hRNYZB2HU', name:'九叔归来2', year:'2021', resolution:'3840×1632', duration:4992, channel:'企鹅大影院'},
        {id:'XKxxnQCtkq8', name:'伏虎武松', year:'2020', resolution:'3840×1660', duration:5786, channel:'企鹅大影院'},
        {id:'sHvQdmMf4Ls', name:'狄仁杰之夺魂梦魇', year:'2020', resolution:'3840×2160', duration:4629, channel:'优酷电影'}
    ].map(film => ({...film, source:'youtube', type:'YouTube'})),
    discs: [
        {
            id: "charade-1963-4k-uhd-rip", name: "谜中谜 Charade", year: "1963",
            type: "4K 蓝光 Remux", audio: "LPCM 24 位", resolution: "3840×2160",
            file: "Charade (1963) [4K Rip].mkv",
            size: 81284651124, duration: 6816.64, hevc: true
        },
        {
            id: "the-general-1926-remux-2160p-dts-hd-ma-51-hevc", name: "将军号 The General", year: "1926",
            type: "4K 蓝光 Remux", audio: "DTS-HD MA 5.1 24 位", resolution: "3840×2160",
            file: "The General (1926) - [REMUX-2160P][DTS-HD MA 5.1][HEVC].mkv",
            size: 37655440424, duration: 4795.49, hevc: true
        },
        {
            id: "submarine-1928-remux-2160-p-flac-2.0-hevc-vhs", name: "潜艇 Submarine", year: "1928",
            type: "4K 蓝光 Remux", audio: "FLAC 16 位", resolution: "3840×2160",
            file: "Submarine (1928) - [REMUX-2160P][FLAC 2.0][HEVC]-VHS.mkv",
            size: 50519511048, duration: 5460.46, hevc: true
        },
        {
            id: "the-cabinet-of-dr-caligari-1920-bluray-2160p-dts-hd-ma-2.0-x265-gazprom", name: "卡里加里博士的小屋 The Cabinet of Dr. Caligari", year: "1920",
            type: "4K 蓝光转制", audio: "DTS-HD MA 24 位", resolution: "3840×2160",
            file: "The Cabinet of Dr. Caligari (1920) - [BLURAY-2160P][DTS-HD MA 2.0][X265]-GAZPROM.mkv",
            size: 40455067502, duration: 4623.09, hevc: true
        },
        {
            id: "scarlet-street-1945-4-k-uhd-rip", name: "红色街道 Scarlet Street", year: "1945",
            type: "4K 蓝光转制", audio: "FLAC 16 位", resolution: "3840×2160",
            file: "Scarlet Street (1945) {edition-Digital}.mkv",
            size: 71901913556, duration: 6106.49, hevc: true
        },
        {
            id: "notld-4k-uhd-remux", name: "活死人之夜 Night of the Living Dead", year: "1968",
            type: "4K 蓝光 Remux", audio: "FLAC 24 位", resolution: "3840×2160",
            file: "Night.of.the.Living.Dead.1968 4K.mkv",
            size: 58441101435, duration: 5801.59, hevc: true
        },
        {
            id: "his-girl-friday-1940-4-k-uhd-rip", name: "女友礼拜五 His Girl Friday", year: "1940",
            type: "4K 蓝光转制", audio: "FLAC 24 位", resolution: "3840×2160",
            file: "His Girl Friday (1940) 4K UHD rip.mkv",
            size: 54224323449, duration: 5517.51, hevc: true
        },
        {
            id: "the-scarlet-lady-1928-bluray-2160p-dts-hd-ma-2.0-h265-gazprom", name: "红衣女郎 The Scarlet Lady", year: "1928",
            type: "4K 蓝光转制", audio: "DTS-HD MA 16 位", resolution: "3840×2160",
            file: "The Scarlet Lady (1928) - [BLURAY-2160P][DTS-HD MA 2.0][H265]-GAZPROM.mkv",
            size: 27122338181, duration: 4331.33, hevc: true
        },
        {
            id: "the-general-1926-remux-1080p-dts-hd-ma-51-x264", name: "将军号 The General", year: "1926",
            type: "蓝光 Remux", audio: "DTS-HD MA 5.1 24 位", resolution: "1920×1080",
            file: "The General (1926) - [REMUX-1080P][DTS-HD MA 5.1][X264].mkv",
            size: 24059747548, duration: 4785.66, recoveryPoints: true
        },
        {
            id: "the-bat-1926-remux-1080p-flac-2.0-avc", name: "蝙蝠 The Bat", year: "1926",
            type: "蓝光 Remux", audio: "FLAC 16 位", resolution: "1920×1080",
            file: "The Bat (1926) - [REMUX-1080P][FLAC 2.0][AVC].mkv",
            size: 17332564417, duration: 5359.31
        },
        {
            id: "faust-1926-remux-1080p-flac-2.0-x264", name: "浮士德 Faust", year: "1926",
            type: "蓝光 Remux", audio: "FLAC 16 位", resolution: "1920×1080",
            file: "Faust (1926) - [REMUX-1080P][FLAC 2.0][X264].mkv",
            size: 26642583538, duration: 6440.15, recoveryPoints: true
        },
        {
            id: "dr-mabuse-the-gambler-1922-remux-1080p-pcm-2.0-x264", name: "玩家马布斯博士 Dr. Mabuse the Gambler", year: "1922",
            type: "蓝光 Remux", audio: "LPCM 24 位", resolution: "1920×1080",
            file: "Dr. Mabuse the Gambler (1922) - [REMUX-1080P][PCM 2.0][X264].mkv",
            size: 75393622061, duration: 16250.71, recoveryPoints: true
        },
        {
            id: "the-big-combo-pnm", name: "大爵士乐队 The Big Combo", year: "1955",
            type: "蓝光转制", audio: "LPCM 24 位", resolution: "1920×1080",
            file: "The.Big.Combo.1955.INTERNAL.1080p.BluRay.X264-AMIABLE.mkv",
            size: 14942905821, duration: 5250.45
        },
        {
            id: "one-eyed.-jacks.-1961.-remastered.-1080p.-blu-ray.x-264-depth", name: "独眼龙 One-Eyed Jacks", year: "1961",
            type: "蓝光转制", audio: "FLAC 24 位", resolution: "1920×1040",
            file: "One-Eyed.Jacks.1961.REMASTERED.1080p.BluRay.x264-DEPTH.mkv",
            size: 14081868177, duration: 8483.52
        },
        {
            id: "the.-outlaw.-1943.1080p.-blu-ray.x-264-sadpanda", name: "不法之徒 The Outlaw", year: "1943",
            type: "蓝光转制", audio: "FLAC 16 位", resolution: "1440×1080",
            file: "The.Outlaw.1943.1080p.BluRay.x264-SADPANDA.mkv",
            size: 8209392197, duration: 6953.22
        },
        {
            id: "carnival-of-souls-pnm", name: "狂欢节惊魂 Carnival of Souls", year: "1962",
            type: "蓝光转制", audio: "FLAC 24 位", resolution: "1488×1080",
            file: "Carnival.of.Souls.1962.1080p.BluRay.X264-AMIABLE.mkv",
            size: 8214647189, duration: 4694.11
        },
        {
            id: "the-last-man-on-earth-hd-bluray-remux", name: "地球上最后一个人 The Last Man on Earth", year: "1964",
            type: "蓝光 Remux", audio: "DTS-HD MA 16 位", resolution: "1920×1080",
            file: "The Last Man On Earth-002.mkv",
            size: 26639429827, duration: 5205.83
        },
        {
            id: "the-circus-1928-remastered-bluray-1080p-flac-1.0-x264-sinners", name: "马戏团 The Circus", year: "1928",
            type: "蓝光转制", audio: "FLAC 24 位", resolution: "1440×1080",
            file: "The Circus (1928) - [REMASTERED][BLURAY-1080P][FLAC 1.0][X264]-SINNERS.mkv",
            size: 7041048910, duration: 4363.53
        },
        {
            id: "the-last-laugh-1924-bluray-1080p-flac-2.0-x264-usury", name: "最卑贱的人 The Last Laugh", year: "1924",
            type: "蓝光转制", audio: "FLAC 24 位", resolution: "1440×1080",
            file: "The Last Laugh (1924) - [BLURAY-1080P][FLAC 2.0][X264]-USURY.mkv",
            size: 8217214261, duration: 5414.05
        },
        {
            id: "l-argent-1928-remux-1080-p-flac-2.0-avc-ptp", name: "金钱 L’Argent", year: "1928",
            type: "蓝光 Remux", audio: "FLAC 16 位", resolution: "1920×1080",
            file: "L'Argent (1928) - [REMUX-1080P][FLAC 2.0][AVC]-PTP.mkv",
            size: 26163710007, duration: 9042.96
        },
    ],
    // 按浏览器解码尺寸标注版本，时长单位为秒。
    features: [
        ["charade-1963-4k","谜中谜 Charade","1963","3840×2160",6817,"数字版","Charade (1963) 4K.mp4",80344256588],
        ["gods-little-acre","上帝小园地 God’s Little Acre","1958","3840×2160",7050,"数字版","Gods little Acre.mp4",39998312041],
        ["the-big-trail-1930-wide","大追踪 The Big Trail","1930","3840×1832",7304,"宽银幕","The Big Trail 1930 wide.mp4",41437757759],
        ["a-bucket-of-blood_202607","一桶血 A Bucket of Blood","1959","3840×2048",3931,"数字增强","A Bucket of Blood.mp4",22300038947],
        ["vampire_bat_50fps_4k","吸血蝙蝠 The Vampire Bat","1933","4551×2560",3759,"上色升频","vampire_bat_50fps_4k.mp4",2287042603],
        ["detour_1945","绕道 Detour","1945","3840×2787",4145,"上色升频","detour_4k.mp4",2443038851],
        ["the-bat-4k","蝙蝠 The Bat","1959","4735×2560",4803,"上色升频","TheBat_4k.mp4",2828079622],
        ["front-page-4k","犯罪的都市 The Front Page","1931","4551×2560",6044,"上色升频","Front_Page_4K.mp4",3606117544],
        ["metropolis-1927-4-k-u-rnemls-bwry","大都会 Metropolis","1927","3600×2160",8696,"数字版","Metropolis (1927) 4K [uRNEmlsBWRY].mp4",9896607316],
        ["the-snow-queen_202611","冰雪女王 The Snow Queen","1957","2880×2160",3968,"英语配音 · 数字增强","The Snow Queen.mp4",22500284868],
        ["murder-1930_202603","谋杀 Murder!","1930","2800×2160",6111,"数字版","Murder 1930.mp4",34667442730],
        ["the-chase_202609","追逐 The Chase","1946","3040×2160",5092,"数字版","The Chase.mp4",28889769518],
        ["captain-kidd_202610","海盗船长 Captain Kidd","1945","2880×2160",5257,"数字版","Captain Kidd.mp4",29826133039],
        ["go-for-broke-1951_202607","全力以赴 Go for Broke!","1951","2868×2160",5451,"数字版","Go For Broke 1951.mp4",30925268329],
        ["the-flying-deuces","飞天两条友 The Flying Deuces","1939","2880×2160",4099,"数字增强","The Flying Deuces.mp4",23284306778],
        ["cimarron_202602","壮志千秋 Cimarron","1931","2592×2160",7414,"数字增强","Cimarron.mp4",42063363367],
        ["the-blue-angel-1930_202602","蓝天使 The Blue Angel","1930","2568×2160",6267,"数字版","the blue angel 1930.mp4",35553536107],
        ["the-divorcee","弃妇怨 The Divorcee","1930","2952×2160",4918,"数字增强","the divorcee.mp4",27902255938],
        ["Moracco","摩洛哥 Morocco","1930","2576×2160",5499,"数字增强","Moracco.mp4",31198460611],
        ["rain_20260526","雨 Rain","1932","2960×2160",5626,"数字版","Rain.mp4",31917480298],
        ["of-human-bondage_202605","人生的枷锁 Of Human Bondage","1934","2880×2160",4965,"数字版","Of Human Bondage.mp4",28163733538],
        ["anna-christie_202602","安娜·克里斯蒂 Anna Christie","1930","2592×2160",5369,"数字增强","Anna Christie.mp4",30460331070],
        ["soup-to-nuts","从汤到坚果 Soup to Nuts","1930","2614×2160",4204,"数字版","Soup to Nuts.mp4",23860067697],
        ["our-town_202608","我们的小镇 Our Town","1940","2880×2160",5373,"数字版","Our Town.mp4",30487849159],
        ["made-for-eachother","天生一对 Made for Each Other","1939","2952×2160",5570,"数字版","Made for Eachother.mp4",31598678589],
        ["the-emperor-jones_202609","琼斯皇 The Emperor Jones","1933","2960×2160",4520,"数字版","The Emperor Jones .mp4",25641866509],
        ["the-animal-kingdom_202611","动物王国 The Animal Kingdom","1932","2880×2160",5091,"数字版","The Animal Kingdom.mp4",28881599586],
        ["kansas.-city.-confidential.-1952.1080p.-blu-ray.-h-264.-aac-rarbg","堪萨斯城机密 Kansas City Confidential","1952","1436×1080",5950,"蓝光转制","Kansas.City.Confidential.1952.1080p.BluRay.H264.AAC-RARBG.mp4",2030763209],
        ["the-lost-world-1925-1080p-blu-ray-x-264","失落的世界 The Lost World","1925","1408×1056",6254,"蓝光转制","The.Lost.World.1925.1080p.BluRay.x264-[YTS.AM].mp4",1772879132],
        ["the-passion-of-joan-of-arc-1928-remastered-bluray-1080p-aac-5.1-x265-rarbg","圣女贞德蒙难记 The Passion of Joan of Arc","1928","1440×1080",4893,"蓝光转制","The Passion of Joan of Arc (1928) - [REMASTERED][BLURAY-1080P][AAC 5.1][X265]-RARBG.mp4",1364793684],
        ["a.-farewell.to.-arms.-1932.1080p.-blu-ray.-h-264.-aac-rarbg","永别了，武器 A Farewell to Arms","1932","1440×1080",5331,"蓝光转制","A.Farewell.to.Arms.1932.1080p.BluRay.H264.AAC-RARBG.mp4",1818819926],
        ["bird.-of.-paradise.-1932.1080p.-blu-ray.-h-264.-aac-rarbg","天堂鸟 Bird of Paradise","1932","1440×1080",4962,"蓝光转制","Bird.Of.Paradise.1932.1080p.BluRay.H264.AAC-RARBG.mp4",1693353967],
        ["the.-southerner.-1945.1080p.-blu-ray.x-264.-vppv","南方人 The Southerner","1945","1462×1080",5551,"蓝光转制","The.Southerner.1945.1080p.BluRay.x264.VPPV.mp4",2218438797],
        ["the.-wasp.-woman.-1959.-theatrical.-cut.-1080p.-blu-ray.-h-264.-aac-rarbg","黄蜂女 The Wasp Woman","1959","1920×1040",3668,"蓝光转制","The.Wasp.Woman.1959.THEATRICAL.CUT.1080p.BluRay.H264.AAC-RARBG.mp4",1252003638],
        ["the_lady_refuses_1931_1080p_bluray","淑女拒绝 The Lady Refuses","1931","1420×1080",4297,"蓝光转制","the_lady_refuses_1931_1080p_bluray.mp4",1469306800],
        ["the-silver-horde-pnm","银色鱼群 The Silver Horde","1930","1420×1080",4518,"蓝光转制","The.Silver.Horde.1930.1080p.BluRay.H264.AAC-RARBG.mp4",1542160582],
        ["bowery.-at.-midnight.-1942.1080p.-blu-ray.-h-264.-aac-rarbg","午夜鲍厄里 Bowery at Midnight","1942","1556×1080",3723,"蓝光转制","Bowery.At.Midnight.1942.1080p.BluRay.H264.AAC-RARBG.mp4",1270137984],
        ["sin-takes-a-holiday-pnm","罪恶假期 Sin Takes a Holiday","1930","1400×1080",4863,"蓝光转制","Sin.Takes.a.Holiday.1930.1080p.BluRay.H264.AAC-RARBG.mp4",1660389876],
        ["of.-human.-bondage.-1934.1080p.-blu-ray.-h-264.-aac-rarbg","人生的枷锁 Of Human Bondage","1934","1440×1080",4988,"蓝光转制","Of.Human.Bondage.1934.1080p.BluRay.H264.AAC-RARBG.mp4",1701607732],
        ["the-chase-pnm","追逐 The Chase","1946","1520×1080",5152,"蓝光转制","The.Chase.1946.1080p.BluRay.H264.AAC-RARBG.mp4",1757867181],
    ].map(([id, name, year, resolution, duration, type, file, size]) =>
        ({id, name, year, resolution, duration, type, file, size}))
};
