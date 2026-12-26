import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

function setup() {
    const ctx=vm.createContext({TextDecoder});
    for (const script of ['quality','player-tracks']) {
        vm.runInContext(readFileSync(new URL('../js/'+script+'.js',import.meta.url),'utf8'),ctx);
    }
    return {ctx,tracks:vm.runInContext('PlayerTracks',ctx)};
}

test('解析双语 SRT，保留换行，去除排版和外部元素，忽略错误时间',()=>{
    const {tracks}=setup();
    const cues=tracks.parse('\uFEFF1\r\n00:00:02,250 --> 00:00:04,500\r\n<i>你好</i>\r\nHello<img src="x">\r\n\r\n'+
        '2\n00:01:00,000 --> 00:00:20,000\n倒序时间\n\n3\n00:00:05,000 --> 00:00:09,100\n{\\an8}再见');
    assert.equal(cues.length,2);
    assert.equal(cues[0].text,'你好\nHello');
    assert.equal(cues[0].start,2.25);
    assert.equal(cues[0].end,4.5);
    assert.equal(cues[1].text,'再见');
});

test('WebVTT 兼容分钟格式、标识符和位置参数，忽略 NOTE 和无效文件',()=>{
    const {tracks}=setup();
    const cues=tracks.parse('WEBVTT\n\nNOTE internal\n00:01.000 --> 00:08.000\n备注\n\nscene-a\n01:02.123 --> 01:05.400 line:0\n字幕');
    assert.equal(cues.length,1);
    assert.equal(cues[0].start,62.123);
    assert.equal(cues[0].text,'字幕');
    assert.throws(()=>tracks.parse('WEBVTT\n\n00:80.000 --> 00:84.000\n错误'),/有效时间轴/);
    assert.throws(()=>tracks.parse('not subtitle'),/有效时间轴/);
});

test('字幕文件可读取 UTF-8、带字节序标记的 UTF-16 与常见简中编码',()=>{
    const {tracks}=setup();
    assert.equal(tracks.decode(new TextEncoder().encode('中文').buffer),'中文');
    assert.equal(tracks.decode(new Uint8Array([255,254,45,78,135,101]).buffer),'中文');
    assert.equal(tracks.decode(new Uint8Array([254,255,78,45,101,135]).buffer),'中文');
    assert.equal(tracks.decode(new Uint8Array([0xd6,0xd0,0xce,0xc4]).buffer),'中文');
});

test('跨集按语言和轨道名恢复，缺失时不误选其他语言或强制字幕',()=>{
    const {tracks}=setup();
    const wanted={name:'原声',lang:'en'};
    const list=[{language:'zh',label:'原声'},{language:'en',label:'解说'},{lang:'EN',name:'原声'}];
    assert.equal(tracks.preferred(list,wanted),2);
    assert.equal(tracks.preferred([{lang:'en',name:'英语'}],wanted),0);
    assert.equal(tracks.preferred([{lang:'en',name:'对白提示',forced:true}],wanted),-1);
    assert.equal(tracks.preferred([{lang:'fr',name:'原声'}],wanted),-1);
    assert.equal(tracks.preferred(list,false),-1);
});

test('清单格式与实际尺寸分开，不能通过编码或 4K 字样推断 HDR',()=>{
    const {ctx}=setup();
    assert.equal(ctx.streamFormat({videoCodec:'hvc1.2.4.L153.B0',videoRange:'PQ'}),'HEVC · HDR PQ');
    assert.equal(ctx.streamFormat({attrs:{CODECS:'av01.0.08M.10','VIDEO-RANGE':'HLG'}}),'AV1 · HDR HLG');
    assert.equal(ctx.streamFormat({videoCodec:'hev1.1.6.L93.B0'}),'HEVC');
    assert.equal(ctx.streamFormat({name:'4K HDR',height:2160}),'');
    assert.equal(ctx.streamFormat({},'avc1.42c01e'),'H.264');
});

test('显示端报告标准动态范围时优先 SDR，保留单独提供的 HDR 片源和手动选择',()=>{
    const {ctx}=setup();
    const hdr={width:3840,height:2160,videoRange:'PQ',videoCodec:'hvc1.2.4.L153.B0',bitrate:8500000};
    const sdr={...hdr,videoRange:'SDR',bitrate:6000000};
    ctx.matchMedia=q=>({matches:q.includes('standard')});
    assert.equal(ctx.preferredUHDLevel([hdr,sdr]),1);
    assert.equal(ctx.preferredUHDLevel([hdr]),0);
    assert.equal(ctx.preferredUHDLevel([hdr,{...sdr,width:1920,height:1080}]),undefined);
    ctx.matchMedia=()=>({matches:true});
    assert.equal(ctx.preferredUHDLevel([hdr,sdr]),0);
});

test('兼容档仅从 H.264 非 HDR 轨选择，优先 1080p 以内最高档',()=>{
    const {ctx}=setup();
    const levels=[{videoCodec:'hvc1.2.4',height:2160},{videoCodec:'avc1.42c01f',height:1080,videoRange:'PQ'}];
    assert.equal(ctx.compatibleLevel(levels),-1);
    levels.push(...[720,2160,1080].map(height=>({height,videoCodec:'avc1.42c01f'})));
    assert.equal(ctx.compatibleLevel(levels),4);
    assert.equal(ctx.needsCompatibility(levels[4]),false);
    assert.equal(ctx.needsCompatibility(levels[0]),true);
});
