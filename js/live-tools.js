const LiveTools = (() => {
    const { element, button, read, save, web, download } = Library;
    const favorites = new Set(read('liveFavorites', []));
    const status = read('liveHealth', {});
    const key = channel => channel.url || channel.page;
    let version = 0;
    function xmlTime(value) {
        const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{4})?/.exec(value);
        if (!m) return NaN;
        const [, y, mo, d, h, min, sec = '00', zone = '+0800'] = m;
        return Date.parse(y+'-'+mo+'-'+d+'T'+h+':'+min+':'+sec+zone.slice(0,3)+':'+zone.slice(3));
    }
    async function readGuide(url) {
        const cached = await Library.get('guide:' + url);
        if (cached && Date.now() - cached.at < 3 * 3600000) return cached.programs;
        const response = await fetch(url, { signal: AbortSignal.timeout(15000), credentials:'omit', referrerPolicy:'no-referrer' });
        if (!response.ok) throw new Error('节目单加载失败');
        const zipped = /\.gz(\?|$)/i.test(url) && !response.headers.get('Content-Encoding');
        const doc = new DOMParser().parseFromString(await Library.readText(
            zipped ? new Response(response.body.pipeThrough(new DecompressionStream('gzip'))) : response, 32*1024*1024
        ), 'application/xml');
        const programs = Object.create(null);
        for (const node of doc.querySelectorAll('programme')) {
            const start = xmlTime(node.getAttribute('start'));
            const stop = xmlTime(node.getAttribute('stop'));
            if (!(stop > Date.now() && start < Date.now()+86400000)) continue;
            const id = node.getAttribute('channel');
            (programs[id] ||= []).push({ start, stop, title: node.querySelector('title')?.textContent || '' });
        }
        for (const node of doc.querySelectorAll('channel')) {
            const list = programs[node.id];
            const name = node.querySelector('display-name')?.textContent;
            if (list && name) programs[name] = list;
        }
        await Library.put('guide:' + url, { at:Date.now(), programs }).catch(() => {});
        return programs;
    }
    let ticker;
    async function guide(channel) {
        const target = document.getElementById('liveGuideNow');
        const currentVersion = ++version;
        clearInterval(ticker);
        target.replaceChildren();
        if (!web(channel?.epg)) return;
        try {
            const programs = await readGuide(channel.epg);
            if (currentVersion !== version) return;
            const entries = [channel.tvg,channel.name].map(k => programs[k]).find(Array.isArray) || [];
            entries.sort((a,b) => a.start-b.start);
            const render = () => {
                const now = Date.now();
                const current = entries.find(p => p.start <= now && now < p.stop);
                const next = entries.find(p => p.start > now);
                target.replaceChildren();
                if (current) {
                    const bar = element('progress');
                    bar.value = now-current.start;
                    bar.max = current.stop-current.start;
                    target.append(element('span','正在播出　'+current.title),bar);
                }
                if (next) target.append(element('span','接下来　'+new Date(next.start).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})+' '+next.title));
                if (!current && !next) target.textContent = '暂无匹配节目';
            };
            render();
            ticker = setInterval(render, 60000);
        } catch { if (currentVersion===version) target.textContent='未能加载节目单'; }
    }
    async function probe(channel, signal) {
        const options = { signal, referrerPolicy:'no-referrer', credentials:'omit' };
        let url = channel.url;
        if (!channel.flv) {
            for (let n=0; n<3; ++n) {
                const response = await fetch(url,options);
                const text = await Library.readText(response, 1024*1024);
                if (!text.includes('#EXTM3U')) throw new Error('无效清单');
                const path = text.split(/\r?\n/).find(line => line.trim() && !line.trim().startsWith('#'));
                url = web(path, response.url);
                if (!url) throw new Error('缺少分片');
                if (text.includes('#EXTINF:')) break;
            }
        }
        const segment = await fetch(url,options);
        if (!segment.ok || /text\/html/.test(segment.headers.get('content-type'))) throw new Error('无分片');
        const reader = segment.body.getReader();
        try {
            const chunk = await reader.read();
            if (!chunk.value?.byteLength) throw new Error('分片为空');
        } finally { await reader.cancel(); }
    }
    function mount(getList, getSelected, redraw, tune) {
        const id = s => document.getElementById(s);
        let filterFav = false;
        let previous;
        const fav = id('liveFavorite');
        function drawFavorite() {
            const active = favorites.has(key(getSelected()));
            fav.textContent = active ? '★ 已收藏' : '☆ 收藏';
            fav.setAttribute('aria-pressed',String(active));
        }
        fav.onclick = () => {
            const value = key(getSelected());
            if (favorites.has(value)) favorites.delete(value);
            else favorites.add(value);
            save('liveFavorites', [...favorites]);
            drawFavorite();
            redraw();
        };
        id('liveFavorites').onclick = () => {
            filterFav = !filterFav;
            id('liveFavorites').setAttribute('aria-pressed', String(filterFav));
            redraw();
        };
        id('livePrevious').onclick = () => { if (previous) tune(previous); };
        id('liveExport').onclick = () => {
            const filtered = getList().filter(c => c.url);
            if (filtered.length) download('LibreTV.m3u', Feeds.toM3U(filtered), 'audio/x-mpegurl');
            else id('liveProbeState').textContent = '此分类没有可导出的直连频道';
        };
        let job;
        const cancel = () => job?.abort();
        id('liveDialog').addEventListener('close', () => { cancel(); guide(null); });
        id('liveProbe').onclick = async () => {
            if (job) return cancel();
            const targets = getList().filter(c => c.url);
            if (!targets.length) return;
            const button = id('liveProbe');
            const output = id('liveProbeState');
            job = new AbortController();
            let finished=0, ok=0;
            button.textContent = '停止';
            output.textContent = '检测中…';
            await Library.pool(targets, 3, async channel => {
                const start=performance.now();
                const task = new AbortController();
                const off = () => task.abort();
                job.signal.addEventListener('abort',off,{once:true});
                const timer = setTimeout(off,9000);
                let ms = 0;
                try { await probe(channel, task.signal); ms = Math.max(1,Math.round(performance.now()-start)); }
                catch {} finally { clearTimeout(timer); job.signal.removeEventListener('abort',off); }
                if (job.signal.aborted) return;
                status[key(channel)]={ms,at:Date.now()};
                if (ms) ++ok;
                output.textContent = (++finished)+'/'+targets.length+' · 可达 '+ok;
            },job.signal);
            output.textContent = (job.signal.aborted?'已停止 · ':'')+ok+'/'+finished+' 可达';
            job = null;
            try { save('liveHealth', status); } catch {}
            button.textContent='检测';
            redraw();
        };
        return {
            visible: c => !filterFav || favorites.has(key(c)),
            change(old, current) {
                if (old?.url && old!==current) previous=old;
                id('livePrevious').disabled = !previous;
                drawFavorite();
                guide(current);
            },
            label(c) {
                const value = status[key(c)];
                return value && Date.now()-value.at<21600000 ? (value.ms ? value.ms+'ms' : '未连通') : '';
            },
            favorite: c => favorites.has(key(c))
        };
    }
    return { mount, xmlTime };
})();
