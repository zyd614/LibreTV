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

    const BLENDER = 'https://video.blender.org';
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

    // 旧播放记录可以直接给出馆藏文件。只识别规范地址，播放时再核对公开元数据。
    function discFile(id, url) {
        if (!/^[\w-][\w.-]*$/.test(id || '') || typeof url!=='string') return null;
        const prefix=ARCHIVE+'/download/'+id+'/';
        if (!url.startsWith(prefix)) return null;
        try {
            const file=decodeURIComponent(url.slice(prefix.length));
            if (!/^[^/\\?#]+\.(m2ts|mkv)$/i.test(file) || archiveFileUrl(id,file)!==url) return null;
            return {id,file,url};
        } catch { return null; }
    }

    async function discMetadata(disc,signal) {
        const data=await json(ARCHIVE+'/metadata/'+encodeURIComponent(disc.id),signal);
        if (!allowedRights.test(rightsText(data?.metadata))) throw Error('未找到公开授权信息');
        const file=data.files?.find(f=>f.name===disc.file && f.source==='original' && !f.private);
        const duration=Number(file?.length),size=Number(file?.size);
        if (!Number.isSafeInteger(size) || size<=0 || !Number.isFinite(duration) || duration<=0) {
            throw Error('原文件信息不完整');
        }
        return {size,duration,recoveryPoints:/\.m2ts$/i.test(disc.file)};
    }

    async function archiveResult(doc, signal) {
        const metadata = await json(ARCHIVE + '/metadata/' + encodeURIComponent(doc.identifier), signal);
        const item = archiveItem({ ...metadata?.metadata, identifier: doc.identifier });
        const file = item && chooseArchiveFile(metadata?.files);
        if (!file) return null;
        const format = /\.webm$/i.test(file.name) ? 'WebM' : 'MP4';
        item.qualityTags = ['公开授权', format + ' 可播'];
        return item;
    }

    async function archiveSearch(query, signal) {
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

    async function archiveDetail(identifier, signal) {
        if (!/^[\w-][\w.-]*$/.test(identifier)) throw new Error('无效的 Internet Archive 编号');
        const data = await json(ARCHIVE + '/metadata/' + encodeURIComponent(identifier), signal);
        const meta = data?.metadata || {};
        if (!allowedRights.test(rightsText(meta))) throw new Error('该条目没有明确的公开授权信息');
        const file = chooseArchiveFile(data?.files);
        if (!file) throw new Error('该条目没有浏览器可直接播放的 MP4/WebM 文件');
        const title = clean(meta.title || identifier, 180);
        const year = String(meta.year || '').match(/(?:18|19|20)\d{2}/)?.[0] || '';
        const size = Number(file.size || 0);
        const tags = ['公开授权', /\.webm$/i.test(file.name) ? 'WebM 可播' : 'MP4 可播'];
        if (size >= 2 * 1024 * 1024 * 1024) tags.push('大文件');
        const description = String(meta.description || '').replace(/<[^>]*>/g, ' ');
        return {
            code: 200, episodes: [archiveFileUrl(identifier, file.name)],
            detailUrl: ARCHIVE + '/details/' + encodeURIComponent(identifier),
            videoInfo: {
                title, cover: image(identifier), desc: clean(description, 1200),
                type: '公开影像', year, area: clean(meta.country || '', 120),
                remarks: (clean(rightsText(meta), 180) || '公开授权') + ' · ' + clean(file.format || '', 100),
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
        return {
            vod_id: doc.uuid, vod_name: clean(doc.name, 180), vod_alias:'Blender',
            vod_pic: BLENDER + '/lazy-static/thumbnails/' + doc.uuid + '.jpg',
            type_name: '开放电影', vod_remarks: 'Blender 开放电影频道',
            vod_content: clean(doc.description || '', 600),
            source_name: API_SITES.blender.name, source_code: 'blender'
        };
    }

    let blenderCatalog;
    async function blenderSearch(query, signal) {
        const keyword = normalizeTitle(query);
        if (['4k','4k电影','4k超高清','超高清','2160p','uhd'].includes(keyword)) return [];
        const matches = item => titleMatches(item.vod_name, query) ||
            item.vod_alias.split('/').some(alias => normalizeTitle(alias) === keyword);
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
        return {
            code: 200, episodes: [file.fileUrl],
            detailUrl: BLENDER + '/videos/watch/' + id,
            videoInfo: {
                title: item.vod_name, cover: item.vod_pic, desc: item.vod_content,
                type: item.type_name, year: item.vod_year, source_name: item.source_name, source_code: 'blender',
                remarks: '在线播放 MP4' +
                    (file.width && file.height ? ' · ' + file.width + '×' + file.height : '')
            }
        };
    }

    async function search(sourceCode, query, { signal } = {}) {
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
        if (sourceCode === 'nasa') return nasaDetail(identifier);
        if (sourceCode === 'blender') return blenderDetail(identifier, signal);
        if (sourceCode === 'archive') return archiveDetail(identifier, signal);
        if (sourceCode === 'loc') return locDetail(identifier, signal);
        throw new Error('未知的公开馆藏来源');
    }

    return { search, detail, discFile, discMetadata, collectLocVideoFiles };
})();
window.QualitySources = QualitySources;
