# 来源与许可

| 内容 | 固定版本或来源 | 许可与保留位置 |
| --- | --- | --- |
| 本项目 | Xucheng Agent 0.3.16 | 根目录 `LICENSE`，MIT |
| 完整任务要求、执行记录与上下文可查阅的设计参考 | [Pirten Orchestrator f279efe1f2613b4a5d207fa0de6a83812e02c9eb](https://github.com/wzj1122/pirten-orchestrator/tree/f279efe1f2613b4a5d207fa0de6a83812e02c9eb) | 上游为 Proprietary Freeware，公开源码供阅读与参考。本项目依据公开设计自行实现相关改进。 |
| 官方 Codex CLI（Magpie 连接方式的外部前置） | 本机 npm `@openai/codex@0.180.0`，https://github.com/openai/codex | Apache-2.0，使用已安装的 `app-server`，由用户另行安装 |
| Magpie（可选的本机模型网关） | 本机 Windows 客户端 0.1.7900，https://usemagpie.ai/ | 用户另行安装并按上游条款使用，调用本机 CLI，发行包仅含续程的连接代码 |
| 对话工具图标 | npm `lucide-static@0.468.0`，https://github.com/lucide-icons/lucide | ISC/MIT；将所用图标合并到 `web/vendor/lucide.svg`，保留 `LICENSES/lucide.txt` |
| 回复排版 | npm `markdown-it@14.1.0`，https://github.com/markdown-it/markdown-it | MIT；浏览器发行文件 `web/vendor/markdown-it.min.js`，保留 `LICENSES/markdown-it.txt` |
| 参考逻辑、桌面调色与控件、图标、打包及桌面测试方式 | 相邻 Xucheng Desk 原型，基线 `57d6473` | `LICENSES/xucheng-desk.txt`，MIT；本项目后台生命周期独立实现 |
| Electron | npm `electron@44.9.3`，https://github.com/electron/electron | MIT；Windows 包保留 `LICENSE` 和 `LICENSES.chromium.html`，后者包括 Chromium 等组成部分许可 |
| rcedit（仅构建） | npm `rcedit@5.0.2`，https://github.com/electron/node-rcedit | MIT；锁在 `package-lock.json`，不随应用源码运行目录分发 |
| Node.js / npm | 本机复测及便携包使用 Node.js 26.13.1；构建脚本记录 npm 实际版本 | Node 的 `LICENSE` 和 npm 的 `LICENSE` 随运行时保留；Node 包括自己的第三方声明 |
| Git for Windows（外部前置） | 本机测试 2.56.0.windows.4，https://gitforwindows.org/ | GPL-2.0 等上游许可；用户另行安装，不打入本包 |

安装依赖的确切版本与完整性摘要在 `package-lock.json`，直接随源码分发的两项前端资源固定版本见上表。应用的后台与 CLI 只依赖 Node 内置模块，桌面由 Electron 加载。构建时完整复制 Electron 分发文件和许可，原型版权声明、项目许可与本文进入源码包及桌面包。发布包不包含凭据、运行数据、测试现场或开发缓存。

图标 `web/icon.png`、`web/icon.ico` 来自上述原型，为程序绘制的几何标志；品牌仍使用工作名“续程 Agent”。
