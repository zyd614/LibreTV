function featureDialog(label) {
    const modal = Library.element('dialog', undefined, 'feature-dialog');
    const header = Library.element('header');
    const title = Library.element('h2',label);
    const close = Library.button('关闭', () => modal.close());
    header.append(title,close);
    const content = Library.element('section');
    modal.append(header,content);
    document.body.append(modal);
    modal.addEventListener('close', () => modal.remove(), {once:true});
    modal.showModal();
    return { modal, content };
}

function showYouTubeFilm(film, start = 0) {
    const {modal, content} = featureDialog(film.name + ' · ' + film.year);
    modal.classList.add('youtube-dialog');
    modal.setAttribute('aria-label',film.name);
    const frame = Library.element('iframe');
    frame.title = film.name + ' · YouTube 播放器';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    const bar = Library.element('div',undefined,'youtube-info');
    const info = Library.element('span');
    const retry = Library.button('重试', () => load(current));
    const startAt = Math.max(0, Math.floor(start));
    let current;
    function load(version) {
        current = version;
        info.textContent = 'YouTube · ' + version.channel + ' · 最高 ' + version.resolution;
        frame.src = 'https://www.youtube.com/embed/' + encodeURIComponent(version.id) + '?autoplay=1&playsinline=1&rel=0&start=' + startAt;
    }
    bar.append(info);
    if (film.backup) {
        const swap = Library.button('换备用线路', () => {
            load(current === film ? film.backup : film);
            swap.textContent = current === film ? '换备用线路' : '换回主线路';
        });
        bar.append(swap);
    }
    bar.append(retry);
    const help = Library.element('p','在播放器设置中选择画质。播放需要能访问 YouTube，部分地区可能受限。','feature-help');
    load(film);
    content.append(frame,bar,help);
    modal.addEventListener('close', () => frame.remove(), {once:true});
    return modal;
}
