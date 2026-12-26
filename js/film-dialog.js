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
