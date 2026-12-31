# 动览 Motion Desk

面向人物、物件和骨骼动作的本地 GLB 审阅工具。可拖入多个文件，在一到六个格子里看动作、对比版本、写修改意见。无需 Godot、Blender、游戏仓库或在线账号。

## 直接体验

Windows 用 [motion-desk.exe](target/release/motion-desk.exe)，macOS 用 [动览.app](target/release/bundle/macos/动览.app)。这些是本机构建产物。启动时工作台为空，点「打开 GLB」或从本地拖入文件。

1. 首次打开单个文件，按布局依次显示前几段。要自己选，点「多选」，按顺序勾选最多 6 段，拖到画面或点「加入对比」。拖动格子标题交换位置，双击放大，Esc 返回。
2. 默认独立播放。格内播放键和底部细进度条直接控制这一格。空格控制当前范围，Shift + 空格暂停所有可见格，全部暂停后再按一次会从各自的位置播放。
3. 拖动画面旋转，滚轮缩放，可切换视角、骨骼和地面网格。点「残影」暂停当前范围，显示选中格前后 1、3、5 或 10 帧的姿势。蓝色为前帧，橙色为后帧。首尾只显示存在的姿势，播放时隐藏残影。
4. 选中一格写意见，点「保存」留在本机，或点「复制给 AI」复制文字。程序不会上传模型或自动发送意见。标签另在「标签」中管理，左侧可搜索标签、文件名和动作名。
5. 选中需要更新的格子，点「载入新版」。用「切到 V…」切换单格版本，或点「对比上版」打开左旧右新的双格，默认按相对进度对齐。点「返回工作台」或按 Esc 回到原布局。原来的其他格不会被对比操作挤掉。

### 对比不等长的动作

在播放条左侧切换范围。联动使用最长动作的时间轴，进入联动时按选中格对齐。切换焦点或两种联动方式不会重置总时间。切回独立时各格停在当前画面。

- **联动 · 原速** 按实际秒数对齐。1 秒和 4 秒的动作同时播放时，短动作到 1 秒后停在尾帧，等待最长动作结束后一起循环或停止。
- **联动 · 等比** 按完成比例对齐。同一组动作在总进度 50% 时分别显示 0.5 秒和 2 秒。以 1× 播放时，短动作实际为 0.25×，格内显示实际倍率。
- **精确定位** 总轴上的时间和帧号属于当前控制范围，联动时下方另列选中格的本地时间和帧号。同秒模式下，标尺上的字母可跳到对应动作的尾帧。拖动格内进度条时，联动组会换算到相应的总时间。
- **帧刻度** 按 Z 放大播放头附近的时间轴，拖动时吸附到参考帧，右侧的小进度条可以跨段定位。播放或逐帧越过显示范围时，标尺自动翻页。再按 Z 返回全轴，定位和循环区间不变。末尾不足一帧的部分仍可单独查看。
- **逐帧和循环** 参考帧率默认 30，可选 24、25、30、48、50 或 60 fps。首帧是 F0，在 F 框输入帧号后按回车。帧率只决定查看步长。I、O 设入点和出点，拖动绿色端点微调，X 清除区间。启动播放时会从区间内继续，越界时回到入点。循环关闭时停在出点，逐帧查看能到达确切尾帧。

| 快捷键 | 操作 |
| --- | --- |
| 1 – 6、空格、Shift + 空格 | 选格、播放当前范围、播放或暂停全部可见格 |
| L、G | 依次切换独立和两种联动、切换残影 |
| Z | 切换帧刻度与全轴 |
| V、Shift + V | 有新版时切换本格版本、进入或退出左右对比 |
| ← / →、Shift + ← / → | 前后 1 帧、前后 10 帧 |
| Home / End、Shift + I / O | 定位首尾、定位入点或出点 |
| N、Ctrl / Cmd + Enter | 新建意见、在输入框保存 |
| [ / ] | 回到本动作上一条或下一条已保存意见 |
| /、反斜线、? | 搜索动作、收起或展开动作库、查看操作指南 |

### 意见与版本

第一次输入文字时固定意见对应的版本、格号、动作、本地时间、参考帧率和视角。拖动时间轴后，点击意见旁的图钉可回到当时的画面。联动原速下短动作已到尾帧时，也会记住联动总时间。同样的总时长和联动方式下复看，长动作也会回到记录位置。

想在新时间点另写一条时点「+」或按 N。点击琥珀色标记或「意见」列表中的记录可定位并修改，保存更新只影响所选记录。靠得很近的标记会显示数量，可反复点击逐条回看。列表支持按当前动作或文字筛选，批量复制只包含筛选结果。

**保存后才会跨窗口保留。** 替换预览、移走动作或新建意见时，未保存的文字会进入「历史意见」。当前窗口最多保留 50 条临时草稿，重载或关闭后清空。可在历史中复制原版反馈，原文件仍在动作库中时还可恢复到原帧。复制不会代替本地保存。

载入新版前会检查正在预览以及暂时隐藏的动作。缺少动作或同名条目数量变化时保留原版，数量一致的重名动作按同名组内的顺序对应。连续载入相同内容不会增加版本。当前模型保留最近两版供对比。浏览器需有文件访问句柄才能跟随更新，输入意见、保存或打开对话框时暂缓刷新。

## 本地数据

