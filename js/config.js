// 全局常量配置
const PROXY_URL = '/proxy/';    // 适用于 Cloudflare, Netlify (带重写), Vercel (带重写)
// const HOPLAYER_URL = 'https://hoplayer.com/index.html';
const SEARCH_HISTORY_KEY = 'videoSearchHistory';
const MAX_HISTORY_ITEMS = 5;

// 密码保护配置
// 注意：PASSWORD 环境变量是必需的，所有部署都必须设置密码以确保安全
const PASSWORD_CONFIG = {
    localStorageKey: 'passwordVerified',  // 存储验证状态的键名
    verificationTTL: 90 * 24 * 60 * 60 * 1000  // 验证有效期（90天，约3个月）
};

// 网站信息配置
const SITE_CONFIG = {
    name: 'LibreTV',
    url: 'https://libretv.is-an.org',
    description: '免费在线视频搜索与观看平台',
    logo: 'image/logo.png',
    version: '1.0.3'
};

// API站点配置
const API_SITES = {
    dyttzy: {
        api: 'http://caiji.dyttzyapi.com/api.php/provide/vod',
        name: '电影天堂资源',
        detail: 'http://caiji.dyttzyapi.com', 
    },
    ruyi: {
        api: 'https://cj.rycjapi.com/api.php/provide/vod',
        mirror: 'https://cj.rytvapi.com/api.php/provide/vod',
        name: '如意资源',
    },
    bfzy: {
        api: 'https://bfzyapi.com/api.php/provide/vod',
        name: '暴风资源',
    },
    tyyszy: {
        api: 'https://tyyszy.com/api.php/provide/vod',
        name: '天涯资源',
    },
    xiaomaomi: {
        api: 'https://zy.xmm.hk/api.php/provide/vod',
        name: '小猫咪资源',
    },
    ffzy: {
        api: 'http://ffzy5.tv/api.php/provide/vod',
        name: '非凡影视',
        detail: 'http://ffzy5.tv', 
    },
    heimuer: {
        api: 'https://json.heimuer.xyz/api.php/provide/vod',
        name: '黑木耳',
        detail: 'https://heimuer.tv', 
    },
    zy360: {
        api: 'https://360zy.com/api.php/provide/vod',
        name: '360资源',
    },
    iqiyi: {
        api: 'https://www.iqiyizyapi.com/api.php/provide/vod',
        name: 'iqiyi资源',
    },
    wolong: {
        api: 'https://wolongzyw.com/api.php/provide/vod',
        name: '卧龙资源',
    }, 
    hwba: {
        api: 'https://cjhwba.com/api.php/provide/vod',
        name: '华为吧资源',
    },
    jisu: {
        api: 'https://jszyapi.com/api.php/provide/vod',
        name: '极速资源',
    },
    dbzy: {
        api: 'https://dbzy.tv/api.php/provide/vod',
        name: '豆瓣资源',
    },
    mozhua: {
        api: 'https://mozhuazy.com/api.php/provide/vod',
        name: '魔爪资源',
    },
    mdzy: {
        api: 'https://www.mdzyapi.com/api.php/provide/vod',
        name: '魔都资源',
    },
    zuid: {
        api: 'https://api.zuidapi.com/api.php/provide/vod',
        name: '最大资源'
    },
    yinghua: {
        api: 'https://yhzy.cc/api.php/provide/vod',
        mirror: 'https://m3u8.apiyhzy.com/api.php/provide/vod',
        name: '樱花资源'
    },
    baidu: {
        api: 'https://api.apibdzy.com/api.php/provide/vod',
        name: '百度云资源'
    },
    wujin: {
        api: 'https://api.wujinapi.me/api.php/provide/vod',
        name: '无尽资源'
    },
    wwzy: {
        api: 'https://wwzy.tv/api.php/provide/vod',
        name: '旺旺短剧'
    },
    ikun: {
        api: 'https://ikunzyapi.com/api.php/provide/vod',
        name: 'iKun资源'
    },
    fantuan: {
        api: 'https://www.fantuan.tv/api.php/provide/vod/',
        name: '饭团影视'
    },
    lzi: {
        api: 'https://cj.lziapi.com/api.php/provide/vod/',
        mirror: 'https://cj.lzcaiji.com/api.php/provide/vod',
        name: '量子资源（影视工厂）'
    },
    hongniu: {
        api: 'https://www.hongniuzy2.com/api.php/provide/vod',
        name: '红牛资源'
    },
    jinying: {
        api: 'https://jyzyapi.com/provide/vod',
        name: '金鹰资源'
    },
    huya: {
        api: 'https://www.huyaapi.com/api.php/provide/vod',
        name: '虎牙资源'
    },
    testSource: {
        api: 'https://www.example.com/api.php/provide/vod',
        name: '空内容测试源',
        adult: true
    },
    changzhang: {
        api: 'https://api.changzhang.tv/api.php/provide/vod',
        name: '厂长资源'
    },
    muji: {
        api: 'https://mujiziyuan00.com/api.php/provide/vod/',
        mirror: 'https://mujiziyuan01.com/api.php/provide/vod/',
        name: '母鸡资源'
    },
    lovedan: {
        api: 'https://lovedan.net/api.php/provide/vod',
        name: '艾旦影视'
    },
    yzzy: {
        api: 'https://api.yzzy-api.com/inc/apijson.php',
        mirror: 'https://api.1080zyku.com/inc/apijson.php',
        name: '优质资源'
    },
    xigua: {
        api: 'https://caiji.xgzyapi.com/api.php/provide/vod',
        name: '西瓜资源'
    },
    wsy: {
        api: 'https://api.wsyzy.net/api.php/provide/vod',
        indexOnly: true,
        name: 'WSY 资源'
    },
    maotai: {
        api: 'https://caiji.maotaizy.cc/api.php/provide/vod',
        indexOnly: true,
        name: '茅台资源'
    },
    dazhong: {
        api: 'https://cdn.dzzyapi.com/api.php/provide/vod',
        name: '大众资源'
    },
    // 这些站点通过公开分类目录建立本地片名索引，详情和播放仍由原站提供。
    yaya: {
        api: 'https://cj.yayazy.net/api.php/provide/vod',
        name: '鸭鸭资源',
        indexOnly: true
    },
    diyi: {
        api: 'https://caiji.diyizy.net/api.php/provide/vod',
        name: '第一资源',
        indexOnly: true
    },
    shandian: {
        api: 'https://xsd.sdzyapi.com/api.php/provide/vod',
        name: '闪电资源',
        indexOnly: true
    },
    kuaiche: {
        api: 'https://kuaichezy.com/api.php/provide/vod',
        mirror: 'https://caiji.kuaichezy.org/api.php/provide/vod',
        name: '快车资源',
        indexOnly: true
    },
    suoni: {
        api: 'https://suoniapi.com/api.php/provide/vod',
        name: '索尼资源',
        indexOnly: true
    },
    archive: {
        api: 'https://archive.org/advancedsearch.php',
        name: 'Internet Archive 公版馆藏',
        kind: 'archive',
        qualitySource: true,
        detail: 'https://archive.org'
    },
    loc: {
        api: 'https://www.loc.gov/collections/national-screening-room/',
        name: '国会图书馆国家放映室',
        kind: 'public-media',
        qualitySource: true,
        detail: 'https://www.loc.gov/collections/national-screening-room/'
    },
    blender: {
        api: 'https://video.blender.org/api/v1/video-channels/blender_open_movies/videos?count=100',
        name: 'Blender 开放电影',
        qualitySource: true
    },
    nasa: {
        api: 'https://svs.gsfc.nasa.gov/',
        name: 'NASA 4K 影像',
        qualitySource: true
    },
};

