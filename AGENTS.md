# 动览的 AI 操作入口

在这个仓库里通过 `target/release/motionctl` 操作已打包的桌面版。Windows 文件名有 .exe 后缀。构建和平台依赖见 README.md。

- 用户要看本地 GLB 的动作时，先用 `motionctl list <文件>` 读取条目，再用 `motionctl show <文件> --clip <名称> --clip <名称> --tag <标签> --watch` 发送到窗口。编号用带引号的 `'#1'`，从 1 开始。最多六格，按传参顺序排布。
- 用 `motionctl status` 核对返回的文件、格号、片段和版本。窗口有未保存的意见时留意 show 会重排预览。
- 用户让 AI 修改正在审阅的动作时，优先另存新版，保留动作名。选中原版对应格后，使用 `motionctl refresh <新版文件> --compare` 同屏查看。原文件有变化且已开启跟随时，先查版本以免重复导入。
- 工具仓库只放通用查看器代码和测试。业务项目的模型、转换脚本、预览文件及截图应放在对应项目或仓库外的用户工作区（例如 `~/motion-desk/<项目>/`），不要放入源码、public、target 或安装包。用原文件路径打开 GLB，保持启动工作台为空。
