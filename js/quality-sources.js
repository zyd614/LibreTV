// 合法公开高质量目录适配器。质量标签来自公开元数据，不能替代实际解码检测。
const QualitySources = (() => {
    const SOURCE = 'archive';
    const BASE = 'https://archive.org';
    const allowedRights = /(public domain|public-domain|creative commons|cc[- ]by|cc0|free to use|no known copyright|government work|版权已过期|公版|公共领域|自由许可)/i;
    const playable = /\.(?:mp4|m4v|webm)(?:$|\?)/i;
    const image = id => `${BASE}/services/img/${encodeURIComponent(id)}`;
    const clean = (value, max = 400) => String(value ?? '').replace(/[<>"'\\\r\n\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
    const proxied = async url => window.ProxyAuth?.proxifyUrl ? window.ProxyAuth.proxifyUrl(url) : url;
    async function json(url, signal) {
        const response = await fetch(await proxied(url), { signal, headers: { Accept: 'application/json' }, credentials: 'omit' });
        if (!response.ok) throw new Error('公开目录请求失败: ' + response.status);
        return response.json();
    }
    function searchUrl(query, page = 1) {
        const params = new URLSearchParams();
        params.set('q', `title:(${query}) AND mediatype:movies`);
        params.set('rows', '40');
        params.set('page', String(page));
        params.set('output', 'json');
        for (const field of ['identifier','title','year','description','licenseurl','rights','format']) params.append('fl[]', field);
        return `${BASE}/advancedsearch.php?${params}`;
    }
    function rightsText(doc) { return [doc.rights, doc.licenseurl].filter(Boolean).join(' '); }
    function toItem(doc) {
        const id = clean(doc.identifier, 180);
        if (!/^[\w.-]+$/.test(id) || !allowedRights.test(rightsText(doc))) return null;
        const title = clean(doc.title || id, 180);
        const year = String(doc.year || '').match(/(?:18|19|20)\d{2}/)?.[0] || '';
        const rights = clean(rightsText(doc), 180) || '公开授权信息待核验';
        const formats = Array.isArray(doc.format) ? doc.format : [doc.format];
        const original = formats.filter(Boolean).join(' ');
        return {
            vod_id: id, vod_name: title, vod_pic: image(id), vod_year: year,
            type_name: '公版电影',
            vod_remarks: `公开授权 · ${rights}${original ? ' · ' + clean(original, 120) : ''}`,
            vod_content: clean(doc.description || '', 600),
            source_name: API_SITES[SOURCE].name, source_code: SOURCE,
            qualityTags: ['公开授权', '原始/高码率候选']
        };
    }
    async function search(query, { signal, onPage } = {}) {
        const data = await json(searchUrl(query), signal);
        const items = (data?.response?.docs || []).map(toItem).filter(Boolean);
        onPage?.(items);
        return items;
    }
    function fileUrl(identifier, name) {
        return `${BASE}/download/${encodeURIComponent(identifier)}/${String(name).split('/').map(encodeURIComponent).join('/')}`;
    }
    function chooseFile(files) {
        const candidates = (files || []).filter(file => !file.private && playable.test(file.name || '') && !/(sample|trailer|thumb|_small)\b/i.test(file.name || ''));
        candidates.sort((a, b) => Number(b.size || 0) - Number(a.size || 0));
        return candidates[0];
    }
    async function detail(identifier, signal) {
        if (!/^[\w.-]+$/.test(identifier)) throw new Error('无效的公开目录编号');
        const data = await json(`${BASE}/metadata/${encodeURIComponent(identifier)}`, signal);
        const meta = data?.metadata || {};
        if (!allowedRights.test(rightsText(meta))) throw new Error('该条目没有明确的公开授权信息');
        const file = chooseFile(data?.files);
        if (!file) throw new Error('该条目没有浏览器可直接播放的 MP4/WebM 文件');
        const title = clean(meta.title || identifier, 180);
        const year = String(meta.year || '').match(/(?:18|19|20)\d{2}/)?.[0] || '';
        const size = Number(file.size || 0);
        const tags = ['公开授权', '原始/高码率候选'];
        if (size >= 2 * 1024 * 1024 * 1024) tags.push('大文件');
        return {
            code: 200, episodes: [fileUrl(identifier, file.name)],
            detailUrl: `${BASE}/details/${encodeURIComponent(identifier)}`,
            videoInfo: {
                title, cover: image(identifier), desc: clean(meta.description || '', 1200),
                type: '公版电影', year, area: clean(meta.subject || meta.collection || '', 120),
                remarks: `${clean(rightsText(meta), 180) || '公开授权'} · ${clean(file.format || '', 100)}`,
                quality_tags: tags, source_name: API_SITES[SOURCE].name, source_code: SOURCE
            }
        };
    }
    return { SOURCE, search, detail };
})();
window.QualitySources = QualitySources;
