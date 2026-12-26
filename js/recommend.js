(() => {
    const id = key => document.getElementById(key);
    const root = document.documentElement;
    id('themeToggle').onclick = () => {
        root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
        localStorage.setItem('homeTheme',root.dataset.theme);
    };
    const selector = id('recommendSource');
    const tabs = id('recommendTabs');
    const posters = id('douban-results');
    const more = id('loadPosters');
    const sources = ['douban','calendar','rank'];
    const chosen = localStorage.getItem('recommendSource');
    selector.value = sources.includes(chosen) ? chosen : 'douban';
    const source = () => selector.value;
    const ranks = new Map([
        ['电影周榜','douban/weekly/movie'], ['华语剧','douban/weekly/tv_chinese'],
        ['全球剧','douban/weekly/tv_global'], ['国内综艺','douban/weekly/show_chinese'],
        ['国外综艺','douban/weekly/show_global'], ['百度热播','baidu/teleplay']
    ]);
    const week = ['周一','周二','周三','周四','周五','周六','周日'];
    let day = (new Date().getDay()+6)%7;
    let chart = '电影周榜';
    const cache = new Map();
    let offset = 0;

    function showMore(visible, start) {
        more.hidden = !visible || source() !== 'douban';
        more.disabled = false;
        more.textContent = '加载更多影片';
        offset = start;
    }
    more.onclick = async () => {
        if (more.hidden || more.disabled) return;
        const current = recommendationRequest;
        more.disabled = true;
        more.textContent = '加载中…';
        const start = offset + doubanPageSize;
        const params = new URLSearchParams({ type:doubanMovieTvCurrentSwitch, tag:doubanCurrentTag,
            sort:'recommend', page_limit:doubanPageSize, page_start:start });
        try {
            const data = await fetchDoubanData('https://movie.douban.com/j/search_subjects?'+params);
            if (current!==recommendationRequest) return;
            if (data.subjects?.length) renderDoubanCards(data,posters,true);
            showMore(data.subjects?.length >= doubanPageSize,start);
        } catch {
            more.disabled=false;
            more.textContent='重试';
        }
    };
    if ('IntersectionObserver' in window) new IntersectionObserver(entries => {
        if (entries[0].isIntersecting && localStorage.getItem('loadMorePosters') !== 'false' &&
            more.textContent !== '重试' && !id('liveDialog').open) more.click();
    },{rootMargin:'130px'}).observe(more);

    function paint() {
        const standard = source()==='douban';
        document.querySelector('#doubanArea .media-switch').hidden=!standard;
        id('douban-tags').parentElement.hidden=!standard;
        id('douban-refresh').hidden=!standard;
        tabs.hidden=standard;
        tabs.replaceChildren();
        more.hidden=true;
        if (standard) return;
        const calendar=source()==='calendar';
        const labels=calendar ? week : [...ranks.keys()];
        labels.forEach((label,i) => {
            const btn=Library.button(label,()=>{
                if (calendar) day=i;
                else chart=label;
                load();
            });
            btn.setAttribute('aria-pressed',String(calendar ? day===i : chart===label));
            tabs.append(btn);
        });
    }
    async function catalog(url) {
        if (cache.has(url) && Date.now()-cache.get(url).time < 600000) return cache.get(url).data;
        let data;
        try {
            const response=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(6000)});
            if (!response.ok) throw new Error('加载失败');
            data=await response.json();
        } catch {
            const fallback=await window.ProxyAuth.proxifyUrl(url);
            const response=await fetch(fallback,{signal:AbortSignal.timeout(10000)});
            if (!response.ok) throw new Error('加载失败');
            data=await response.json();
        }
        cache.set(url,{time:Date.now(),data});
        return data;
    }
    async function load() {
        const seq=++recommendationRequest;
        paint();
        posters.removeAttribute('aria-busy');
        window.ensurePasswordProtection();
        if (source()==='douban') {
            doubanPageStart=0;
            return renderRecommend(doubanCurrentTag,doubanPageSize,0);
        }
        posters.replaceChildren(Library.element('p','加载中…','feature-help'));
        try {
            const calendar=source()==='calendar';
            const result=await catalog(calendar ? 'https://api.bgm.tv/calendar' : 'https://60s.crystelf.top/v2/'+ranks.get(chart));
            if (seq!==recommendationRequest) return;
            const entries=calendar ? result.find(v=>v.weekday.id===day+1)?.items : result.data;
            if (!entries?.length) throw new Error();
            const subjects=entries.map(v=>({
                title: calendar ? (v.name_cn || v.name) : v.title,
                cover:calendar ? v.images?.large || v.images?.common : v.cover,
                alternateCover: calendar ? v.images?.common : v.cover_proxy,
                url:v.url, rate:calendar ? v.rating?.score : v.rating
            }));
            renderDoubanCards({subjects},posters);
        } catch {
            if (seq===recommendationRequest) posters.replaceChildren(Library.button('内容暂不可用，点击重试',load));
        }
    }
    selector.onchange=()=>{localStorage.setItem('recommendSource',source());load();};
    paint();
    window.Recommendations={source, load, showMore};
})();