// 定义合并方法
function extendAPISites(newSites) {
    Object.assign(API_SITES, newSites);
}

// 暴露到全局
window.API_SITES = API_SITES;
window.extendAPISites = extendAPISites;


// 添加聚合搜索的配置选项
const AGGREGATED_SEARCH_CONFIG = {
    enabled: true,             // 是否启用聚合搜索
    timeout: 8000,            // 单个源超时时间（毫秒）
    maxResults: 10000,          // 最大结果数量
    parallelRequests: true,   // 是否并行请求所有源
    showSourceBadges: true    // 是否显示来源徽章
};

// 抽象API请求配置
const API_CONFIG = {
    search: {
        // 只拼接参数部分，不再包含 /api.php/provide/vod/
        path: '?ac=videolist&wd=',
        pagePath: '?ac=videolist&wd={query}&pg={page}',
        maxPages: 50, // 最大获取页数
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
            'Accept': 'application/json'
        }
    },
    detail: {
        // 只拼接参数部分
        path: '?ac=videolist&ids=',
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
            'Accept': 'application/json'
        }
    }
};

// 优化后的正则表达式模式
const M3U8_PATTERN = /\$https?:\/\/[^\s$#"'<>\\]+?\.m3u8(?:\?[^\s$#"'<>\\，。；、（）()]*)?/gi;

// 与采集脚本的 listing_type 对齐。只校正已核对过的站点和标签组合。
function listingType(source,item) {
    const type=String(item.type_name || '').trim();
    if (source!=='yinghua' && source!=='lzi') return type;
    const tags=String(item.vod_class || '').split(/[,，、/]/).map(t=>t.trim());
    const remarks=String(item.vod_remarks || '').trim();
    if (source==='yinghua' && type==='国产剧' && remarks==='全集' &&
        (tags.includes('短剧') || tags.includes('女频恋爱'))) return '短剧';
    if (source==='lzi' && (type==='海外动漫' || type==='欧美动漫') && remarks==='HD' &&
        /^[01]$/.test(item.vod_total) && tags.includes('动画') && !tags.includes('短片') &&
        !/第.+季|特别集|试播集/.test(item.vod_name)) return '动画电影';
    return type;
}

// 仅在字符串外把长整型编号转成文本，避免 JSON.parse 先把它舍入。
function parseCmsJson(text) {
    return JSON.parse(text.replace(/"vod_id"\s*:\s*(-?\d{16,})(?=\s*[,}])|"(?:\\.|[^"\\])*"/g,
        (match, id) => id ? '"vod_id":"' + id + '"' : match));
}

