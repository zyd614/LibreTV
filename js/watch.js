// 已收藏的旧链接仍可用，不再让跳转页占用浏览历史。
const playerPage = new URL('player.html', location.origin);
playerPage.search = location.search;
if (!playerPage.searchParams.has('returnUrl')) {
    const back = playerPage.searchParams.get('back') || document.referrer || '/';
    let previous = '/';
    try {
        const page = new URL(back, location.origin);
        if (page.origin === location.origin) previous = page.href;
    } catch {}
    playerPage.searchParams.set('returnUrl', encodeURIComponent(previous));
}
document.getElementById('manual-redirect').href = playerPage.href;
location.replace(playerPage.href);
