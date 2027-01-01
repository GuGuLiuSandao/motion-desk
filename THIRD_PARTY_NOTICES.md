# Motion Desk 第三方软件声明

Motion Desk 的原创代码使用 [MIT 许可证](LICENSE)。下列组件的版权和许可证归各自权利人所有。用户打开的模型、动画和导出内容各自适用原有授权。

## 前端运行时组件

| 组件 | 用途 | 许可证 | 对应版本源码 |
| --- | --- | --- | --- |
| Three.js 0.180.0 | 三维渲染和 GLB 载入 | MIT | [three](https://registry.npmjs.org/three/-/three-0.180.0.tgz) |
| @tauri-apps/api 2.13.0 | 原生命令调用 | Apache-2.0 或 MIT | [api](https://registry.npmjs.org/@tauri-apps/api/-/api-2.13.0.tgz) |
| @noble/hashes 2.0.1 | 文件摘要 | MIT | [hashes](https://registry.npmjs.org/@noble/hashes/-/hashes-2.0.1.tgz) |
| gifenc 1.0.3 | GIF 导出 | MIT | [gifenc](https://registry.npmjs.org/gifenc/-/gifenc-1.0.3.tgz) |
| Mediabunny 1.66.8 | MP4 封装 | MPL-2.0 | [含 src 目录的源码包](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz) |

Mediabunny © 2026–present, Vanilagy and contributors。Mediabunny 和原生依赖 [option-ext 0.2.0](https://crates.io/api/v1/crates/option-ext/0.2.0/download) 的受覆盖源文件按 [MPL 2.0](https://www.mozilla.org/MPL/2.0/) 提供。可通过上面的链接免费获取相应版本的源代码。

## 原生组件

桌面应用及 motionctl 使用 Tauri、rfd、tempfile、Clap、dirs、Serde、serde_json 和 rusqlite 等。rusqlite 通过 libsqlite3-sys 编入 [SQLite](https://www.sqlite.org/copyright.html)，SQLite 核心代码属于公有领域。构建时根据当前平台和 Cargo.lock 生成运行时依赖的版本、源码下载地址和许可文本。

Apple 平台上的 objc2 系列组件采用上游项目提供的 MIT 选项，详见 [objc2 许可说明](https://github.com/madsmtm/objc2/blob/d7d2fa23ceaa5e6096c923b081040e5d81b3b9df/LICENSE.md)。alloc-stdlib 和 alloc-no-stdlib 使用[同一项目的 BSD-3-Clause 许可](https://github.com/dropbox/rust-alloc-no-stdlib/blob/0a81fd6928ea3b33c8cd484aa4575d50ffb98012/LICENSE)。

Windows 上的 [webview2-rs](https://github.com/wravery/webview2-rs/blob/edc2caf886175ccaebe86078c9cfe1ae2a187328/LICENSE) 绑定使用 MIT 许可证。Microsoft WebView2 组件适用 [Microsoft WebView2 分发条款](https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution)。

## 分发

前端分发包的 THIRD_PARTY_NOTICES.txt 包含项目及前端许可证。桌面发行包的同名文件还包含原生依赖声明。单独分发 motionctl 或桌面可执行文件时，请一并提供构建目录内的 THIRD_PARTY_NOTICES.txt。具体版本以 [package-lock.json](package-lock.json) 和 [Cargo.lock](Cargo.lock) 为准。