async function readCmsResponse(response) {
    return response.text ? parseCmsJson(await response.text()) : response.json();
}

// 地址大小写只按 URL 的域名规则处理，保留采集路径、密钥及其他参数的区别。
function cmsAddress(raw) {
    try {
        const url=new URL(raw);
        if (!/^https?:$/.test(url.protocol)) return '';
        url.hash='';
        url.pathname=url.pathname.replace(/\/+$/,'');
        return url.href;
    } catch { return ''; }
}

function cmsAddresses(site) {
    return [site?.api || site?.url,site?.mirror].map(cmsAddress).filter(Boolean);
}

// 镜像与主站共用影片编号，只有主站异常时才请求，避免重复搜索和重复计数。
async function requestCms(base, path, headers, signal, mirror) {
    async function read(endpoint, scoped) {
        const target=endpoint.split('#')[0];
        const proxy = PROXY_URL + encodeURIComponent(target+(target.includes('?') ? path.replace(/^\?/,'&') : path));
        const url = window.ProxyAuth?.addAuthToProxyUrl ? await window.ProxyAuth.addAuthToProxyUrl(proxy) : proxy;
        const response = await fetch(url, {headers,signal:scoped});
        if (!response.ok) throw new Error('接口请求失败 ' + response.status);
        const data = await readCmsResponse(response);
        if (!Array.isArray(data?.list) || (data.list.length && !data.list.some(item =>
            item?.vod_id!=null && typeof item.vod_name==='string' && item.vod_name.trim()))) {
            throw new Error('接口未返回影片列表');
        }
        return data;
    }
    if (!mirror) return read(base,signal);
    try {
        const scoped = globalThis.AbortSignal?.any ? AbortSignal.any([signal,AbortSignal.timeout(5000)]) : signal;
        return await read(base,scoped);
    } catch (error) {
        if (signal.aborted) throw error;
        return read(mirror,signal);
    }
}

