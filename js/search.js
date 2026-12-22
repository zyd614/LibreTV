// 获取自定义API信息
function getCustomApiInfo(customApiIndex) {
    const index = parseInt(customApiIndex);
    if (isNaN(index) || index < 0 || index >= customAPIs.length) {
        return null;
    }
    return customAPIs[index];
}

// 资源站有时会忽略 wd，返回最新更新列表。只按片名或明确的别名判断相关性。
const SEARCH_RANK = { EXACT: 0, PREFIX: 1, CONTAINS: 2, ALIAS: 3 };

function getQualityTags(item = {}) {
    if (API_SITES[item.source_code]?.qualitySource) return item.qualityTags || [];
    const text = [item.vod_name, item.vod_remarks, item.vod_play_from, item.vod_play_note].filter(Boolean).join(' ');
    const tags = [];
    const add = (label, pattern) => { if (pattern.test(text) && !tags.includes(label)) tags.push(label); };
    add('BD', /(?:blu[- ]?ray|bdrip|bdmv|蓝光)/i);
    add('BDRemux', /(?:bd[- ]?remux|bdremux|remux)/i);
    add('WEB-DL', /(?:web[- ]?dl|web\.?rip)/i);
    add('HDR', /(?:hdr10\+?|dolby[ -]?vision|杜比视界|\bhdr\b)/i);
    add('无损音频', /(?:truehd|dts[- .]?hd|flac|无损音频)/i);
    add('4K', /(?:2160p?|4k|uhd|超高清)/i);
    if (Array.isArray(item.qualityTags)) for (const tag of item.qualityTags) if (tag && !tags.includes(tag)) tags.push(String(tag));
    return tags.slice(0, 6);
}

function normalizeSearchTitle(title) {
    return title.normalize('NFKC').toLowerCase().replace(/[\s·•:《》\-_.]+/g, '');
}

function getSearchMatchRank(item, keyword) {
    if (typeof item?.vod_name !== 'string' || !item.vod_name.trim()) return -1;

    const title = normalizeSearchTitle(item.vod_name);
    if (title === keyword) return SEARCH_RANK.EXACT;
    if (title.startsWith(keyword)) return SEARCH_RANK.PREFIX;
    if (title.includes(keyword)) return SEARCH_RANK.CONTAINS;

    // 别名只接受完整匹配，避免短关键词命中无关副标题。
    for (const aliases of [item.vod_sub, item.vod_alias]) {
        if (typeof aliases === 'string' && aliases.split(/[/,，、;；|]/).some(alias =>
            normalizeSearchTitle(alias) === keyword
        )) return SEARCH_RANK.ALIAS;
    }
    return -1;
}

function compareSearchResults(a, b) {
    return a.searchRank - b.searchRank ||
        a.vod_name.localeCompare(b.vod_name, 'zh-CN') ||
        a.source_name.localeCompare(b.source_name, 'zh-CN');
}

async function searchByAPIAndKeyWord(apiId, query, { signal, onPage } = {}) {
    if (signal?.aborted) return [];
    const results = [];
    const seenIds = new Set();
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    // 同一数据源的所有分页共用超时，后续页失败时保留已找到的结果。
    let answered = false;
    const timeoutId = setTimeout(() => controller.abort(), window.TVSettings?.timeout() ?? 15000);
    const started = Date.now();

    try {
        const keyword = normalizeSearchTitle(query);
        if (!keyword) return [];

        const isCustom = apiId.startsWith('custom_');
        const site = isCustom ? getCustomApiInfo(apiId.slice('custom_'.length)) : API_SITES[apiId];
        const baseUrl = isCustom ? site?.url : site?.api;
        if (!baseUrl) return [];

        if (site.qualitySource && window.QualitySources) {
            const sourceResults = await window.QualitySources.search(apiId, query, { signal: controller.signal });
            const matchedResults = sourceResults.map(item => ({
                ...item,
                searchRank: getSearchMatchRank(item, keyword)
            })).filter(item => item.searchRank >= 0);
            onPage?.(matchedResults);
            answered = true;
            return matchedResults;
        }

        const config = API_CONFIG.search;
        const encodedQuery = encodeURIComponent(query);
        let pageCount = 1;
        for (let page = 1; page <= pageCount && !controller.signal.aborted; page++) {
            const path = page === 1
                ? config.path + encodedQuery
                : config.pagePath.replace('{query}', encodedQuery).replace('{page}', page);
            const proxyUrl = PROXY_URL + encodeURIComponent(baseUrl + path);
            const url = window.ProxyAuth?.addAuthToProxyUrl
                ? await window.ProxyAuth.addAuthToProxyUrl(proxyUrl)
                : proxyUrl;
            const response = await fetch(url, { headers: config.headers, signal: controller.signal });
            if (!response.ok) break;

            const data = await readCmsResponse(response);
            if (!Array.isArray(data?.list)) break;
            answered = true;
            if (page === 1) {
                pageCount = Math.min(Number(data.pagecount) || 1, window.TVSettings?.pages() ?? config.maxPages);
            }

            const previousCount = results.length;
            for (const item of data.list) {
                const searchRank = getSearchMatchRank(item, keyword);
                if (searchRank < 0) continue;

                const id = String(item.vod_id ?? '');
                if (!id || seenIds.has(id)) continue;
                seenIds.add(id);
                results.push({
                    ...item,
                    searchRank,
                    source_name: String(site.name || apiId),
                    source_code: apiId,
                    api_url: isCustom ? baseUrl : undefined
                });
            }

            // 空页、整页不相关或重复返回同一页时，不再请求后续页。
            if (results.length === previousCount || controller.signal.aborted) break;
            onPage?.(results.slice(previousCount));
        }
    } catch (error) {
        if (!controller.signal.aborted) console.warn('API 搜索失败:', apiId, error);
    } finally {
        if (!signal?.aborted && onPage) window.TVSettings?.record(apiId, answered, Date.now() - started);
        clearTimeout(timeoutId);
        signal?.removeEventListener('abort', cancel);
    }
    return results;
}

// 不合并不同年份的翻拍或不同季。保留所有来源的原始 ID。
function addSearchHit(groups, results, hit, merge) {
    const title = hit.vod_name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
    const year = String(hit.vod_year || '').match(/(?:19|20)\d{2}/)?.[0] || '';
    const key = JSON.stringify([title, year]);
    const group = merge && groups.get(key);
    if (group) {
        group.alternatives.push(hit);
        if (!group.vod_pic && hit.vod_pic) group.vod_pic = hit.vod_pic;
        return;
    }
    const entry = { ...hit, alternatives: [hit] };
    groups.set(key, entry);
    results.push(entry);
}
