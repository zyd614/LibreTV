// 公开馆藏适配器。目录开放程度和单个作品权利状态以馆方元数据为准。
const QualitySources = (() => {
    const ARCHIVE = 'https://archive.org';
    const LOC = 'https://www.loc.gov';
    const allowedRights = /(public[ -]?domain|creative[ -]?commons|creativecommons|cc[- ]?by|cc0|free to use|no known copyright|government work|版权已过期|公版|公共领域|自由许可)/i;
    const playable = /\.(?:mp4|m4v|webm)(?:$|[?#])/i;
    const clean = (value, max = 400) => String(value ?? '').replace(/[<>"'\\\r\n\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
    const textValues = value => Array.isArray(value) ? value.map(textValues).filter(Boolean).join(' · ') : typeof value === 'string' || typeof value === 'number' ? String(value) : '';
    const rightsText = doc => [doc?.rights, doc?.rights_advisory, doc?.rights_statement, doc?.licenseurl].map(textValues).filter(Boolean).join(' ');
    const image = id => ARCHIVE + '/services/img/' + encodeURIComponent(id);
    const proxied = async url => window.ProxyAuth?.proxifyUrl ? window.ProxyAuth.proxifyUrl(url) : url;

    const NIGHT = 'Night.Of.The.Living.Dead_1080p';
    const SINTEL = '0eb052d0-fd51-43e6-aa33-ecdbf77a5d40';
    const STEEL = '8533ea43-4271-4a57-9694-e9d0b35e1aa1';
    const BUNNY = '6402b77c-b61f-4a06-96ca-c8420a2becf4';
    const BLENDER = 'https://video.blender.org';
    // 仅给实测过的原文件启用站内转封装。详情会再次检查文件名、大小及访问状态。
    const discs = [
        {
            id: NIGHT, name:'活死人之夜 Night of the Living Dead', year:'1968',
            type:'蓝光 M2TS', audio:'DTS-HD MA 16 位', resolution:'1920×1080',
            file:'NightOfTheLivingDead.m2ts', size:17487126528, duration:5752.82, recoveryPoints:true
        },
        {
            id:'detour.-1945.1080p.-blu-ray.-remux.-avc.-lpcm.-1.0-fgt',
            name:'绕道 Detour', year:'1945', type:'蓝光 Remux', audio:'LPCM 24 位', resolution:'1920×1080',
            file:'Detour.1945.1080p.BluRay.REMUX.AVC.LPCM.1.0-FGT.mkv',
            size:18807986912, duration:4145.23, recoveryPoints:true
        },
        {
            id:'the-bat-1959-bd-mkv',
            name:'蝙蝠 The Bat', year:'1959', type:'蓝光 Remux', audio:'LPCM 16 位', resolution:'1920×1080',
            file:'The Bat (1959) {tmdb-35813} {edition-Widescreen} [Remux-1080p][PCM 2.0][h264].mkv',
            size:19539810975, duration:4797.96
        },
        {
            id:'a.-star.is.-born.-1937.-bluray.-1080p.-dts-hd-2.0.x-264-grym',
            name:'一个明星的诞生 A Star Is Born', year:'1937', type:'蓝光转制', audio:'DTS-HD MA 24 位', resolution:'1920×1080',
            file:'A.Star.is.Born.1937.Bluray.1080p.DTS-HD-2.0.x264-Grym.mkv',
            size:13198000209, duration:6694.53
        },
        {
            id:'his.-girl.-friday.-1940.1080p.i-nternal.-blu-ray.x-264-moovee-no-criterion-splash',
            name:'女友礼拜五 His Girl Friday', year:'1940', type:'蓝光转制', audio:'FLAC 24 位', resolution:'1440×1080',
            file:'His.Girl.Friday.1940.1080p.iNTERNAL.BluRay.x264-MOOVEE_no_criterion_splash.mkv',
            size:20367433424, duration:5516.6
        },
        ...FilmCatalog.discs,
    ];
    const features = [...discs, ...FilmCatalog.features];
    const is4K = film => parseInt(film.resolution, 10) >= 3840;
    const isBluRay = film => film.type.includes('蓝光');
    const runtime = film => Math.round(film.duration / 60) + ' 分钟';
    const formatInfo = film => [film.resolution, film.type, film.audio, runtime(film)].filter(Boolean).join(' · ');
    const nasaBase = 'https://assets.science.nasa.gov/content/dam/science/cds/svs/';
    const nasa = [
        ['20220-2', '贝努小行星之旅', 'a020000/a020200/a020220/Bennu4k169Letterbox_h264.mp4', '3840×2160', '6:00'],
        ['12034-1', '从地球到宇宙', 'a010000/a012000/a012034/Synthesis_NASA_data_Vis_UHD_YouTube.mp4', '3840×2160', '17:45'],
        ['12034-3', '太阳观测站的三十分钟', 'a010000/a012000/a012034/SDO_UHD_30mins_YouTube.mp4', '3840×2160', '30:24'],
        ['13537-1', '阿波罗 13 号眼中的月球', 'a010000/a013500/a013537/13537_Apollo13ViewsMoon4K_YouTube4K.mp4', '3840×2160', '2:24'],
        ['4619-1', '月球之旅', 'a000000/a004600/a004619/moontour_narrated_2160p30.mp4', '3840×2160', '4:56'],
        ['4768-6', '月相与天平动', 'a000000/a004700/a004768/MoonPhase2020_NorthUp_YouTube4k.mp4', '3840×2160', '5:03'],
        ['14381-1', '韦布空间望远镜任务', 'a010000/a014300/a014381/Mission_Overview_2023_Master_4K.mp4', '4608×2592', '3:35'],
        ['4593-4', '地出', 'a000000/a004500/a004593/G2018_Earthrise_Master.mp4', '3840×2160', '6:46'],
        ['12034-9', '格陵兰冰缘', 'a010000/a012000/a012034/Ice_Edge_UHD_YouTube.mp4', '3840×2160', '4:16'],
        ['12034-11', '拉塞尔冰川末端', 'a010000/a012000/a012034/Russell_Terminus_UHD_YouTube.mp4', '3840×2160', '8:14'],
        ['12034-12', '格陵兰史密斯营地', 'a010000/a012000/a012034/Smith_Camp_UHD_YouTube.mp4', '3840×2160', '27:45'],
    ].map(([id, name, path, resolution, length]) => ({ id, name, url:nasaBase+path, resolution, length }));

    function nasaItem(film) {
        return {
            vod_id:film.id, vod_name:film.name, vod_alias:'NASA/NASA 4K/美国航天局',
            type_name:'科普影像', vod_remarks:film.resolution + ' · ' + film.length,
            source_name:API_SITES.nasa.name, source_code:'nasa', qualityTags:['4K']
        };
    }

    function nasaDetail(id) {
        const film = nasa.find(row => row.id === id);
        if (!film) throw new Error('无效的 NASA 片目');
        const item = nasaItem(film);
        return {
            code:200, episodes:[film.url], playLabel:'播放 4K',
            detailUrl:'https://svs.gsfc.nasa.gov/' + id.split('-')[0] + '/',
            videoInfo:{title:film.name, type:item.type_name, remarks:item.vod_remarks,
                source_name:item.source_name, source_code:'nasa'}
        };
    }

    const movies = new Map([
        [SINTEL, {
            title: '辛特尔 Sintel', year: '2010', aliases: ['寻龙记','辛特尔','Sintel','蓝光短片'],
            tags: ['另有蓝光 ISO','独立 FLAC'],
            files: [
                ['蓝光原盘 ISO · 1.59 GB','durian/movies/Sintel-Bluray.iso'],
                ['无对白音乐与音效 FLAC · 74 MB','durian/movies/sintel-m%2Be-st.flac'],
                ['4K MKV 压缩包 · 4.51 GB','durian/movies/Sintel.2010.4k.mkv.zip']
            ]
        }],
        [STEEL, {
            title: '钢铁之泪 Tears of Steel', year: '2012', aliases: ['钢铁之泪','Tears of Steel'],
            tags: ['另有 4K DCP'], resolution:'3840×1714', duration:734,
            webm:'1/10/Tears_of_Steel_in_4k_-_Official_Blender_Foundation_release.webm',
            files: [
                ['4K 数字电影包 DCP · 14 GB','demo/movies/ToS/ToS_4k_DCP.zip'],
                ['立体声 AIFF · 211 MB','demo/movies/ToS/TOS_DVDSTEREOMIX.aif']
            ]
        }],
        [BUNNY, {
            title: '大雄兔 Big Buck Bunny（60 帧版）', year: '2008', aliases: ['大兔子','大雄兔','肥兔子','Big Buck Bunny','4K短片'],
            tags: ['4K · 60 帧可播'], resolution:'3840×2160', duration:635,
            files: [['4K 60 帧 MP4 压缩包 · 672 MB','demo/movies/BBB/bbb_sunflower_2160p_60fps_normal.mp4.zip']]
        }],
        ['04da454b-9893-4184-98f3-248d00625efe', {
            title:'充能 Charge', year:'2022', resolution:'3840×1608', duration:263,
            webm:'7/7a/Charge_-_Blender_Open_Movie-full_movie.webm'
        }],
        ['64222c8a-c4c7-4b3b-9850-7fb2078edcf6', {
            title:'半杯水 Glass Half', year:'2015', resolution:'3840×2160', duration:193,
            webm:'0/02/Glass_Half_-_Blender_Open_Movie-full_movie.webm'
        }],
        ['1ba07bbb-1456-4293-99a6-833fa450eda0', {
            title:'奇点 Singularity', resolution:'3840×1608', duration:391,
            webm:'f/f2/SINGULARITY_-_Blender_Open_Movie-full_movie.webm'
        }],
    ]);

    async function json(url, signal) {
        async function request(target) {
            const response = await fetch(target, { signal, headers: { Accept: 'application/json' }, credentials: 'omit' });
            if (!response.ok) throw new Error('公开馆藏请求失败: ' + response.status);
            return response.json();
        }
        try {
            // Archive 和 LOC 都开放 CORS，优先直连以避开站点代理的短超时。
            return await request(url);
        } catch (error) {
            if (signal?.aborted) throw error;
            const proxyUrl = await proxied(url);
            if (proxyUrl === url) throw error;
            return request(proxyUrl);
        }
    }

    function archiveSearchUrl(query) {
        const params = new URLSearchParams();
        const escaped = String(query).trim().replace(/([+\-&|!(){}\[\]^"~*?:\\/])/g, '\\$1');
        params.set('q', 'title:(' + escaped + ') AND mediatype:movies');
        params.set('rows', '40');
        params.set('page', '1');
        params.set('output', 'json');
        for (const field of ['identifier', 'title', 'year', 'description', 'licenseurl', 'rights', 'format']) params.append('fl[]', field);
        return ARCHIVE + '/advancedsearch.php?' + params;
    }

    function archiveItem(doc) {
        const id = clean(doc.identifier, 180);
        if (!/^[\w.-]+$/.test(id) || !allowedRights.test(rightsText(doc))) return null;
        const title = clean(doc.title || id, 180);
        const year = String(doc.year || '').match(/(?:18|19|20)\d{2}/)?.[0] || '';
        const rights = clean(rightsText(doc), 180) || '公开授权信息待核验';
        return {
            vod_id: id, vod_name: title, vod_pic: image(id), vod_year: year,
            type_name: '公开影像',
            vod_remarks: rights,
            vod_content: clean(doc.description || '', 600),
            source_name: API_SITES.archive.name, source_code: 'archive',
            qualityTags: ['公开授权', '可直接播放']
        };
    }

    function normalizeTitle(value) {
        return String(value || '').normalize('NFKC').toLowerCase().replace(/[\s·•:《》\-_.]+/g, '');
    }

    function titleMatches(title, query) {
        const normalizedTitle = normalizeTitle(title);
        const normalizedQuery = normalizeTitle(query);
        return normalizedQuery && (normalizedTitle === normalizedQuery || normalizedTitle.startsWith(normalizedQuery) || normalizedTitle.includes(normalizedQuery));
    }

    async function mapPool(items, limit, worker, signal) {
        const results = new Array(items.length);
        let nextIndex = 0;
        async function run() {
            while (nextIndex < items.length && !signal?.aborted) {
                const index = nextIndex++;
                try { results[index] = await worker(items[index]); }
                catch { results[index] = null; }
            }
        }
        await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
        return results.filter(Boolean);
    }

    function discFile(id, url) {
        const disc = discs.find(row => row.id === id);
        return disc && archiveFileUrl(id, disc.file) === url ? { ...disc, url } : null;
    }

    function originalArchiveFiles(id, files) {
        const disc = discs.find(row => row.id === id);
        if (!disc || !files?.some(f => f.source === 'original' && !f.private &&
            f.name === disc.file && Number(f.size) === disc.size)) return [];
        return [{
            label: [disc.type, disc.resolution, disc.audio, (disc.size / 1e9).toFixed(2) + ' GB'].join(' · '),
            url: archiveFileUrl(id, disc.file)
        }];
    }

    async function archiveResult(doc, signal) {
        const metadata = await json(ARCHIVE + '/metadata/' + encodeURIComponent(doc.identifier), signal);
        const item = archiveItem({ ...metadata?.metadata, identifier: doc.identifier });
        const file = item && chooseArchiveFile(metadata?.files);
        if (!file) return null;
        const format = /\.webm$/i.test(file.name) ? 'WebM' : 'MP4';
        item.qualityTags = ['公开授权', format + ' 可播'];
        const disc = discs.find(row => row.id === doc.identifier);
        if (disc) {
            item.vod_name = disc.name;
            item.vod_year = disc.year;
            item.vod_alias = disc.name.split(' ')[0];
            item.vod_remarks = disc.year + ' · 兼容版 ' + format;
            if (originalArchiveFiles(doc.identifier, metadata.files).length) {
                item.vod_alias += '/' + filmTerms(disc).join('/');
                item.qualityTags.push(disc.type, disc.audio);
            }
        }
        return item;
    }

    function filmTerms(film) {
        const terms = [];
        if (film.source === 'youtube') terms.push('YouTube');
        if (is4K(film)) terms.push('4K','4K电影','4K超高清','超高清');
        if (film.resolution.endsWith('×2160')) terms.push('2160p');
        if (isBluRay(film)) terms.push('蓝光','蓝光电影');
        if (film.audio) terms.push('蓝光无损','无损','无损音轨');
        if (film.audio && !film.type.includes('转制')) terms.push('蓝光原盘');
        if (film.hevc) terms.push('4K蓝光','蓝光4K','UHD');
        return terms;
    }

    function filmItem(film) {
        return {
            vod_id:film.id, vod_name:film.name, vod_year:film.year, vod_pic:image(film.id),
            vod_alias:filmTerms(film).join('/'), vod_remarks:formatInfo(film), type_name:'电影',
            source_name:API_SITES.archive.name, source_code:'archive',
            qualityTags:[film.resolution, film.type, film.audio].filter(Boolean)
        };
    }

    function youtubeFilm(id) {
        return FilmCatalog.youtube.find(film => film.id === id);
    }

    function youtubeSearch(query) {
        const keyword = normalizeTitle(query);
        return FilmCatalog.youtube.filter(film => titleMatches(film.name, keyword) ||
            filmTerms(film).some(term => normalizeTitle(term) === keyword)).map(film => ({
            vod_id:film.id, vod_name:film.name, vod_year:film.year, type_name:'电影',
            vod_alias:filmTerms(film).join('/'), vod_remarks:film.channel + ' · ' + runtime(film),
            source_name:API_SITES.youtube.name, source_code:'youtube',
            qualityTags:[film.resolution,'站内嵌入']
        }));
    }

    async function archiveSearch(query, signal) {
        const keyword = normalizeTitle(query);
        // 浏览片库时使用本地片目，避免搜索一次就并发读取几十份馆藏详情。
        const indexed = features.filter(film => titleMatches(film.name,keyword) ||
            filmTerms(film).some(term => normalizeTitle(term) === keyword));
        if (indexed.length) return indexed.map(filmItem);
        const data = await json(archiveSearchUrl(query), signal);
        const docs = (data?.response?.docs || []).filter(doc => /^[\w-][\w.-]*$/.test(doc.identifier) && titleMatches(doc.title, query))
            .sort((a,b) => a.title.length - b.title.length).slice(0, 12);
        // 详情元数据能确认授权字段和 MP4/WebM 文件是否实际存在，避免列表出现只能下载 MKV 的条目。
        return mapPool(docs, 4, doc => archiveResult(doc, signal), signal);
    }

    function locIdentifier(value) {
        const input = String(value || '');
        if (/^[\w-][\w.-]*$/.test(input)) return input;
        try {
            const match = new URL(input, LOC).pathname.match(/\/item\/([\w.-]+)\/?$/i);
            return match?.[1] || '';
        } catch {
            return '';
        }
    }

    // 常用片名和中文别名可离线匹配。播放前仍请求馆方详情，核实访问限制和当前文件。
    const locTitles = [
        ['2023600647','Facts about film','1948','电影知识'],
        ['00694432','San Francisco disaster','1906','旧金山大地震'],
        ['00694408','A trip down Market Street before the fire','1906','大火前的市场街'],
        ['2024600509','Verbena trágica','1938',''],
        ['2001642607','A better New York','1937','更好的纽约'],
        ['2017604961','Madison Square, New York','1902','纽约麦迪逊广场']
    ];

    function locSearchUrl(query) {
        const params = new URLSearchParams({ fo: 'json', at: 'results', q: String(query).trim(), c: '20' });
        return LOC + '/collections/national-screening-room/?' + params;
    }

    function locItem(doc) {
        const id = locIdentifier(doc.id || doc.url);
        if (!id || doc.access_restricted === true || String(doc.access_restricted).toLowerCase() === 'true') return null;
        const title = clean(doc.title || id, 180);
        const year = String(doc.date || doc.created || '').match(/(?:18|19|20)\d{2}/)?.[0] || '';
        const rights = clean(rightsText(doc), 180);
        const picture = typeof doc.image === 'string' ? doc.image : Array.isArray(doc.image_url) ? doc.image_url[0] : '';
        return {
            vod_id: id, vod_name: title, vod_pic: picture, vod_year: year,
            type_name: '国会图书馆影像',
            vod_remarks: rights ? '馆藏说明 · ' + rights : '美国国会图书馆在线馆藏 · 权利说明见详情',
            vod_content: clean(doc.description || doc.abstract || '', 600),
            source_name: API_SITES.loc.name, source_code: 'loc',
            qualityTags: ['官方馆藏', '在线影像']
        };
    }

    function collectLocVideoFiles(value) {
        const found = [];
        const seenObjects = new Set();
        function visit(node, depth = 0, parentRestricted = false) {
            if (!node || depth > 9) return;
            if (Array.isArray(node)) {
                node.forEach(child => visit(child, depth + 1, parentRestricted));
                return;
            }
            if (typeof node !== 'object' || seenObjects.has(node)) return;
            seenObjects.add(node);
            const restricted = parentRestricted || node.download_restricted === true || node.rights_restricted === true;
            const mime = String(node.mimetype || node.mime_type || node.content_type || '').toLowerCase();
            for (const key of ['download', 'url', 'href', 'file_url', 'filename', 'video', 'video_stream', 'stream']) {
                const raw = node[key];
                if (restricted || typeof raw !== 'string' || !/^https?:\/\//i.test(raw)) continue;
                try {
                    const candidate = new URL(raw);
                    const hostAllowed = candidate.protocol === 'https:' && (candidate.hostname === 'loc.gov' || candidate.hostname.endsWith('.loc.gov'));
                    const pathPlayable = playable.test(candidate.pathname) || /^(?:video\/mp4|video\/webm)$/.test(mime);
                    if (hostAllowed && pathPlayable) found.push({ url: candidate.href, size: Number(node.size || node.filesize || 0), mime });
                } catch {}
            }
            for (const child of Object.values(node)) visit(child, depth + 1, restricted);
        }
        visit(value);
        const unique = [...new Map(found.map(file => [file.url, file])).values()];
        const isMp4 = file => /mp4/i.test(file.mime) || /\.mp4(?:$|[?#])/i.test(file.url);
        unique.sort((a, b) => Number(isMp4(b)) - Number(isMp4(a)) || b.size - a.size);
        return unique;
    }

    function archiveFileUrl(identifier, name) {
        return ARCHIVE + '/download/' + encodeURIComponent(identifier) + '/' + String(name).split('/').map(encodeURIComponent).join('/');
    }

    function chooseArchiveFile(files) {
        const candidates = (files || []).filter(file => !file.private && playable.test(file.name || '') && !/(sample|trailer|thumb|_small)\b/i.test(file.name || ''));
        candidates.sort((a, b) => Number(/\.mp4$/i.test(b.name || '')) - Number(/\.mp4$/i.test(a.name || '')) || Number(b.size || 0) - Number(a.size || 0));
        return candidates[0];
    }

    function featureDetail(film, data) {
        const files = data.files || [];
        const original = files.find(f => f.name === film.file && f.source === 'original' &&
            Number(f.size) === film.size && !f.private);
        if (!original) throw new Error('该版本已从馆藏移除或文件已变更，请选择其他版本');
        const canonical = archiveFileUrl(film.id, original.name);
        const trusted = /^(?:ia|dn)\d+\.us\.archive\.org$/.test(data.server) &&
            /^\/\d+\/items\/[\w.-]+$/.test(data.dir) && data.dir.endsWith('/' + film.id);
        const url = trusted ? 'https://' + data.server + data.dir + '/' + encodeURIComponent(original.name) : canonical;
        // 只把相同正片的低分辨率副本列为兼容版，不能选中同一条目里的预告片。
        const fallback = files.find(f => !f.private && f.name === original.name.replace(/\.mp4$/i, '.ia.mp4') &&
            Number(f.height) <= 1080 && Math.abs(Number(f.length) - film.duration) < 10);
        const label = '播放 ' + film.resolution;
        return {
            code:200, episodes:[fallback ? archiveFileUrl(film.id, fallback.name) : url],
            alternate: fallback ? {label, url} : undefined, playLabel:label,
            detailUrl:ARCHIVE + '/details/' + encodeURIComponent(film.id),
            videoInfo:{
                title:film.name, cover:image(film.id), type:'电影', year:film.year,
                remarks:formatInfo(film), desc:clean(String(data.metadata.description || '').replace(/<[^>]*>/g,' '), 460),
                source_name:API_SITES.archive.name, source_code:'archive'
            }
        };
    }

    async function archiveDetail(identifier, signal) {
        if (!/^[\w-][\w.-]*$/.test(identifier)) throw new Error('无效的 Internet Archive 编号');
        const data = await json(ARCHIVE + '/metadata/' + encodeURIComponent(identifier), signal);
        const meta = data?.metadata || {};
        if (!allowedRights.test(rightsText(meta))) throw new Error('该条目没有明确的公开授权信息');
        const feature = FilmCatalog.features.find(film => film.id === identifier);
        if (feature) return featureDetail(feature, data);
        const file = chooseArchiveFile(data?.files);
        if (!file) throw new Error('该条目没有浏览器可直接播放的 MP4/WebM 文件');
        const title = clean(meta.title || identifier, 180);
        const year = String(meta.year || '').match(/(?:18|19|20)\d{2}/)?.[0] || '';
        const size = Number(file.size || 0);
        const tags = ['公开授权', /\.webm$/i.test(file.name) ? 'WebM 可播' : 'MP4 可播'];
        if (size >= 2 * 1024 * 1024 * 1024) tags.push('大文件');
        const originals = originalArchiveFiles(identifier, data.files);
        const disc = discFile(identifier, originals[0]?.url);
        const description = String(meta.description || '').replace(/<[^>]*>/g, ' ');
        return {
            code: 200, episodes: [archiveFileUrl(identifier, file.name)],
            detailUrl: ARCHIVE + '/details/' + encodeURIComponent(identifier),
            originals,
            videoInfo: {
                title: disc?.name || title, cover: image(identifier), desc: clean(description, 1200),
                type: disc?.type || '公开影像', year: disc?.year || year, area: clean(meta.country || '', 120),
                remarks: disc ? formatInfo(disc) :
                    (clean(rightsText(meta), 180) || '公开授权') + ' · ' + clean(file.format || '', 100),
                quality_tags: tags, source_name: API_SITES.archive.name, source_code: 'archive'
            }
        };
    }

    async function locDetail(identifier, signal) {
        const id = locIdentifier(identifier);
        if (!id) throw new Error('无效的国会图书馆馆藏编号');
        const itemUrl = LOC + '/item/' + encodeURIComponent(id) + '/';
        const data = await json(itemUrl + '?fo=json&at=item,resources', signal);
        const item = data?.item || data;
        if (String(item?.access_restricted).toLowerCase() === 'true') throw new Error('该馆藏目前不可在线访问');
        const file = collectLocVideoFiles(data?.resources)[0];
        if (!file) throw new Error('该馆藏没有可直接播放的 MP4/WebM 文件');
        const rights = clean(rightsText(item), 180);
        return {
            code: 200, episodes: [file.url], detailUrl: itemUrl,
            videoInfo: {
                title: clean(item.title || id, 180), cover: typeof item.image === 'string' ? item.image : '',
                desc: clean(item.description || item.abstract || '', 1200),
                type: '国会图书馆影像', year: String(item.date || '').match(/(?:18|19|20)\d{2}/)?.[0] || '',
                area: '美国国会图书馆', remarks: rights || '馆藏权利说明请查看原始详情页',
                quality_tags: ['官方馆藏', '在线 MP4/WebM'], source_name: API_SITES.loc.name, source_code: 'loc'
            }
        };
    }

    function blenderItem(doc) {
        const movie = movies.get(doc.uuid);
        return {
            vod_id: doc.uuid, vod_name: movie?.title || clean(doc.name, 180),
            vod_alias: [...(movie?.aliases || []), 'Blender', ...(movie?.webm ? ['4K短片'] : [])].join('/'),
            vod_pic: BLENDER + '/lazy-static/thumbnails/' + doc.uuid + '.jpg',
            vod_year: movie?.year || '', type_name: '开放电影',
            vod_remarks: movie ? '在线播放版与原始文件分开提供' : 'Blender 开放电影频道',
            vod_content: clean(doc.description || '', 600),
            source_name: API_SITES.blender.name, source_code: 'blender',
            qualityTags: movie?.webm ? [movie.resolution, '短片'] : movie?.tags || []
        };
    }

    let blenderCatalog;
    async function blenderSearch(query, signal) {
        // 内置中文片名与原始文件索引，英文目录从制片方更新。
        const keyword = normalizeTitle(query);
        if (['4k','4k电影','4k超高清','超高清','2160p','uhd'].includes(keyword)) return [];
        const indexed = [...movies.keys()].map(uuid => blenderItem({ uuid }));
        const matches = item => titleMatches(item.vod_name, query) ||
            item.vod_alias.split('/').some(alias => normalizeTitle(alias) === keyword);
        if (keyword !== 'blender' && indexed.some(matches)) return indexed.filter(matches);
        if (/[\u3400-\u9fff]/.test(keyword)) return [];
        if (!blenderCatalog) {
            const data = await json(API_SITES.blender.api, signal);
            blenderCatalog = data.data.filter(doc => /^[\da-f-]{36}$/i.test(doc.uuid) && doc.name &&
                doc.channel?.name === 'blender_open_movies' && !doc.nsfw).map(blenderItem);
        }
        return blenderCatalog.filter(matches);
    }

    async function blenderDetail(id, signal) {
        if (!/^[\da-f-]{36}$/i.test(id)) throw new Error('无效的影片编号');
        const doc = await json(BLENDER + '/api/v1/videos/' + id, signal);
        if (doc.uuid !== id || doc.channel?.name !== 'blender_open_movies' || doc.nsfw) throw new Error('影片不在开放电影频道');
        const files = (doc.files || []).filter(f => /^https:\/\/video\.blender\.org\/object-storage\/web_videos\/[\w.-]+\.mp4$/i.test(f.fileUrl));
        const file = files.sort((a,b) => b.height - a.height || b.size - a.size)[0];
        if (!file) throw new Error('暂无可在线播放的 MP4');
        const item = blenderItem(doc);
        const originals = (movies.get(id)?.files || []).map(([label, path]) => ({ label, url: 'https://download.blender.org/' + path }));
        const movie = movies.get(id);
        const alternate = id === BUNNY ? {
            label:'播放 4K · 60 帧', url:'https://archive.org/download/big-buck-bunny-4k-60fps/BigBuckBunny4k60fps.mp4'
        } : movie?.webm ? {
            label:'播放 ' + movie.resolution, url:'https://upload.wikimedia.org/wikipedia/commons/' + movie.webm
        } : undefined;
        return {
            code: 200, episodes: [file.fileUrl], originals,
            alternate,
            detailUrl: BLENDER + '/videos/watch/' + id,
            videoInfo: {
                title: item.vod_name, cover: item.vod_pic, desc: item.vod_content,
                type: item.type_name, year: item.vod_year, source_name: item.source_name, source_code: 'blender',
                remarks: (alternate ? movie.resolution + ' · ' + runtime(movie) + '，兼容版 MP4' : '在线播放 MP4') +
                    (file.width && file.height ? ' · ' + file.width + '×' + file.height : '')
            }
        };
    }

    async function search(sourceCode, query, { signal } = {}) {
        if (sourceCode === 'youtube') return youtubeSearch(query);
        if (sourceCode === 'nasa') {
            const keyword = normalizeTitle(query);
            return nasa.map(nasaItem).filter(item => titleMatches(item.vod_name, query) ||
                item.vod_alias.split('/').some(alias => normalizeTitle(alias) === keyword));
        }
        if (sourceCode === 'blender') return blenderSearch(query, signal);
        if (sourceCode === 'archive') return archiveSearch(query, signal);
        if (sourceCode === 'loc') {
            const keyword = normalizeTitle(query);
            const local = locTitles.filter(([,title,,alias]) => keyword &&
                (keyword === '国家放映室' || normalizeTitle(title) === keyword || normalizeTitle(alias) === keyword));
            if (local.length) return local.map(([id,title,date,alias]) => ({
                ...locItem({ id, title, date }), vod_alias: [alias,'国家放映室'].filter(Boolean).join('/')
            }));
            const data = await json(locSearchUrl(query), signal);
            return (data?.results || []).map(locItem).filter(item => item && titleMatches(item.vod_name, query));
        }
        return [];
    }

    async function detail(sourceCode, identifier, signal) {
        if (sourceCode === 'youtube') {
            const film = youtubeFilm(identifier);
            if (!film) throw new Error('影片不在精选片库中');
            // 嵌入页不能交给原生视频播放器或直链画质探测器。
            return {code:200, episodes:[], embed:film, videoInfo:{
                title:film.name, year:film.year, type:'电影', remarks:formatInfo(film),
                source_name:API_SITES.youtube.name, source_code:'youtube'
            }};
        }
        if (sourceCode === 'nasa') return nasaDetail(identifier);
        if (sourceCode === 'blender') return blenderDetail(identifier, signal);
        if (sourceCode === 'archive') return archiveDetail(identifier, signal);
        if (sourceCode === 'loc') return locDetail(identifier, signal);
        throw new Error('未知的公开馆藏来源');
    }

    function originals() {
        const catalog = [];
        const longFilms = [...FilmCatalog.youtube, ...features];
        for (const group of ['全部','4K','蓝光','2160p']) {
            const titles = new Map();
            for (const film of longFilms) {
                const match = group === '全部' || (group === '4K' && is4K(film)) ||
                    (group === '蓝光' && isBluRay(film)) ||
                    (group === '2160p' && !is4K(film) && film.resolution.endsWith('×2160'));
                if (!match) continue;
                const key = film.name + ' ' + film.year;
                const row = {group, source:film.source || 'archive', id:film.id, name:film.name, year:film.year,
                    files:formatInfo(film), terms:filmTerms(film), lossless:Boolean(film.audio), variants:[]};
                if (titles.has(key)) titles.get(key).variants.push(row);
                else titles.set(key,row);
            }
            catalog.push(...titles.values());
        }
        return [...catalog,
            ...[...movies].filter(([,movie]) => movie.resolution).map(([id,movie]) => ({
                group:'短片', source:'blender', id, name:movie.title, year:movie.year,
                files:movie.resolution + ' · ' + runtime(movie)
            })),
            ...[SINTEL,STEEL].map(id => ({group:'原始文件', source:'blender', id, name:movies.get(id).title,
                files:movies.get(id).tags.join(' · ').replace('另有','')}))
        ];
    }
    return { search, detail, originals, discFile, youtubeFilm, collectLocVideoFiles };
})();
window.QualitySources = QualitySources;
