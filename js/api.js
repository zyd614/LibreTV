function splitPlaySourceList(value, keepEmpty = false) {
    const items = String(value || '')
        .split('$$$')
        .map(item => item.trim());

    return keepEmpty ? items : items.filter(Boolean);
}

function episodeEntries(playSource) {
    return String(playSource || '')
        .split('#')
        .map(ep => {
            const separatorIndex = ep.indexOf('$');
            const label = separatorIndex < 0 ? '' : ep.slice(0,separatorIndex).trim();
            const number = label.match(/^(?:第\s*|EP\s*)?(\d{1,4})\s*(?:集|话|期)?$/i);
            const version=!number && /^(?:[\u4e00-\u9fa5a-zA-Z0-9 ·_-]{1,12})$/.test(label) ? label : '';
            return {url:ep.slice(separatorIndex + 1).trim(), number:number ? Number(number[1]) : null, version};
        })
        .filter(entry => /^https?:\/\//i.test(entry.url));
}

function getExplicitQualityScore(text) {
    // 分辨率只取最高一项。HDR、蓝光和杜比都不能证明视频是 4K。
    if (/(?:^|[^0-9])(?:2160p?|4k|uhd)(?![0-9])|超高清/i.test(text)) return 2160;
    if (/(?:^|[^0-9])1080p?(?![0-9])|fhd|超清/i.test(text)) return 1080;
    if (/(?:^|[^0-9])720p?(?![0-9])|\bhd\b/i.test(text)) return 720;
    if (/(?:^|[^0-9])480p?(?![0-9])|\bsd\b|标清/i.test(text)) return 480;
    return 0;
}

function pickBestPlaySource(videoDetail) {
    const playSources = splitPlaySourceList(videoDetail.vod_play_url, true);
    const playFroms = splitPlaySourceList(videoDetail.vod_play_from, true);
    const playNotes = splitPlaySourceList(videoDetail.vod_play_note, true);

    // 同一站点经常同时给出网页播放器和 HLS。优先选播放器能直接读取的线路。
    let nextIndex=playSources.length;
    const candidates = playSources.flatMap((playSource, index) => {
        const sourceLabel = [playFroms[index], playNotes[index]].filter(Boolean).join(' ');
        const entries = episodeEntries(playSource);
        if (!entries.length) return [];
        function line(parts,sourceIndex,quality='') {
            const episodes=parts.map(entry=>entry.url);
            const direct=episodes.some(url=>/\.m3u8(?:[?#]|$)/i.test(url));
            const hls=direct || /m3u8|hls/i.test(playFroms[index] || '');
            const file=episodes.every(url=>/\.(?:mp4|m4v|webm)(?:[?#]|$)/i.test(url));
            const score=quality ? getExplicitQualityScore(quality) : getExplicitQualityScore(sourceLabel) ||
                getExplicitQualityScore(playSource.split('#',1)[0].split('?')[0]);
            return {episodes,episodeNumbers:parts.map(entry=>entry.number),file,
                episodeLabels:parts.map(entry=>quality?'源标 '+quality:entry.version),
                sourceIndex,sourceLabel:quality?[sourceLabel,quality].filter(Boolean).join(' '):sourceLabel,
                hls,score:quality && score===2160 && typeof prefer4K==='function' && !prefer4K() ? 0 : score};
        }
        // 一些电影把 HD 和 4K 写在同一组。严格限定独立画质名，避免拆散集号、语言和剪辑版。
        const camera=entry=>/^TC(?:V\d+)?$/i.test(entry.version);
        const versions=entries.filter(e=>!camera(e));
        if (entries.length>1 && versions.length &&
            versions.every(e=>/^(?:SD|HD|FHD|UHD|4K|480P|720P|1080P|2160P)$/i.test(e.version)) &&
            new Set(versions.map(e=>getExplicitQualityScore(e.version))).size===versions.length) {
            const seen=new Set(),variants=[];
            // HD、4K 有独立地址时保留 TC 供手选，同址优先使用清晰版标签。
            for (const entry of [...versions,...entries.filter(camera)]) {
                if (seen.has(entry.url)) continue;
                seen.add(entry.url);
                const variant=line([entry],variants.length?nextIndex++:index,entry.version.toUpperCase());
                if (camera(entry)) variant.score=-1;
                variants.push(variant);
            }
            return variants;
        }
        return [line(entries,index)];
    });

    candidates.sort((a, b) => Number(b.hls) - Number(a.hls) || Number(b.file) - Number(a.file) ||
        b.score - a.score || a.sourceIndex - b.sourceIndex);
    const first = candidates[0] || { episodes: [], sourceIndex: -1, sourceLabel: '' };
    const extraLines = candidates.slice(1).filter(line => line.hls || line.file);
    return {...first, extraLines};
}

// 改进的API请求处理函数
function detailSignal(timeout, parent) {
    return parent && AbortSignal.any ? AbortSignal.any([parent,timeout]) : timeout;
}

async function handleApiRequest(url, signal) {
    const customApi = url.searchParams.get('customApi') || '';
    const customDetail = url.searchParams.get('customDetail') || '';
    const source = url.searchParams.get('source') || 'heimuer';
    
    try {
        if (url.pathname === '/api/search') {
            const searchQuery = url.searchParams.get('wd');
            if (!searchQuery) {
                throw new Error('缺少搜索参数');
            }
            
            // 验证API和source的有效性
            if (source === 'custom' && !customApi) {
                throw new Error('使用自定义API时必须提供API地址');
            }
            
            if (!API_SITES[source] && source !== 'custom') {
                throw new Error('无效的API来源');
            }

            if (API_SITES[source]?.qualitySource && window.QualitySources) {
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 15000);
                try {
                    const list = await window.QualitySources.search(source, searchQuery, { signal: controller.signal });
                    return JSON.stringify({ code: 200, list });
                } finally {
                    clearTimeout(timeoutId);
                }
            }
            
            const apiUrl = customApi
                ? `${customApi}${API_CONFIG.search.path}${encodeURIComponent(searchQuery)}`
                : `${API_SITES[source].api}${API_CONFIG.search.path}${encodeURIComponent(searchQuery)}`;
            
            // 添加超时处理
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 10000);
            
            try {
                // 添加鉴权参数到代理URL
                const proxiedUrl = await window.ProxyAuth?.addAuthToProxyUrl ? 
                    await window.ProxyAuth.addAuthToProxyUrl(PROXY_URL + encodeURIComponent(apiUrl)) :
                    PROXY_URL + encodeURIComponent(apiUrl);
                    
                const response = await fetch(proxiedUrl, {
                    headers: API_CONFIG.search.headers,
                    signal: controller.signal
                });
                
                clearTimeout(timeoutId);
                
                if (!response.ok) {
                    throw new Error(`API请求失败: ${response.status}`);
                }
                
                const data = await readCmsResponse(response);
                
                // 检查JSON格式的有效性
                if (!data || !Array.isArray(data.list)) {
                    throw new Error('API返回的数据格式无效');
                }
                
                // 添加源信息到每个结果
                data.list.forEach(item => {
                    item.source_name = source === 'custom' ? '自定义源' : API_SITES[source].name;
                    item.source_code = source;
                    // 对于自定义源，添加API URL信息
                    if (source === 'custom') {
                        item.api_url = customApi;
                    }
                });
                
                return JSON.stringify({
                    code: 200,
                    list: data.list || [],
                });
            } catch (fetchError) {
                clearTimeout(timeoutId);
                throw fetchError;
            }
        }

        // 详情处理
        if (url.pathname === '/api/detail') {
            const id = url.searchParams.get('id');
            const sourceCode = url.searchParams.get('source') || 'heimuer'; // 获取源代码
            
            if (!id) {
                throw new Error('缺少视频ID参数');
            }
            
            // 验证ID格式 - 只允许数字和有限的特殊字符
            const sourceConfig = API_SITES[sourceCode];
            const validId = sourceConfig?.qualitySource ? /^[\w.-]+$/.test(id) : /^[\w-]+$/.test(id);
            if (!validId) {
                throw new Error('无效的视频ID格式');
            }

            // 验证API和source的有效性
            if (sourceCode === 'custom' && !customApi) {
                throw new Error('使用自定义API时必须提供API地址');
            }
            
            if (!API_SITES[sourceCode] && sourceCode !== 'custom') {
                throw new Error('无效的API来源');
            }

            if (sourceConfig?.qualitySource && window.QualitySources) {
                return JSON.stringify(await window.QualitySources.detail(sourceCode, id, detailSignal(AbortSignal.timeout(15000), signal)));
            }

            // 对于有detail参数的源，都使用特殊处理方式
            if (sourceCode !== 'custom' && API_SITES[sourceCode].detail) {
                return await handleSpecialSourceDetail(id, sourceCode, signal);
            }
            
            // 如果是自定义API，并且传递了detail参数，尝试特殊处理
            // 优先 customDetail
            if (sourceCode === 'custom' && customDetail) {
                return await handleCustomApiSpecialDetail(id, customDetail, signal);
            }
            if (sourceCode === 'custom' && url.searchParams.get('useDetail') === 'true') {
                return await handleCustomApiSpecialDetail(id, customApi, signal);
            }
            
            const base=customApi || API_SITES[sourceCode].api;
            const path=API_CONFIG.detail.path+id;
            const detailUrl=base+path;
            const controller=new AbortController();
            const timeoutId=setTimeout(()=>controller.abort(),10000);
            try {
                const data=await requestCms(base,path,API_CONFIG.detail.headers,detailSignal(controller.signal,signal),
                    customApi ? undefined : sourceConfig.mirror);
                clearTimeout(timeoutId);

                // 检查返回的数据是否有效
                if (!data || !data.list || !Array.isArray(data.list) || data.list.length === 0) {
                    throw new Error('获取到的详情内容无效');
                }
                
                // 部分接口忽略 ids 并返回最新内容，不能播放无关影片。
                const videoDetail = data.list.find(item=>String(item?.vod_id)===String(id));
                if (!videoDetail) throw new Error('资源站返回的影片编号不匹配');
                
                // 提取播放地址，优先选择明确标注 4K / 2160P / UHD 的线路
                const selectedPlaySource = pickBestPlaySource(videoDetail);
                let episodes = selectedPlaySource.episodes;
                
                // 如果没有找到播放地址，尝试使用正则表达式查找m3u8链接
                if (episodes.length === 0 && videoDetail.vod_content) {
                    episodes = extractCmsStreams(videoDetail.vod_content);
                }
                
                return JSON.stringify({
                    code: 200,
                    episodes: episodes,
                    extraLines: url.searchParams.has('allLines') ? selectedPlaySource.extraLines : undefined,
                    detailUrl: detailUrl,
                    videoInfo: {
                        title: videoDetail.vod_name,
                        cover: videoDetail.vod_pic,
                        desc: videoDetail.vod_content,
                        type: listingType(sourceCode,videoDetail),
                        year: videoDetail.vod_year,
                        area: videoDetail.vod_area,
                        director: videoDetail.vod_director,
                        actor: videoDetail.vod_actor,
                        remarks: videoDetail.vod_remarks,
                        play_source_index: selectedPlaySource.sourceIndex,
                        episodeNumbers: selectedPlaySource.episodeNumbers,
                        episodeLabels: selectedPlaySource.episodeLabels,
                        multipleLines: selectedPlaySource.extraLines.length > 0,
                        play_source_name: selectedPlaySource.sourceLabel,
                        // 添加源信息
                        source_name: sourceCode === 'custom' ? '自定义源' : API_SITES[sourceCode].name,
                        source_code: sourceCode
                    }
                });
            } catch (fetchError) {
                clearTimeout(timeoutId);
                throw fetchError;
            }
        }

        throw new Error('未知的API路径');
    } catch (error) {
        console.error('API处理错误:', error);
        return JSON.stringify({
            code: 400,
            msg: error.message || '请求处理失败',
            list: [],
            episodes: [],
        });
    }
}

// 处理自定义API的特殊详情页
async function handleCustomApiSpecialDetail(id, customApi, signal) {
    try {
        // 构建详情页URL
        const detailUrl = `${customApi}/index.php/vod/detail/id/${id}.html`;
        
        // 添加超时处理
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        
        // 添加鉴权参数到代理URL
        const proxiedUrl = await window.ProxyAuth?.addAuthToProxyUrl ? 
            await window.ProxyAuth.addAuthToProxyUrl(PROXY_URL + encodeURIComponent(detailUrl)) :
            PROXY_URL + encodeURIComponent(detailUrl);
            
        // 获取详情页HTML
        const response = await fetch(proxiedUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
            },
            signal: detailSignal(controller.signal, signal)
        });
        
        clearTimeout(timeoutId);
        
        if (!response.ok) {
            throw new Error(`自定义API详情页请求失败: ${response.status}`);
        }
        
        // 获取HTML内容
        const html = await response.text();
        
        const matches = extractCmsStreams(html);

        // 提取基本信息
        const titleMatch = html.match(/<h1[^>]*>([^<]+)<\/h1>/);
        const titleText = titleMatch ? titleMatch[1].trim() : '';
        
        const descMatch = html.match(/<div[^>]*class=["']sketch["'][^>]*>([\s\S]*?)<\/div>/);
        const descText = descMatch ? descMatch[1].replace(/<[^>]+>/g, ' ').trim() : '';
        
        return JSON.stringify({
            code: 200,
            episodes: matches,
            detailUrl: detailUrl,
            videoInfo: {
                title: titleText,
                desc: descText,
                source_name: '自定义源',
                source_code: 'custom'
            }
        });
    } catch (error) {
        console.error(`自定义API详情获取失败:`, error);
        throw error;
    }
}

// 通用特殊源详情处理函数
async function handleSpecialSourceDetail(id, sourceCode, signal) {
    try {
        // 构建详情页URL（使用配置中的detail URL而不是api URL）
        const detailUrl = `${API_SITES[sourceCode].detail}/index.php/vod/detail/id/${id}.html`;
        
        // 添加超时处理
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        
        // 添加鉴权参数到代理URL
        const proxiedUrl = await window.ProxyAuth?.addAuthToProxyUrl ? 
            await window.ProxyAuth.addAuthToProxyUrl(PROXY_URL + encodeURIComponent(detailUrl)) :
            PROXY_URL + encodeURIComponent(detailUrl);
            
        // 获取详情页HTML
        const response = await fetch(proxiedUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
            },
            signal: detailSignal(controller.signal, signal)
        });
        
        clearTimeout(timeoutId);
        
        if (!response.ok) {
            throw new Error(`详情页请求失败: ${response.status}`);
        }
        
        // 获取HTML内容
        const html = await response.text();
        
        const matches = extractCmsStreams(html);

        // 提取可能存在的标题、简介等基本信息
        const titleMatch = html.match(/<h1[^>]*>([^<]+)<\/h1>/);
        const titleText = titleMatch ? titleMatch[1].trim() : '';
        
        const descMatch = html.match(/<div[^>]*class=["']sketch["'][^>]*>([\s\S]*?)<\/div>/);
        const descText = descMatch ? descMatch[1].replace(/<[^>]+>/g, ' ').trim() : '';
        
        return JSON.stringify({
            code: 200,
            episodes: matches,
            detailUrl: detailUrl,
            videoInfo: {
                title: titleText,
                desc: descText,
                source_name: API_SITES[sourceCode].name,
                source_code: sourceCode
            }
        });
    } catch (error) {
        console.error(`${API_SITES[sourceCode].name}详情获取失败:`, error);
        throw error;
    }
}

// 处理聚合搜索
async function handleAggregatedSearch(searchQuery) {
    // 获取可用的API源列表（排除aggregated和custom）
    const availableSources = Object.keys(API_SITES).filter(key => 
        key !== 'aggregated' && key !== 'custom' && !API_SITES[key].qualitySource
    );
    
    if (availableSources.length === 0) {
        throw new Error('没有可用的API源');
    }
    
    // 创建所有API源的搜索请求
    const searchPromises = availableSources.map(async (source) => {
        try {
            const apiUrl = `${API_SITES[source].api}${API_CONFIG.search.path}${encodeURIComponent(searchQuery)}`;
            
            // 使用Promise.race添加超时处理
            const timeoutPromise = new Promise((_, reject) => 
                setTimeout(() => reject(new Error(`${source}源搜索超时`)), 8000)
            );
            
            // 添加鉴权参数到代理URL
            const proxiedUrl = await window.ProxyAuth?.addAuthToProxyUrl ? 
                await window.ProxyAuth.addAuthToProxyUrl(PROXY_URL + encodeURIComponent(apiUrl)) :
                PROXY_URL + encodeURIComponent(apiUrl);
            
            const fetchPromise = fetch(proxiedUrl, {
                headers: API_CONFIG.search.headers
            });
            
            const response = await Promise.race([fetchPromise, timeoutPromise]);
            
            if (!response.ok) {
                throw new Error(`${source}源请求失败: ${response.status}`);
            }
            
            const data = await readCmsResponse(response);
            
            if (!data || !Array.isArray(data.list)) {
                throw new Error(`${source}源返回的数据格式无效`);
            }
            
            // 为搜索结果添加源信息
            const results = data.list.map(item => ({
                ...item,
                source_name: API_SITES[source].name,
                source_code: source
            }));
            
            return results;
        } catch (error) {
            console.warn(`${source}源搜索失败:`, error);
            return []; // 返回空数组表示该源搜索失败
        }
    });
    
    try {
        // 并行执行所有搜索请求
        const resultsArray = await Promise.all(searchPromises);
        
        // 合并所有结果
        let allResults = [];
        resultsArray.forEach(results => {
            if (Array.isArray(results) && results.length > 0) {
                allResults = allResults.concat(results);
            }
        });
        
        // 如果没有搜索结果，返回空结果
        if (allResults.length === 0) {
            return JSON.stringify({
                code: 200,
                list: [],
                msg: '所有源均无搜索结果'
            });
        }
        
        // 去重（根据vod_id和source_code组合）
        const uniqueResults = [];
        const seen = new Set();
        
        allResults.forEach(item => {
            const key = `${item.source_code}_${item.vod_id}`;
            if (!seen.has(key)) {
                seen.add(key);
                uniqueResults.push(item);
            }
        });
        
        // 按照视频名称和来源排序
        uniqueResults.sort((a, b) => {
            // 首先按照视频名称排序
            const nameCompare = (a.vod_name || '').localeCompare(b.vod_name || '');
            if (nameCompare !== 0) return nameCompare;
            
            // 如果名称相同，则按照来源排序
            return (a.source_name || '').localeCompare(b.source_name || '');
        });
        
        return JSON.stringify({
            code: 200,
            list: uniqueResults,
        });
    } catch (error) {
        console.error('聚合搜索处理错误:', error);
        return JSON.stringify({
            code: 400,
            msg: '聚合搜索处理失败: ' + error.message,
            list: []
        });
    }
}

// 处理多个自定义API源的聚合搜索
async function handleMultipleCustomSearch(searchQuery, customApiUrls) {
    // 解析自定义API列表
    const apiUrls = customApiUrls.split(CUSTOM_API_CONFIG.separator)
        .map(url => url.trim())
        .filter(url => url.length > 0 && /^https?:\/\//.test(url))
        .slice(0, CUSTOM_API_CONFIG.maxSources);
    
    if (apiUrls.length === 0) {
        throw new Error('没有提供有效的自定义API地址');
    }
    
    // 为每个API创建搜索请求
    const searchPromises = apiUrls.map(async (apiUrl, index) => {
        try {
            const fullUrl = `${apiUrl}${API_CONFIG.search.path}${encodeURIComponent(searchQuery)}`;
            
            // 使用Promise.race添加超时处理
            const timeoutPromise = new Promise((_, reject) => 
                setTimeout(() => reject(new Error(`自定义API ${index+1} 搜索超时`)), 8000)
            );
            
            // 添加鉴权参数到代理URL
            const proxiedUrl = await window.ProxyAuth?.addAuthToProxyUrl ? 
                await window.ProxyAuth.addAuthToProxyUrl(PROXY_URL + encodeURIComponent(fullUrl)) :
                PROXY_URL + encodeURIComponent(fullUrl);
            
            const fetchPromise = fetch(proxiedUrl, {
                headers: API_CONFIG.search.headers
            });
            
            const response = await Promise.race([fetchPromise, timeoutPromise]);
            
            if (!response.ok) {
                throw new Error(`自定义API ${index+1} 请求失败: ${response.status}`);
            }
            
            const data = await readCmsResponse(response);
            
            if (!data || !Array.isArray(data.list)) {
                throw new Error(`自定义API ${index+1} 返回的数据格式无效`);
            }
            
            // 为搜索结果添加源信息
            const results = data.list.map(item => ({
                ...item,
                source_name: `${CUSTOM_API_CONFIG.namePrefix}${index+1}`,
                source_code: 'custom',
                api_url: apiUrl // 保存API URL以便详情获取
            }));
            
            return results;
        } catch (error) {
            console.warn(`自定义API ${index+1} 搜索失败:`, error);
            return []; // 返回空数组表示该源搜索失败
        }
    });
    
    try {
        // 并行执行所有搜索请求
        const resultsArray = await Promise.all(searchPromises);
        
        // 合并所有结果
        let allResults = [];
        resultsArray.forEach(results => {
            if (Array.isArray(results) && results.length > 0) {
                allResults = allResults.concat(results);
            }
        });
        
        // 如果没有搜索结果，返回空结果
        if (allResults.length === 0) {
            return JSON.stringify({
                code: 200,
                list: [],
                msg: '所有自定义API源均无搜索结果'
            });
        }
        
        // 去重（根据vod_id和api_url组合）
        const uniqueResults = [];
        const seen = new Set();
        
        allResults.forEach(item => {
            const key = `${item.api_url || ''}_${item.vod_id}`;
            if (!seen.has(key)) {
                seen.add(key);
                uniqueResults.push(item);
            }
        });
        
        return JSON.stringify({
            code: 200,
            list: uniqueResults,
        });
    } catch (error) {
        console.error('自定义API聚合搜索处理错误:', error);
        return JSON.stringify({
            code: 400,
            msg: '自定义API聚合搜索处理失败: ' + error.message,
            list: []
        });
    }
}

// 拦截API请求
(function() {
    const originalFetch = window.fetch;
    
    window.fetch = async function(input, init) {
        const requestUrl = new URL(input instanceof Request ? input.url : input, window.location.origin);
        
        if (requestUrl.origin === location.origin && requestUrl.pathname.startsWith('/api/')) {
            if (window.isPasswordProtected && window.isPasswordVerified) {
                if (window.isPasswordProtected() && !window.isPasswordVerified()) {
                    return;
                }
            }
            try {
                const data = await handleApiRequest(requestUrl, init?.signal || input?.signal);
                return new Response(data, {
                    headers: {
                        'Content-Type': 'application/json',
                        'Access-Control-Allow-Origin': '*',
                    },
                });
            } catch (error) {
                return new Response(JSON.stringify({
                    code: 500,
                    msg: '服务器内部错误',
                }), {
                    status: 500,
                    headers: {
                        'Content-Type': 'application/json',
                    },
                });
            }
        }
        
        // 非API请求使用原始fetch
        return originalFetch.apply(this, arguments);
    };
})();

async function testSiteAvailability(apiUrl) {
    try {
        // 使用更简单的测试查询
        const response = await fetch('/api/search?wd=test&customApi=' + encodeURIComponent(apiUrl), {
            // 添加超时
            signal: AbortSignal.timeout(5000)
        });
        
        // 检查响应状态
        if (!response.ok) {
            return false;
        }
        
        const data = await readCmsResponse(response);
        
        // 检查API响应的有效性
        return data && data.code !== 400 && Array.isArray(data.list);
    } catch (error) {
        console.error('站点可用性测试失败:', error);
        return false;
    }
}