桌面版将标签和明确保存的意见写入应用本地数据目录的 `library.sqlite3`，macOS 在 `~/Library/Application Support/local.motiondesk.viewer/`，Windows 在 `%LOCALAPPDATA%\local.motiondesk.viewer\`。浏览器使用当前站点的 localStorage，端口和浏览器配置不同会使用不同的存储。两端不互相同步。

条目按文件内容摘要和动画序号识别。改名后重新打开相同文件仍能找回标签和意见，内容改变的新版不会继承旧版记录。意见包含文件显示名、动作名、文字、时间和相机等复看信息，不保存模型、纹理或完整文件路径。启动时不自动恢复文件和布局。删除一条已保存意见只移除该记录。

仅支持模型和贴图内嵌的普通 GLB。导入时整文件读入内存，不支持外部依赖、Draco、KTX2 等额外解码格式。请在原项目中管理模型、脚本和各版导出文件。

## 开发和打包

需要 Node.js 22.12+、npm、Rust stable 和 [Tauri 2 对应平台的构建依赖](https://v2.tauri.app/start/prerequisites/)。macOS 安装 Xcode 命令行工具，Windows 安装 MSVC C++ 构建工具和 WebView2。

在仓库根目录运行 `npm ci`，再按用途选择命令。

| 命令 | 用途 |
| --- | --- |
| `npm run build:desktop` | 构建前端、桌面可执行文件和 motionctl，不制作安装包 |
| `npm run desktop` | 启动 Tauri 桌面开发版 |
| `npm run dev` | 仅预览浏览器界面 |
| `npm run bundle` | 在 Mac 打包到 target/release/bundle/macos |
| `npm run bundle:windows` | 在 Windows 打包到 target/release/bundle/nsis |
| `cargo test --workspace` | 验证 GLB 目录、动作选择及 SQLite 标签和意见的隔离与重开 |
| `npm test` | 用本机 Chrome 验证完整评审流程、文件跟随、布局、不同屏幕倍率下的 WebGL 画布边界。设置 BROWSER_CHANNEL 为 msedge 可换用 Edge |
| `npm run test:preview` | 重新构建 dist，并在本机回环地址对正式前端运行同一套浏览器测试 |
| `npm run test:desktop` | Windows 上离线运行正式版命令行检查和两轮独立 WebView2 自测。需要本机已缓存 Cargo 依赖 |
| `npm run test:capture -- current` | 把同一批动作的对照截图和读数写入 `test-results/review/current/` |
| `npm run test:capture -- current --series` | 额外以 0.2 秒为间隔记录原速与等比的 42 组画面，逐一核对四格时间与尾帧标记 |

若 Windows 的工具链位于本项目的 `target/cargo` 与 `target/rustup`，可在项目根目录的 PowerShell 会话中运行以下命令。变量只作用于当前进程及其子进程。

```powershell
$env:CARGO_HOME = Join-Path $PWD 'target/cargo'
$env:RUSTUP_HOME = Join-Path $PWD 'target/rustup'
$env:PATH = (Join-Path $env:CARGO_HOME 'bin') + ';' + $env:PATH
npm test
cargo test --workspace --locked --offline
npm run test:desktop
```

[测试骨骼模型](tests/performer.mjs) 由代码生成，含 0.8、1.6、2.4、4、1.2、3.2 秒六段动作。桌面测试通过进程级 `MOTION_DESK_DATA_DIR` 和独立 WebView2 目录隔离数据，生成的测试 GLB、状态 JSON 和数据库都在忽略的 `test-results/` 下。自测入口只编入 Windows 测试构建。浏览器用内存生成的文件。启动工作台不附带示例或业务素材。

## 结构

- [crates/library](crates/library/src/lib.rs) 为独立 Rust 数据层，使用内置 SQLite。
- [src-tauri](src-tauri/src/main.rs) 负责桌面窗口、数据路径和本地存储命令。
- [src](src/main.js) 是 Three.js 预览和操作界面。多个视图共享画布，暂停时按需重绘。显示尺寸由 CSS 约束，像素倍率只影响渲染分辨率。
- [播放时钟](src/transport.js) 和 [时间轴](src/timeline.js) 管理定位、逐帧及循环区间。[意见交互](src/review.js) 和 [记录读写](src/notes.js) 负责画面快照和恢复。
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
- `show` 在当前动览中打开一个 GLB，未运行时会尝试启动。按参数顺序布置 1 至 6 格，同一文件可选择不同动作。使用完整名称或 `--clip '#2'`。默认选取前四个，默认播放，`--paused` 可暂停打开。该命令会重排画面，使用前请先保存或复制未保存的反馈。已导入文件仍在左侧列表。
- `--tag` 向选中条目追加标签，可重复。桌面版写入本机 SQLite。使用 `--watch` 跟随最近一次 show 的同路径文件，保存新内容后按同名片段更新。可在窗口内取消跟随。正在输入反馈时暂缓自动刷新。
- `refresh` 适用于另存的新版文件。先选中要更新的文件所在格，再用它替换该模型的当前预览。保留角度、相对进度和上一版，`--compare` 临时打开左旧右新的双格，Esc 返回原布局。新版应保留当前展示的片段名。
- `status` 返回 JSON，包括焦点、格号、文件名、版本号、动作、标签、联动方式、播放区间以及意见条数，不含意见正文。命令执行成功时返回工作台的确认，失败时退出码非零。通信在本机应用数据目录完成，不开放网络端口。
