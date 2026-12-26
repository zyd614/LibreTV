function featureDialog(label,closeLabel='关闭') {
    const modal = Library.element('dialog', undefined, 'feature-dialog');
    modal.setAttribute('aria-label',label);
    const header = Library.element('header');
    const title = Library.element('h2',label);
    const close = Library.button(closeLabel, () => modal.close());
    header.append(title,close);
    const content = Library.element('section');
    modal.append(header,content);
    document.body.append(modal);
    modal.addEventListener('close', () => {
        // 关闭即刻释放焦点和播放器，原生对话框仅等待自身的淡出效果。
        const fade=modal.getAnimations?.().find(effect=>effect.transitionProperty==='opacity');
        if (fade) fade.finished.then(()=>modal.remove(),()=>modal.remove());
        else modal.remove();
    }, {once:true});
    modal.showModal();
    return { modal, content };
}
