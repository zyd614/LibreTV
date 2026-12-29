// 本设备媒体资料。与首页、播放器、直播共享，不记录密码和请求头。
const Library = (() => {
    let opening;
    const db = () => opening ||= new Promise((resolve, reject) => {
        const r = indexedDB.open('LibreTV-media', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('items');
        r.onerror = () => reject(r.error);
        r.onsuccess = () => resolve(r.result);
    });
    async function storage(method, key, value) {
        const database = await db();
        return new Promise((resolve, reject) => {
            const tx = database.transaction('items', method === 'get' ? 'readonly' : 'readwrite');
            const store = tx.objectStore('items');
            const req = method === 'clear' ? store.clear() : method === 'put' ? store.put(value, key) : store[method](key);
            tx.oncomplete = () => resolve(req.result);
            tx.onabort = () => reject(tx.error);
        });
    }
    const get = key => storage('get', key).catch(() => undefined);
    const put = (key, value) => storage('put', key, value);
    const remove = key => storage('delete', key);
    function read(key, fallback) {
        try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
    }
    function save(key, value) {
        localStorage.setItem(key, JSON.stringify(value));
    }
    const scripts = new Map();
    function loadScript(url) {
        if (!scripts.has(url)) scripts.set(url, new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = url;
            script.onload = resolve;
            script.onerror = () => { scripts.delete(url); reject(new Error('组件加载失败')); };
            document.head.append(script);
        }));
        return scripts.get(url);
    }
    function download(name, content, type = 'text/plain') {
        const a = document.createElement('a');
        a.download = name.replace(/[\\/:*?"<>|]/g, '_');
        a.href = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    }
    // HTTP 仅在用户主动选择直播原址时启用。其他调用（含订阅、海报）始终要求 HTTPS。
    function web(value, base) { return mediaAddress(value,base,false); }
    function mediaAddress(value, base, allowHttp=false) {
        if (typeof value !== 'string' || !value.trim()) return '';
        try {
            const u = new URL(value, base);
            const host = u.hostname.toLowerCase().replace(/\.$/, '');
            if ((u.protocol !== 'https:' && !(allowHttp===true && u.protocol==='http:')) || u.username || u.password || !host.includes('.') ||
                /^(?:0|10|127|169\.254|172\.(?:1[6-9]|2\d|3[01])|192\.168|100\.(?:6[4-9]|[78]\d|9\d|1[01]\d|12[0-7])|22[4-9]|23\d)\./.test(host) ||
                /\.(?:local|localhost|internal|lan)$/.test(host)) return '';
            return u.href;
        } catch { return ''; }
    }
    const plain = (value, max = 100) => String(value ?? '').replace(/[<>"'\\\r\n\u0000-\u001f]/g,'').trim().slice(0, max);
    function element(tag, text, cls) {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (cls) node.className = cls;
        return node;
    }
    function button(label, action) {
        const b = element('button', label);
        b.type = 'button';
        b.onclick = action;
        return b;
    }
    async function pool(list, limit, run, signal) {
        let index = 0;
        await Promise.all(Array.from({ length: Math.min(limit, list.length) }, async () => {
            while (index < list.length && !signal?.aborted) await run(list[index++]);
        }));
    }
    async function readText(response, max = 12 * 1024 * 1024) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        if (Number(response.headers.get('content-length')) > max) throw new Error('文件过大');
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let result = '', size = 0;
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if ((size += value.byteLength) > max) { await reader.cancel(); throw new Error('文件过大'); }
            result += decoder.decode(value, { stream: true });
        }
        return result + decoder.decode();
    }
    function cover(image, direct, mirror, unavailable) {
        if (!/^https?:\/\//i.test(direct)) return;
        const urls = [direct];
        if (web(mirror) && mirror !== direct) urls.push(mirror);
        if (localStorage.getItem('proxyCover') === 'true') urls.unshift('proxy');
        else urls.push('proxy');
        let index=0;
        const next = async () => {
            if (index === urls.length) {
                image.onerror = null;
                image.hidden = true;
                unavailable?.();
                return;
            }
            const url = urls[index++];
            try {
                image.src = url === 'proxy' ? await window.ProxyAuth.proxifyUrl(direct) : url;
            } catch { next(); }
        };
        image.onerror = next;
        next();
    }
    function history(items) {
        put('history',items).catch(() => {});
        save('viewingHistory',items);
    }
    function clear() { return storage('clear'); }
    return { get, put, remove, read, save, web, mediaAddress, plain, element, button, download, loadScript, pool, readText, history, clear, cover };

})();

const TVSettings = (() => {
    const health = Library.read('sourceHealth', {});
    const clamp = (key, low, high, fallback) => Math.min(high, Math.max(low, Number(localStorage.getItem(key)) || fallback));
    const cooldown = fail => (fail >= 8 ? 7 * 86400 : fail >= 5 ? 86400 : fail >= 3 ? 1800 : 0) * 1000;
    let refresh;
    function save() {
        try { Library.save('sourceHealth', health); } catch {}
        if (typeof updateSelectedApiCount==='function' && !refresh) {
            refresh=setTimeout(()=>{refresh=null;updateSelectedApiCount();},120);
        }
    }
    function record(id, ok, elapsed) {
        if (!ok && globalThis.navigator?.onLine===false) return;
        const fail = ok ? 0 : (health[id]?.fail || 0) + 1;
        const at = Date.now();
        health[id] = { ...health[id], fail, at, ms: elapsed, until: fail>=3 ? at+cooldown(fail) : 0 };
        save();
    }
    // 搜索接口恢复不能代表播放器恢复。同一部影片重复失败只计一次。
    function playback(id, filmId, result) {
        if (!filmId || id==='candidate' || globalThis.navigator?.onLine===false) return;
        const info=health[id] ||= {};
        const at=Date.now();
        if (result?.playing) {
            info.play={at,width:result.width,height:result.height,failed:[],until:0};
            info.fail=info.until=0;
        } else {
            const previous=info.play;
            const failed=at-(previous?.at||0)>8*86400000 ? [] : previous.failed;
            if (failed.includes(String(filmId))) return;
            const ids=[String(filmId),...failed].slice(0,8);
            info.play={at,failed:ids,until:ids.length>=3 ? at+cooldown(ids.length) : 0};
        }
        save();
    }
    function until(id) {
        // 目录源不使用关键词接口，忽略旧版本累计的关键词接口错误。
        return Math.max(API_SITES[id]?.indexOnly ? 0 : health[id]?.until || 0,health[id]?.play?.until || 0);
    }
    function paused(id) {
        return localStorage.getItem('pauseBadSources') !== 'false' && until(id)>Date.now();
    }
    function active(ids) {
        const used=new Set(),result=[];
        for (const id of ids) {
            if (paused(id)) continue;
            const site=API_SITES[id] || (/^custom_\d+$/.test(id) && getCustomApiInfo(id.slice(7)));
            if (!site) continue;
            const urls=cmsAddresses(site);
            if (urls.some(url=>used.has(url))) continue;
            for (const url of urls) used.add(url);
            result.push(id);
        }
        return result;
    }
    function restore(id) {
        if (id) delete health[id];
        else for (const key of Object.keys(health)) delete health[key];
        save();
    }
    function removeCustom(index,last) {
        for (let i=index;i<=last;i++) {
            const next=health['custom_'+(i+1)];
            if (i<last && next) health['custom_'+i]=next;
            else delete health['custom_'+i];
        }
        save();
    }
    return { record, playback, active, paused, until, restore, removeCustom, health, timeout: () => clamp('sourceSeconds', 3, 60, 10) * 1000,
        pages: () => clamp('sourcePages', 1, 50, 5) };
})();
window.TVSettings = TVSettings;

if (!localStorage.getItem('viewingHistory')) {
    Library.get('history').then(items => {
        if (Array.isArray(items) && !localStorage.getItem('viewingHistory')) {
            Library.save('viewingHistory',items);
            window.HomeFilms?.resume();
            if (document.querySelector('#historyPanel.show')) loadViewingHistory();
        }
    });
}
