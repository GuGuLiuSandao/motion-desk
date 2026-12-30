# 动览 Motion Desk

面向人物、物件和骨骼动作的本地 GLB 审阅工具。可拖入多个文件，在一到六个格子里看动作、对比版本、写修改意见。无需 Godot、Blender、游戏仓库或在线账号。

## 直接体验

在 Mac 上打包后打开 [动览.app](target/release/bundle/macos/动览.app)。这是本机打包产物，源码克隆不含应用。启动时工作台为空。点「打开 GLB」或将本地文件拖入窗口。

1. 点「多选」，勾选最多六段，拖到画面或点「加入对比」。拖动格子标题交换位置，双击放大，Esc 返回。
2. 空格播放或暂停，方向键每次移动 1/30 秒。按进度同步起止，按时间保留各自速度。拖动旋转，滚轮缩放，点重置图标恢复。
3. 点选一格，写修改意见，点「复制给 AI」。复制的是文字，含动作、时间、格号和视角。请在能访问模型的 AI 对话中粘贴。程序不会上传模型或自动发送意见。
4. 打开自己的 GLB 后，选中目标格，点「载入新版」，再点「对比上版」。优先按同名片段匹配。浏览器提供文件访问句柄时，才能跟随原文件更新。
5. 点「标签」保存，左侧搜索框可搜标签、文件名和动作名。

打开文件时直接读取原路径或你选择的文件，只在内存中解析模型和保留对比版本。动览不会将模型复制到源码目录或应用数据目录。请在原项目中管理模型、导出脚本和版本文件。

支持模型和贴图内嵌的普通 GLB。当前不加载外部依赖或 Draco、KTX2 等需要额外解码器的资源。导入时会读取整个文件。文件列表、对比布局和未复制的反馈仅在本次运行中保留。

## 标签数据

桌面版通过 Rust 将标签存入应用本地数据目录的 `library.sqlite3`。macOS 下为 `~/Library/Application Support/local.motiondesk.viewer/`，Windows 下为 `%LOCALAPPDATA%\local.motiondesk.viewer\`。开发用网页预览单独保存在浏览器 localStorage 中。

用文件内容摘要和动画序号识别条目。相同文件改名后重新导入仍能找回标签。重新导出的内容按新资产处理，暂不自动继承标签。数据库只保存文件摘要、片段序号和标签。关闭后不会自动恢复原文件路径，重新打开同一文件即可找回标签。

## 开发和打包

需要 Node.js 22.12+、npm、Rust stable 和 [Tauri 2 对应平台的构建依赖](https://v2.tauri.app/start/prerequisites/)。macOS 安装 Xcode 命令行工具，Windows 安装 MSVC C++ 构建工具和 WebView2。

在仓库根目录运行 `npm ci`，再按用途选择命令。

| 命令 | 用途 |
| --- | --- |
| `npm run desktop` | 启动 Tauri 桌面开发版 |
| `npm run dev` | 仅预览浏览器界面 |
| `npm run bundle` | 在 Mac 打包到 target/release/bundle/macos |
| `npm run bundle:windows` | 在 Windows 打包到 target/release/bundle/nsis |
| `cargo test --workspace` | 测试 SQLite 标签读写、清除与重新打开 |
| `npm test` | 用本机 Chrome 测试空工作台、文件打开、交互及不同窗口、比例下的画布边界。测试数据在内存中生成。设置 BROWSER_CHANNEL 为 msedge 可换用 Edge |

## 结构

- [crates/library](crates/library/src/lib.rs) 为独立 Rust 数据层，使用内置 SQLite。
- [src-tauri](src-tauri/src/main.rs) 负责桌面窗口、数据路径和标签命令。
- [src](src/main.js) 是 Three.js 预览和操作界面。多个视图共享画布，暂停时按需重绘。显示尺寸由 CSS 约束，像素倍率只影响渲染分辨率。
- [tests](tests/viewport.mjs) 检查不同屏幕倍率下，WebGL 绘制区域是否与每个格子的边界对应。

## AI 导入和复看

在动览项目目录使用 `target/release/motionctl`，Windows 使用 `target/release/motionctl.exe`。运行 `npm run cli` 可独立构建控制工具，桌面打包命令也会构建它。命令行程序与安装包分开，迁移到其他电脑时需保留对应平台的程序。可用 `--app` 指定桌面程序路径。

```sh
target/release/motionctl list /path/to/model.glb
target/release/motionctl show /path/to/model.glb --clip '#1' --clip '#2' --tag 待评审 --watch
target/release/motionctl status
target/release/motionctl refresh /path/to/new-version.glb --compare
```

- `list` 仅读取 GLB 的目录，输出从 1 开始的编号和动作名。需要完整文件，不能传 LFS 占位文本。
- `show` 在当前动览中打开一个 GLB，未运行时会尝试启动。按参数顺序布置 1 至 6 格，同一文件可选择不同动作。使用完整名称或 `--clip '#2'`。默认选取前四个，默认播放，`--paused` 可暂停打开。该命令会重排画面，使用前请先复制未保存的反馈。已导入文件仍在左侧列表。
- `--tag` 向选中条目追加标签，可重复。桌面版写入本机 SQLite。使用 `--watch` 跟随最近一次 show 的同路径文件，保存新内容后按同名片段更新。可在窗口内取消跟随。正在输入反馈时暂缓自动刷新。
- `refresh` 适用于另存的新版文件。先选中要更新的文件所在格，再用它替换该模型的当前预览。保留角度、相对进度和上一版，`--compare` 把新版和上版放在相邻格，供左右核对。新版应保留当前展示的片段名。
- `status` 返回 JSON，包括格号、文件名、版本号、动作、标签和播放状态。命令执行成功时返回工作台的确认，失败时退出码非零。通信在本机应用数据目录完成，不开放网络端口。
