// 在仓库根目录运行 node scripts/build-assets.mjs 后提交生成的 CSS 和 HTML。
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const args = ['--yes', 'tailwindcss@3.4.17', '--content', './*.html,./js/*.js', '--minify', '-o', './css/utilities.css'];
if (!process.argv.includes('--versions-only')) {
    if (process.platform === 'win32') {
        execFileSync('cmd.exe', ['/d', '/c', 'npx.cmd', ...args], { stdio:'inherit', windowsHide:true });
    } else execFileSync('npx', args, { stdio:'inherit' });
}
for (const page of ['index.html','player.html','about.html','watch.html']) {
    const html = readFileSync(page, 'utf8');
    const updated = html.replace(/"((?:js|css)\/[\w.-]+\.(?:css|js|json))(?:\?v=[\da-zA-Z.]+)?"/g, (_, file) => {
        const data = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
        const version = createHash('sha256').update(data).digest('hex').slice(0,10);
        return '"' + file + '?v=' + version + '"';
    });
    if (html !== updated) writeFileSync(page, updated);
}
