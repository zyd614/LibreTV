// 分支与上游独立发布。只在用户查看版本时查询，避免首屏请求已经移除的 VERSION.txt。
document.addEventListener('DOMContentLoaded', () => {
    const footer = document.querySelector('.footer p');
    if (!footer) return;
    const link = document.createElement('a');
    link.href = 'https://github.com/zyd614/LibreTV';
    link.rel = 'noopener noreferrer';
    link.target = '_blank';
    link.className = 'text-sm text-gray-500';
    link.textContent = 'LibreTV · Pages 版';
    let checked = false;
    async function inspect() {
        if (checked) return;
        checked = true;
        try {
            const url = 'https://raw.githubusercontent.com/LibreSpark/LibreTV/main/package.json';
            const response = await fetch(url, { signal: AbortSignal.timeout(4500), credentials:'omit' });
            if (!response.ok) return;
            const {version} = await response.json();
            if (/^\d+\.\d+\.\d+$/.test(version)) link.textContent += ' · 上游 v'+version;
        } catch { /* 离线时仍显示分支名称 */ }
    }
    link.addEventListener('mouseenter', inspect);
    link.addEventListener('focus', inspect);
    footer.after(link);
});
