// 仅在当前标签页传递已获取的影片资料，避免播放前重复请求详情。
const FilmInfo = (() => {
    const key = 'libretv:film';
    const clean = value => String(value || '').replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;|　/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

    function save(source, id, info = {}, item = {}) {
        if (!source || !id || !info) return;
        const film = {
            source,
            id: String(id),
            cover: String(info.cover || item.vod_pic || ''),
            type: clean(info.type || item.type_name),
            episodeNumbers: info.episodeNumbers,
            episodeLabels: info.episodeLabels,
            multipleLines: info.multipleLines,
            // 只保留同名搜索命中的编号和年份，不缓存播放地址。
            matches: item.alternatives?.map(({source_code,vod_id,vod_name,vod_year,type_name}) =>
                ({source_code,vod_id,vod_name,vod_year,type_name})),
            year: clean(info.year || item.vod_year),
            area: clean(info.area || item.vod_area),
            remarks: clean(info.remarks || item.vod_remarks),
            director: clean(info.director || item.vod_director),
            actor: clean(info.actor || item.vod_actor),
            desc: clean(info.desc || item.vod_content || item.vod_blurb).slice(0, 3000)
        };
        try { sessionStorage.setItem(key, JSON.stringify(film)); } catch {}
        return film;
    }

    function load(source, id) {
        try {
            const film = JSON.parse(sessionStorage.getItem(key));
            if (film && film.source === source && film.id === String(id)) return film;
        } catch {}
        return null;
    }

    function display(film) {
        if (!film) return;
        const cover = document.getElementById('filmCover');
        if (/^https?:\/\//i.test(film.cover)) {
            cover.onload = () => {
                cover.hidden = false;
                const loading = document.getElementById('player-loading');
                const backdrop='url(' + JSON.stringify(cover.currentSrc) + ')';
                loading.style.setProperty('--cover',backdrop);
                document.body.style.setProperty('--cinema-cover',backdrop);
            };
            cover.onerror = () => window.loadProxiedImage?.(cover, film.cover);
            cover.src = film.cover;
        }

        function set(id, value, label = '') {
            const el = document.getElementById(id);
            el.hidden = !value;
            el.textContent = value ? label + value : '';
        }
        set('filmMeta', [film.year, film.area, film.type==='4K电影'?'电影':film.type].filter(v => v && v !== '0').join(' · '));
        set('filmStatus', /^(?:更新|更新至)?4K$/i.test(film.remarks)?'':film.remarks);
        set('filmDirector', film.director, '导演　');
        set('filmCast', film.actor, '主演　');
        set('filmSynopsis', film.desc);
        document.getElementById('filmInfo').hidden = !(film.desc || film.director || film.actor);

        const synopsis = document.getElementById('filmSynopsis');
        const more = document.getElementById('expandSynopsis');
        const measure = () => {
            more.hidden = !synopsis.classList.contains('expanded') && synopsis.scrollHeight <= synopsis.clientHeight + 1;
        };
        more.onclick = () => {
            const expanded = synopsis.classList.toggle('expanded');
            more.setAttribute('aria-expanded', String(expanded));
            more.textContent = expanded ? '收起简介' : '展开简介';
        };
        measure();
        window.addEventListener('resize', measure);
    }

    async function show(source, id) {
        if (!source || !id) return;
        const cached = load(source, id);
        if (cached) return display(cached);
        // 分享链接没有上一页的缓存，播放启动后再补充资料。
        if (!Object.hasOwn(API_SITES, source) || !/^[\w-][\w.-]*$/.test(id)) return;
        try {
            const params = new URLSearchParams({ source, id });
            const response = await fetch('/api/detail?' + params);
            const { videoInfo } = await response.json();
            if (videoInfo) display(save(source, id, videoInfo));
        } catch { /* 资料缺失不影响播放 */ }
    }

    // 选集页和播放页显示同一个集号。多语言版、修复版等非集号标签仅用于显示。
    function episodeLabel(meta,index) {
        const number=meta?.episodeNumbers?.[index];
        if (Number.isInteger(number) && number>0) return number;
        const label=meta?.episodeLabels?.[index];
        return typeof label==='string' && /^[\u4e00-\u9fa5a-zA-Z0-9 ·_-]{1,12}$/.test(label) ? label : index+1;
    }
    return { save, load, show, episodeLabel };
})();
