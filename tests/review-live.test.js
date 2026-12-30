import assert from 'node:assert/strict';
import test from 'node:test';
import { probe, review, samples } from '../scripts/review-live.mjs';

const france = samples.find(([name]) => name === 'France 24 英语');
const zhejiang = samples.find(([name]) => name === '浙江卫视');
const pause = async () => {};
const playlist = (n, file = n + '.ts') =>
    '#EXTM3U\n#EXT-X-TARGETDURATION:5\n#EXT-X-MEDIA-SEQUENCE:' + n + '\n#EXTINF:5,\n' + file;
const master = url => '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2800000\n' + url;
const responses = (...list) => async () => new Response(list.shift());

test('直播巡检只取同站清单，观察到序号推进才通过', async () => {
    const paths = [];
    const fetch = responses(master('line.m3u8'), playlist(5), playlist(6));
    await probe(france, async (url, options) => {
        assert.equal(options.redirect, 'manual');
        assert.equal(options.credentials, 'omit');
        paths.push(url.pathname);
        return fetch();
    }, pause);
    assert.equal(paths.length, 3);
    assert.match(paths[1], /\/line\.m3u8$/);
    assert.equal(paths[1], paths[2]);
    await assert.rejects(probe(france, responses(playlist(5, 'abc.ts?a'), playlist(5, 'abc.ts?b')), pause), /未观察/);
});

test('过期浙江分片、点播、结束清单、非清单与超限响应都不能当作直播', async () => {
    await assert.rejects(probe(zhejiang, responses(playlist(7, '1600000000000.ts')), pause), /时间过期/);
    for (const text of [playlist(7) + '\n#EXT-X-ENDLIST', '#EXTM3U\n#EXT-X-PLAYLIST-TYPE:VOD']) {
        await assert.rejects(probe(france, responses(text), pause), /已结束或为点播/);
    }
    await assert.rejects(probe(france, responses('<html>'), pause), /格式异常/);
    await assert.rejects(probe(france, responses('a'.repeat(262145)), pause), /过大/);
});

test('巡检拒绝外站、非 HTTPS、跳转和分片地址', async () => {
    for (const url of ['https://invalid.example/line.m3u8', 'http://live.france24.com/a.m3u8', 'first.ts']) {
        await assert.rejects(probe(france, responses(master(url)), pause), /非指定/);
    }
    await assert.rejects(probe(france, async () => new Response(null, { status: 302 }), pause), /HTTP 302/);
});

test('单条超时保留上次成功时间，不影响其他频道，不打印地址', async () => {
    const history = { 浙江卫视: '2026-01-01T00:00:00Z' };
    let sequence = 0;
    const rows = await review(history, async url => {
        if (url.host === zhejiang[1]) throw new DOMException('timeout', 'TimeoutError');
        if (url.host !== france[1]) throw new Error('https://other.example/?secret');
        return new Response(playlist(++sequence));
    }, pause);
    assert.match(rows.join('\n'), /浙江卫视.*请求超时.*2026-01-01/);
    assert.equal(history.浙江卫视, '2026-01-01T00:00:00Z');
    assert.ok(history[france[0]]);
    assert.doesNotMatch(rows.join('\n'), /secret/);
});
