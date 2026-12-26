// 仅供片库中验证过的 AVC / HEVC 蓝光文件。解封装和音频处理在浏览器内完成。
const DiscPlayer = (() => {
    // 保留解码后的 PCM 样本，将浏览器不能直接播放的音轨封装为 FLAC。
    function registerFlac(M, Flac) {
        class FlacEncoder extends M.CustomAudioEncoder {
            static supports(codec, config) {
                return codec === 'flac' && config.numberOfChannels <= 8;
            }
            init() {
                const { sampleRate, numberOfChannels } = this.config;
                this.encoder = Flac.create_libflac_encoder(sampleRate, numberOfChannels, 24, 2);
                this.header = [];
                this.frames = 0;
                const status = Flac.init_encoder_stream(this.encoder, (data, length, samples) => {
                    if (!samples) {
                        this.header.push(...data);
                        return;
                    }
                    const packet = new M.EncodedPacket(data.slice(), 'key', this.start + this.frames / sampleRate, samples / sampleRate);
                    const meta = this.frames ? undefined : {
                        decoderConfig: { codec:'flac', sampleRate, numberOfChannels, description:new Uint8Array(this.header) }
                    };
                    this.frames += samples;
                    this.onPacket(packet, meta);
                });
                if (status !== 0) throw new Error('FLAC 初始化失败');
            }
            encode(sample) {
                this.start ??= sample.timestamp;
                const pcm = new Int32Array(sample.numberOfFrames * sample.numberOfChannels);
                sample.copyTo(pcm, { format: 's32', planeIndex: 0 });
                // WebCodecs 以左对齐的 32 位整数给出样本，输入音轨最高 24 位。
                for (let i = 0; i < pcm.length; i++) pcm[i] >>= 8;
                if (!Flac.FLAC__stream_encoder_process_interleaved(this.encoder, pcm, sample.numberOfFrames)) {
                    throw new Error('音轨转换失败');
                }
            }
            flush() { Flac.FLAC__stream_encoder_finish(this.encoder); }
            close() { Flac.FLAC__stream_encoder_delete(this.encoder); }
        }
        M.registerEncoder(FlacEncoder);
    }

    let loading;
    function loadCodecs() {
        if (!loading) loading = (async () => {
            window.FLAC_SCRIPT_LOCATION = '/libs/disc/';
            await Promise.all([
                Library.loadScript('libs/disc/mediabunny.min.js?v=1.66.8'),
                Library.loadScript('libs/disc/libflac.min.wasm.js?v=5.6.0')
            ]);
            await Library.loadScript('libs/disc/mediabunny-dts.min.js?v=1.66.8');
            if (!Flac.isReady()) await new Promise(resolve => { Flac.onready = resolve; });
            MediabunnyDts.registerDtsDecoder();
            registerFlac(Mediabunny, Flac);
            return Mediabunny;
        })().catch(error => { loading = null; throw error; });
        return loading;
    }

    function changeBuffer(buffer, action) {
        return new Promise((resolve, reject) => {
            function end(e) {
                for (const key of ['updateend','abort','error']) buffer.removeEventListener(key, end);
                if (e.type === 'updateend') resolve();
                else reject(new Error('媒体缓冲中断'));
            }
            for (const key of ['updateend','abort','error']) buffer.addEventListener(key, end);
            try { action(); }
            catch (error) {
                for (const key of ['updateend','abort','error']) buffer.removeEventListener(key, end);
                reject(error);
            }
        });
    }

    // 这两份 AVC 原片在开放 GOP 中用 SEI 恢复点标记随机访问帧。
    // 仅接受 recovery_frame_cnt=0 且 exact_match_flag=1 的单字节载荷。
    function isRecoveryPoint(packet, annexB) {
        if (packet.type === 'key') return true;
        const data = packet.data;
        for (let i = annexB ? 3 : 4; i < Math.min(4096, data.length - 4); i++) {
            if (data[i] !== 6 || data[i+1] !== 6 || data[i+2] !== 1 ||
                (data[i+3] & 0xc0) !== 0xc0 || data[i+4] !== 0x80) continue;
            if (data[i-4] === 0 && data[i-3] === 0 && data[i-2] === 0 &&
                data[i-1] === (annexB ? 1 : 5)) return true;
            if (annexB && data[i-3] === 0 && data[i-2] === 0 && data[i-1] === 1) return true;
        }
        return false;
    }

    async function copyOpenGop(M, job, output, track, audio, first, offset) {
        const frames = new M.EncodedVideoPacketSource('avc');
        const sound = new M.AudioSampleSource({codec:'flac', bitrate:1024000});
        output.addVideoTrack(frames);
        output.addAudioTrack(sound);
        const decoderConfig = await track.getDecoderConfig();
        let audioStart = offset;
        if (!decoderConfig.description) {
            // 在 M2TS 中间切入时，首个 DTS-HD 扩展包可能缺少前面的核心帧。
            // 从下一组完整音频帧预解码，避免为定位音轨再次检索整部影片。
            const head = await new M.EncodedPacketSink(audio).getFirstPacket();
            if (!head) throw new Error('缺少蓝光音轨');
            const orphan = head.data[0] === 0x64 && head.data[1] === 0x58 &&
                head.data[2] === 0x20 && head.data[3] === 0x25;
            audioStart = orphan ? head.timestamp + 0.1 : undefined;
        }
        const samples = new M.AudioSampleSink(audio).samples(audioStart);
        await output.start();
        let audioTime = -Infinity;
        let initial = true;
        try {
            // 按时间交替写入，避免暂停时某条轨道继续向前拉取整部电影。
            for await (const packet of new M.EncodedPacketSink(track).packets(first)) {
                if (job.cancelled) return;
                if (packet.timestamp < first.timestamp) continue;
                const key = isRecoveryPoint(packet, !decoderConfig.description);
                await frames.add(packet.clone({
                    type: key ? 'key' : 'delta', timestamp:packet.timestamp - offset
                }), initial ? {decoderConfig} : undefined);
                initial = false;
                while (audioTime < packet.timestamp + packet.duration && !job.cancelled) {
                    const {value:sample, done} = await samples.next();
                    if (done) { audioTime = Infinity; break; }
                    try {
                        audioTime = sample.timestamp + sample.duration;
                        if (sample.timestamp < offset) continue;
                        sample.setTimestamp(sample.timestamp - offset);
                        await sound.add(sample);
                    } finally { sample.close(); }
                }
            }
            if (!job.cancelled) {
                for await (const sample of samples) {
                    try {
                        if (job.cancelled) return;
                        sample.setTimestamp(sample.timestamp - offset);
                        await sound.add(sample);
                    } finally { sample.close(); }
                }
                await output.finalize();
            }
        } finally { await samples.return(); }
    }

    function mount(video, file, onError) {
        let media, objectUrl, buffer, session, timer, origin, stopped = false;
        const metadata = new AbortController();
        const fail = error => {
            if (stopped) return;
            console.warn('蓝光播放中断', error.message);
            stop();
            onError();
        };

        function cancel() {
            const previous = session;
            session = null;
            if (!previous) return;
            previous.cancelled = true;
            previous.conversion?.cancel().catch(() => {});
            previous.output?.cancel().catch(() => {});
            previous.input?.dispose();
        }

        function stop() {
            stopped = true;
            metadata.abort();
            clearTimeout(timer);
            cancel();
            video.removeEventListener('seeking', seek);
            video.removeEventListener('seeked', ready);
            video.removeEventListener('loadeddata', ready);
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        }

        function ready() {
            if (!video.seeking) clearTimeout(timer);
        }

        function seek() {
            if (stopped || !buffer) return;
            const pos = video.currentTime;
            const ranges = buffer.buffered;
            for (let i=0; i<ranges.length; i++) {
                if (!session?.locating && ranges.start(i) <= pos && pos < ranges.end(i)) return;
            }
            start(pos).catch(fail);
        }

        // 通过同源鉴权代理发送 Range。每个请求重新签名，长片播放不复用过期参数。
        async function fetchRange(url, options) {
            const target = await ProxyAuth.proxifyUrl(String(url));
            const response = await fetch(target, { ...options, credentials:'omit', referrerPolicy:'no-referrer' });
            if (response.status !== 206) {
                await response.body?.cancel();
                throw new Error('源站未提供视频区间');
            }
            return response;
        }

        function openInput(M, base) {
            return new M.Input({
                formats: [M.MPEG_TS, M.MATROSKA],
                source: new M.UrlSource(file.url, {
                    requestInit: base ? {headers:{Range:'bytes=' + base + '-'}} : undefined,
                    fetchFn: fetchRange, maxCacheSize: 24 * 1024 * 1024,
                    getRetryDelay: n => n < 2 ? 0.5 : null
                })
            });
        }

        async function start(position) {
            cancel();
            clearTimeout(timer);
            timer = setTimeout(() => fail(new Error('蓝光加载超时')), 45000);
            const job = session = {locating:true};
            try {
                const M = await loadCodecs();
                if (stopped || session !== job) return;
                // M2TS 没有 MKV 的索引。先按码率定位，再依据实际时间戳校准至目标前的完整 GOP。
                const ts = /\.m2ts$/i.test(file.file);
                const rate = file.size / file.duration;
                let estimate = ts ? (position - 2.5) * rate : 0;
                let input, track, audio;
                for (let attempt = 0; attempt < 5; attempt++) {
                    const base = Math.max(0, Math.floor(estimate / 192) * 192);
                    input = job.input = openInput(M, base);
                    track = await input.getPrimaryVideoTrack();
                    audio = await input.getPrimaryAudioTrack();
                    if (session !== job) return;
                    if (!track || !audio || !['hevc','avc'].includes(await track.getCodec())) {
                        throw new Error('不支持该文件的音视频编码');
                    }
                    const timestamp = await input.getFirstTimestamp([track, audio]);
                    origin ??= timestamp;
                    const lead = origin + position - timestamp;
                    if (!base || (lead >= 1.5 && lead <= 6)) break;
                    if (attempt === 4) throw new Error('无法定位蓝光时间戳');
                    estimate = base + (lead - 2.5) * rate;
                    input.dispose();
                    if (session !== job) return;
                }
                if (session !== job) return;
                const mime = 'video/mp4; codecs="' + await track.getCodecParameterString() + ', flac"';
                if (!MediaSource.isTypeSupported(mime)) throw new Error('浏览器不支持此蓝光视频与 FLAC 音轨的组合');
                const packets = new M.EncodedPacketSink(track);
                let first;
                let from = origin;
                if (ts) {
                    for await (const packet of packets.packets()) {
                        if (isRecoveryPoint(packet, true)) { first = packet; break; }
                        if (packet.timestamp > origin + position + 2) break;
                    }
                } else {
                    first = await packets.getKeyPacket(origin + position, {verifyKeyPackets:!file.recoveryPoints})
                        ?? await packets.getFirstKeyPacket();
                }
                if (!first || first.timestamp > origin + position + 0.1) throw new Error('无法定位关键帧');
                if (position > 0) from = first.timestamp;
                if (session !== job) return;
                if (!buffer) {
                    buffer = media.addSourceBuffer(mime);
                    media.duration = file.duration;
                } else {
                    if (buffer.updating) await new Promise(resolve => buffer.addEventListener('updateend', resolve, {once:true}));
                    if (session !== job) return;
                    if (buffer.buffered.length) await changeBuffer(buffer, () => buffer.remove(0, Infinity));
                    if (session !== job) return;
                }
                job.locating = false;
                buffer.timestampOffset = from - origin;
                const target = new M.StreamTarget(new WritableStream({
                    async write({data}) {
                        // 限制预读，暂停时不持续拉取整部电影。
                        while (job === session && buffer.buffered.length &&
                            buffer.buffered.end(buffer.buffered.length-1) > video.currentTime + 12) {
                            await new Promise(resolve => setTimeout(resolve, 250));
                        }
                        if (job !== session) return;
                        const cutoff = video.currentTime - 10;
                        if (buffer.buffered.length && cutoff - buffer.buffered.start(0) > 5) {
                            await changeBuffer(buffer, () => buffer.remove(0, cutoff));
                        }
                        if (job === session) await changeBuffer(buffer, () => buffer.appendBuffer(data));
                    }
                }));
                const output = new M.Output({ format: new M.Mp4OutputFormat({
                    fastStart:'fragmented', minimumFragmentDuration:0.7
                }), target });
                if (file.recoveryPoints) {
                    job.output = output;
                    await copyOpenGop(M, job, output, track, audio, first, from);
                } else {
                    const conversion = job.conversion = await M.Conversion.init({
                        input, output, tracks:'primary', trim:{start:from}, copy:{shiftTolerance:Infinity},
                        audio:{codec:'flac'}
                    });
                    if (session !== job) return;
                    if (!conversion.isValid || output.tracks.length !== 2) throw new Error('缺少音视频轨道');
                    await conversion.execute();
                }
                if (session === job && media.readyState === 'open') media.endOfStream();
            } catch (error) {
                if (session === job) fail(error);
            } finally {
                job.input?.dispose();
            }
        }

        async function attach() {
            if (!window.MediaSource) throw new Error('不支持 MediaSource');
            timer = setTimeout(() => fail(new Error('原盘信息加载超时')), 15000);
            Object.assign(file, await QualitySources.discMetadata(file, metadata.signal));
            if (stopped) return;
            media = new MediaSource();
            objectUrl = URL.createObjectURL(media);
            video.addEventListener('loadeddata', ready, {once:true});
            video.addEventListener('seeked', ready);
            video.addEventListener('seeking', seek);
            media.addEventListener('sourceopen', () => {
                if (stopped) return;
                start(0).catch(fail);
                video.play().catch(() => {});
            }, {once:true});
            video.src = objectUrl;
        }
        attach().catch(fail);
        return stop;
    }
    return {mount};
})();
