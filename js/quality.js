// 点播和直播共用。菜单来自 HLS 清单，当前分辨率只读取视频解码尺寸。
function formatVideoResolution(width, height) {
    if (!width || !height) return '';
    const label = width >= 7680 && height >= 4320 ? '8K' :
        width >= 3840 && height >= 2160 ? '4K' : '';
    return (label ? label + ' · ' : '') + width + '×' + height;
}

function bindVideoQuality(video, hls, prefix, storageKey) {
    const status = document.getElementById(prefix + 'Resolution');
    const control = document.getElementById(prefix + 'Control');
    const select = document.getElementById(prefix + 'Select');
    const update = () => {
        status.textContent = formatVideoResolution(video.videoWidth, video.videoHeight);
    };
    status.textContent = '';
    control.style.display = 'none';
    select.replaceChildren(new Option('自动', '-1'));
    video.addEventListener('loadedmetadata', update);
    video.addEventListener('resize', update);

    function setup() {
        const levels = hls.levels.map((level, index) => ({
            index, width: level.width || 0, height: level.height || 0, bitrate: level.bitrate || 0
        })).sort((a, b) => b.height - a.height || b.bitrate - a.bitrate);

        if (levels.length < 2) return;
        let preference;
        try { preference = localStorage.getItem(storageKey); } catch {}
        for (const level of levels) {
            const { index, width, height, bitrate } = level;
            const rate = bitrate ? (bitrate / 1e6).toFixed(1) + ' Mbps' : '';
            let label = width >= 3840 && height >= 2160 ? '4K · ' + height + 'P' : height ? height + 'P' : '';
            if (width >= 7680 && height >= 4320) label = '8K · 4320P';
            if (label && levels.some(other => other !== level && other.height === height)) {
                label += ' · ' + (rate || '#' + (index + 1));
            }
            select.add(new Option(label || rate || '线路 ' + (index + 1), String(index)));
        }
        control.style.display = 'flex';
        const desired = Number(preference);
        const saved = desired > 0 && levels.find(l => l.height && l.height <= desired);
        if (saved) {
            select.value = String(saved.index);
            hls.loadLevel = saved.index;
        } else if (!preference && levels[0].width >= 3840 && levels[0].height >= 2160) {
            // 第一次优先尝试 4K，保留自动码率调节，慢网可以降档。
            hls.startLevel = levels[0].index;
        }
        select.onchange = () => {
            const i = Number(select.value);
            if (i !== -1 && !hls.levels[i]) return;
            hls.currentLevel = i;
            try { localStorage.setItem(storageKey, String(hls.levels[i]?.height || 'auto')); } catch {}
        };
    }
    if (hls) hls.on(Hls.Events.MANIFEST_PARSED, setup);
    return () => {
        video.removeEventListener('loadedmetadata', update);
        video.removeEventListener('resize', update);
        if (hls) hls.off(Hls.Events.MANIFEST_PARSED, setup);
        select.onchange = null;
        control.style.display = 'none';
        status.textContent = '';
    };
}