function extractCmsStreams(text) {
    return [...new Set((String(text || '').match(M3U8_PATTERN) || []).map(token =>
        token.slice(1).replace(/&amp;/gi, '&').replace(/[,;]+$/, '')
    ))];
}

// 添加自定义播放器URL
const CUSTOM_PLAYER_URL = 'player.html'; // 使用相对路径引用本地player.html

// 增加视频播放相关配置
const PLAYER_CONFIG = {
    autoplay: true,
    allowFullscreen: true,
    width: '100%',
    height: '600',
    timeout: 15000,  // 播放器加载超时时间
    filterAds: true,  // 是否启用广告过滤
    autoPlayNext: true,  // 默认启用自动连播功能
    adFilteringEnabled: true, // 默认开启分片广告过滤
    adFilteringStorage: 'adFilteringEnabled' // 存储广告过滤设置的键名
};

// 增加错误信息本地化
const ERROR_MESSAGES = {
    NETWORK_ERROR: '网络连接错误，请检查网络设置',
    TIMEOUT_ERROR: '请求超时，服务器响应时间过长',
    API_ERROR: 'API接口返回错误，请尝试更换数据源',
    PLAYER_ERROR: '播放器加载失败，请尝试其他视频源',
    UNKNOWN_ERROR: '发生未知错误，请刷新页面重试'
};

// 添加进一步安全设置
const SECURITY_CONFIG = {
    enableXSSProtection: true,  // 是否启用XSS保护
    sanitizeUrls: true,         // 是否清理URL
    maxQueryLength: 100,        // 最大搜索长度
    // allowedApiDomains 不再需要，因为所有请求都通过内部代理
};

// 添加多个自定义API源的配置
const CUSTOM_API_CONFIG = {
    separator: ',',           // 分隔符
    maxSources: 5,            // 最大允许的自定义源数量
    testTimeout: 5000,        // 测试超时时间(毫秒)
    namePrefix: 'Custom-',    // 自定义源名称前缀
    validateUrl: true,        // 验证URL格式
    cacheResults: true,       // 缓存测试结果
    cacheExpiry: 5184000000,  // 缓存过期时间(2个月)
    adultPropName: 'isAdult' // 用于标记成人内容的属性名
};

// 隐藏内置黄色采集站API的变量
const HIDE_BUILTIN_ADULT_APIS = false;

// 仅处理明确标注的广告区间和广告分片，不破坏普通的不连续点、密钥及字节范围。
function filterAdsFromM3U8(text) {
    if (!text || !text.includes('#EXT-X-ENDLIST') || /#EXT-X-(KEY|BYTERANGE|MAP):/.test(text)) return text;
    const clean = text.replace(/^#EXT-X-CUE-OUT(?::[^\n]*)?\r?\n[\s\S]*?^#EXT-X-CUE-IN[^\n]*\n?/gm,'');
    const lines = clean.split(/\r?\n/);
    const result = [];
    for (let i=0; i<lines.length; i++) {
        if (lines[i].startsWith('#EXTINF:') && /(?:^|\/)(?:adjump|adsegment|advertisement)(?:\/|[-_.])/i.test(lines[i+1] || '')) {
            i++;
            continue;
        }
        result.push(lines[i]);
    }
    return result.some(line => line.startsWith('#EXTINF:')) ? result.join('\n') : text;
}
