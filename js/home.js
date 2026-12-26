// 选片海报来自现有片库的公开影片资料。点击后按片名和年份查询用户启用的源。
window.HomeFilms = (() => {
    const picks=[
        ["浪浪山小妖怪", "2025", "於水", "https://www.mdzypic.com/upload/vod/20250807-1/493fb93e6156be9a47d164edf57f2fc6.jpg"],
        ["F1：狂飙飞车", "2025", "约瑟夫·科辛斯基", "https://ps.ryzypics.com/upload/vod/20250822-1/eef09fefe937e1da5868a7b889c6e927.webp"],
        ["镖人：风起大漠", "2026", "袁和平", "https://tu.iqiyizyimg.com/upload/vod/20260218-1/d72dbb94dfc70d9f8ca9a4c2987d9cb8.webp"],
        ["沙丘2", "2024", "丹尼斯·维伦纽瓦", "https://pic3.yzzyimg.online/upload/vod/2024-03-04/17095302911.jpg"],
        ["飞驰人生3", "2026", "韩寒", "https://www.mdzypic.com/upload/vod/20260218-1/f3947c403496f222b1efd1341b13425c.webp"],
        ["疯狂动物城2", "2025", "杰拉德·布什、拜伦·霍华德", "https://hongniuzyimage.com/cover/e1df947cd91d0078e88bccc57ac8ad2e.jpg"],
        ["捕风追影", "2025", "杨子", "https://image.jinyingimg.com/cover/d308e6b721da1a20041166e496f6f789.jpg"],
        ["你想活出怎样的人生", "2023", "宫崎骏", "https://pic.jegms.com/upload/vod/20240420-7/23c25218fd5ae498c1d2b121d1361175.jpg"],
        ["罗小黑战记2", "2025", "木头、顾杰", "https://www.mdzypic.com/upload/vod/20250725-1/fa5c33891d13f7f35902706f9ec1a23a.jpg"],
        ["浪浪人生", "2025", "马林", "https://image.jinyingimg.com/cover/61480825d688cbcde8c23aafedc5c701.jpg"],
        ["封神第二部：战火西岐", "2025", "乌尔善", "https://tu.iqiyizyimg.com/upload/vod/20250807-1/a5f0fd925fef4e65dded01db947948b5.jpg"],
        ["头脑特工队2", "2024", "凯尔西·曼", "https://ynztctv.com/upload/vod/20240820-10/2303acd7c89367d6cb825fe81637c8fb.jpg"]
    ];
    const {element,button}=Library;
    const id=name=>document.getElementById(name);
    const covers=new Map(picks.map(([title,year,,url])=>[title+'|'+year,url]));
    const sources=()=>TVSettings.active(selectedAPIs);
    let start=Math.floor((Date.now()+8*3600000)/86400000)%picks.length;
    let mounted=false,revision=0,refreshTimer,edition=0;

    async function draw() {
        const current=++edition;
        const cards=[],ready=[];
        const strip=id('posterRun');
        for (let n=0;n<4;n++) {
            const [name,year,director,url]=picks[(start+n)%picks.length];
            const item=button('',()=>{
                id('searchInput').value=name+' '+year;
                toggleClearButton();
                search();
            });
            item.className='pick';
            const frame=element('span',undefined,'jacket');
            const title=element('span',name);
            title.setAttribute('aria-hidden','true');
            const cover=element('img');
            cover.alt='';
            cover.decoding='async';
            cover.referrerPolicy='no-referrer';
            ready.push(new Promise(resolve=>{
                cover.onload=()=>{ frame.classList.add('has-image'); resolve(); };
                Library.cover(cover,url,undefined,resolve);
            }));
            frame.append(title,cover);
            item.append(frame,element('strong',name),element('small',year+'　'+director));
            item.title=name+' · '+year+' · '+director;
            cards.push(item);
        }
        if (strip.childElementCount) {
            // 换片时先保留当前画面一小会儿。连续点击只展示最后一组。
            let timer;
            await Promise.race([Promise.all(ready),new Promise(resolve=>{timer=setTimeout(resolve,420);})]);
            clearTimeout(timer);
            if (current!==edition) return;
        }
        strip.replaceChildren(...cards);
    }

    function line(film,n) {
        const item=button('',()=>showSourceChoices(film));
        const title=element('strong',film.vod_name);
        title.title=film.vod_name;
        item.className='film-index';
        const number=element('span',String(n+1).padStart(2,'0'));
        number.setAttribute('aria-hidden','true');
        item.append(number,title,element('small',film.genre||film.kind));
        return item;
    }

    async function show() {
        if (mounted || !window.isPasswordVerified() || window.isPasswordRequired()) return;
        mounted=true;
        draw();
        id('nextPicks').onclick=()=>{start=(start+(matchMedia("(max-width:630px)").matches?3:4))%picks.length;draw();};
        id('moreMovies').onclick=()=>OpenCatalog.open('电影');
        await arrivals();
    }
    async function arrivals() {
        const list=id('arrivalList');
        const turn=++revision;
        try {
            const films=await OpenCatalog.recent(sources(),'电影');
            if (turn!==revision) return;
            list.replaceChildren(...films.map((film,n)=>{
                const li=element('li');
                li.append(line(film,n));
                return li;
            }));
            if (!films.length) throw Error();
        } catch {
            if (turn!==revision) return;
            const li=element('li');
            li.append(button('打开片库查找影片',()=>OpenCatalog.open('电影')));
            list.replaceChildren(li);
        }
    }

    function refresh() {
        if (!mounted) return;
        clearTimeout(refreshTimer);
        revision++;
        refreshTimer=setTimeout(()=>{
            arrivals();
            const container=id('douban-results');
            if (container.querySelector('.catalog-backup')) {
                container.setAttribute('aria-busy','true');
                fallback(++recommendationRequest,container,doubanCurrentTag,doubanPageStart);
            }
        },250);
    }

    async function fallback(seq,container,tag,offset) {
        const current=()=>seq===recommendationRequest && container.hasAttribute('aria-busy');
        if (!current()) return;
        const kind=doubanMovieTvCurrentSwitch==='movie'?'电影':'剧集';
        let films=[];
        // 备用片单每页 12 部。仅热门电影需要避开上方的 6 部新片。
        const skip=kind==='电影' && tag==='热门' ? 6 : 0;
        const start=Math.floor(offset/doubanPageSize)*12+skip;
        try { films=await OpenCatalog.recent(sources(),kind,tag,start,12); } catch {}
        if (!current()) return;
        container.removeAttribute('aria-busy');
        const box=element('div',undefined,'catalog-backup');
        const caption=element('div',undefined,'desk-title');
        caption.append(element('p',films.length?'豆瓣暂未返回结果，以下来自站内片库。':'暂时没有匹配的影片。'),
            button('重试',()=>renderRecommend(tag,doubanPageSize,offset)));
        box.append(caption);
        if (films.length) {
            const grid=element('div',undefined,'backup-list');
            grid.append(...films.map(line));
            box.append(grid);
        } else box.append(button('浏览全部'+kind,()=>OpenCatalog.open(kind)));
        container.classList.remove('title-list');
        container.replaceChildren(box);
    }
    return {show,refresh,fallback,cover:film=>covers.get(film.vod_name+'|'+film.vod_year)};
})();
