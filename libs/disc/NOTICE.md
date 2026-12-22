# 蓝光播放器的第三方组件

下列浏览器发行文件按需加载，内容与对应的 npm 发行版一致。播放器调用代码在 [js/disc.js](../../js/disc.js)。

| 文件 | 版本与源码 | 许可 |
| --- | --- | --- |
| mediabunny.min.js | [mediabunny 1.66.8](https://www.npmjs.com/package/mediabunny/v/1.66.8) 的 dist/bundles/mediabunny.min.cjs，仅修改文件扩展名 | [MPL 2.0](MPL-2.0.txt) |
| mediabunny-dts.min.js | [@mediabunny/dts 1.66.8](https://www.npmjs.com/package/@mediabunny/dts/v/1.66.8) 的 dist/bundles/mediabunny-dts.min.js | [MPL 2.0](MPL-2.0.txt) 和下述 FFmpeg 许可 |
| libflac.min.wasm.js、libflac.min.wasm.wasm | [libflacjs 5.6.0](https://www.npmjs.com/package/libflacjs/v/5.6.0) 的 dist 目录，[libflac.js 源码](https://github.com/mmig/libflac.js) | [MIT 与 FLAC 版权声明](libflac-LICENSE.txt) |

[Mediabunny](https://github.com/Vanilagy/mediabunny) 的两个 npm 发布包均含 src 目录，可直接获取对应版本的 [主库源码包](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz) 和 [DTS 扩展源码包](https://registry.npmjs.org/@mediabunny/dts/-/dts-1.66.8.tgz)。

DTS 扩展内嵌未修改的 [FFmpeg 源码版本 60a2818](https://github.com/FFmpeg/FFmpeg/tree/60a2818f76dcd1fee3155b1791304af104a0fc1b) 编译的 WebAssembly，适用 [LGPL 2.1 或更新版本](FFmpeg-LGPL.txt)。详见 [FFmpeg 许可说明](FFmpeg-LICENSE.md)。如需替换该组件，请依照 DTS 扩展源码包中 README.md 的 Building and development 一节，用 Emscripten 4.0.21 和包内的 src/bridge.c 构建，再用新生成的 mediabunny-dts.min.js 替换本目录的同名文件。
