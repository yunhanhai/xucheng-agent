# 开发交接

更新于 2026-12-11（北京时间）。项目工作名为“续程 Agent”，正式品牌待定。

## 当前已完成

- 独立的本地 Git 仓库位于 `D:\Projects\xucheng-agent`，已建立项目开发约定、功能验收表、接手提示词和本机 PowerShell 项目环境脚本。
- 当前处于开发起点。独立后台、CLI、模型适配器、桌面客户端和安装包都是待实现项。首个里程碑为 [M1 后台与命令行](README.md#开发顺序)。

## 可复用的东西在哪里

原型“续程工坊”位于 `D:\Projects\xucheng-desk`，已核对基线提交 `57d6473`，其 Windows 桌面包在该仓库的 `artifacts\`。原始 Harness Studio 位于 `D:\Program Files\develop\vscode\her`。

| 原型文件（相对 xucheng-desk） | 可以借鉴的部分 |
| --- | --- |
| `src/policy.mjs`、`src/desk.mjs` | 错误分类、重试等待、进度记录、会话交接以及目标的启动与恢复 |
| `src/workspace.mjs` | 每目标的 Git worktree、真实测试、差异、选择应用和撤销前核对 |
| `src/agent.mjs`、`src/worker-client.mjs` | 通过独立 Node 进程接入官方 SDK 的经验，原型锁定 SDK 与 Harness 版本为 0.2.2-rc.5 |
| `src/desktop.cjs` | 退出应用时调用 `desk.shutdown()`；这是 M1 要改变的进程归属 |
| `test/desk.test.mjs`、`scripts/check-sdk.mjs`、`scripts/check-desktop.mjs` | 原型上已有的功能、协议及桌面回归用例；移植后在新工程中重新运行 |

历史证据：原型的 10 项回归测试通过，真实 Harness 子进程与本机模拟模型服务跑通了限流、换会话、文件修改和验收。该对照涉及官方 DeepSeek Harness，不是与 Hermes 的实机比较。

## 已验证与待验证

- 本次在项目根目录实际运行 `. .\scripts\project-env.ps1` 后，Node 的 `os.tmpdir()` 为 `D:\Projects\xucheng-agent\scratch\tmp`，`npm config get cache` 为 `D:\Projects\xucheng-agent\scratch\npm-cache`，`XUCHENG_AGENT_HOME` 为 `D:\Projects\xucheng-agent\data`。已验证这些目录存在且运行数据、缓存、产物和工作树的示例路径均被 Git 忽略。
- 当前无可运行的独立 Agent，尚无本项目的功能测试成绩。
- 待验证的第一件事是后台能否独立于客户端存活；其次是进程重启后按目标状态恢复。带真实密钥的模型质量、机器并发能力、与 Hermes 的同条件对比都没有在本仓库验证。

## 下一步可直接执行

先在新仓库建立最小后台和 CLI。让命令行提交一个可以观察到两步结果的测试目标，退出第一个客户端，另开客户端读取结果。接着在检查点终止并重启后台，确认沿用同一目标 ID、已完成步骤仍在、暂停状态不会自行变成运行。把确实使用的启动、测试命令和证据写回这里，再推进 M2。

后续每次交接记录“本次实现及所在文件、运行过的命令与结果、未通过或未验证项、下一项可以动手的工作”。如有中断，以当前 Git 工作树、测试产物和持久状态重建事实。
