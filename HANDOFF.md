# 开发交接

更新于 2027-01-01（北京时间）。项目工作名为“续程 Agent”，正式品牌待定。

## 当前已完成

- **0.3.21 支持大批源码分段交接和补读。** 旧版两次卡在同一目标，新版在原预算下读完 9 份明细，修正构建错误并验收 10,800 笔订单。重复失败的工具或提前验收跨只读轮次累计失败次数。默认 100 轮案例在第 101 轮接手失败构建。详见 0.3.21 小节。

- **0.3.20 复核可找回失败时新增、复验时被撤回或改写的代码行。** 同一文件仍有其他改动时，复核会话和桌面都能看到原路径、失败时的行号和原文。正式包分别演练了遗漏断言、跨文件迁移和等效改写，默认 100 轮案例在第 101 轮接续失败构建。使用本机固定回复，指定服务的真实任务仍停在 047 轮的 HTTP 403。详见 0.3.20 小节。

- **0.3.19 处理代码冲突、测试撤回和中断后的下一步。** 过期编辑按剩余预算重试。修复中的失败验收保留当时有差异的新增和修改路径，复审时可沿报告 ID 核实用例是否迁移。命令已结束、检查点未提交时，人工核对后按命令结果续做。正式包在本机固定回复下按默认 100 轮完成 104 轮编码，第 101 轮接手失败构建。官方 Codex 对照跑完 5 轮、3 个原生线程，规划任务跑完 15 轮、10 段。指定上游最近一次真实请求为 047 轮的 HTTP 403。详见 0.3.19 小节。

- **0.3.18 让主会话重新规划时找回上一次分工的执行记录。** 追问、暂停、重启后，主会话按最新要求核对旧任务的修订、编辑文件与命令结果。桌面可从“此前的子任务”打开原报告。正式包使用本机固定回复完成 54 轮、30 段的三周期编码演练，并用官方 Codex 完成 11 轮、8 个原生线程的换段与报告读取。指定上游最近一次真实请求为 047 轮的 HTTP 403。详见 0.3.18 小节。

- **0.3.17 修正大段代码后的原生换段、请求恢复时的检索和重复命令判定。** 0.3.16 便携版复现了服务拒绝后旧检索行与最新正文矛盾。0.3.17 在同一目标恢复后读到更新后的费率 41，保留人工编辑再修正到 42，通过独立复核、完成前复验及 101 项断言。演练使用官方 Codex 与本机固定回复。指定上游最近一次真实请求仍为 047 轮记录的 403。详见下方 0.3.17 小节。

- **0.3.16 修复跨段证据丢失，桌面和 CLI 可指定便携版 Magpie。** 回放 046 轮保留的 9 份真实答复，旧版遗漏的 5 份数组证据均已读出，两份曾被拒收的完整复核通过校验。正式包桌面与原生 CLI 用本机固定回复各完成 14 轮、8 段、10 份命令报告，重启后向原目标追问并通过两阶段验算。新的真实编码请求被指定上游以 HTTP 403 拒绝，保存为 1 次派发、0 份答复。具体入口、验证范围和恢复位置见下方 0.3.16 小节。

- **0.3.15 补全已发送历史报告的结果绑定并完成真实编码。** 从`24c2ccc`接续，046轮完成人工复验中断恢复与历史报告结果校验，新增专项5／5、报告读取专项28／28、源码与正式包正常CLI副本后验通过。正式包三个控制场景完成36请求／回复／检查点、17段和19报告，完整回归233通过、3项等待超时，三项单独及联合复验通过。指定真实模型在D盘隔离网关下完成9派发／回复、7有效检查点、5段、6原生线程及36项独立断言，实际轮数上限、无效回复恢复、定向桌面回看与本机启动器通过。原GUI配置累计6次派发仍为502／EOF，实际条件与交付记录见下方0.3.15小节。

- **0.3.14 后续验收覆盖归档恢复与长任务。** 从`edf9705`接续，源码与正式包各3个归档场景完成，包含恢复确认保存故障注入后的核对继续。每段3轮的长规划任务完成36请求／回复／检查点、12段和14报告，归档恢复后第二周期读取旧来源并完成，定向桌面回看通过。目标工作树本地提交恢复后的HEAD限制已实际核对，产品实现沿用0.3.14，实际结果见下方后续验收小节。

- **0.3.14 完成前复验的来源交接。** 从`b098ff3`接续，正常CLI复现了历史finish目录与正文缺少来源，以及首个接手命令中断后接收段不能证明发起段。派发时同事务保存finishExecutions，目录、正文和桌面按原记录派生来源，兼容可证明的旧记录。专项16／16、源码与Windows各6个编码场景、双完整桌面、6目标持久回看和两次启动器验收通过。完整测试实际230通过、1条旧格式断言失败，该断言修正后单项通过，完整结果与交付记录见下方0.3.14小节。

- **0.3.13 完成报告的恢复与历史结果核对。** 从`7211e28`接续，正常CLI复现了有效完成报告遇到PID复用时仍阻挡核对，以及关闭独立复核时接受已改写的历史finish结果。恢复在同一事务先校验本次报告，历史读取统一核对已保存结果。专项7／7、完整测试222／222、源码与Windows完整桌面通过。两端各2个长任务及3个恢复守护场景、正式包持久回看和两次启动器验收通过，实际结果记录于下方0.3.13小节。

- **0.3.12 完成前复验的差异绑定与错误记录。** 从`ba6b676`接续，正常CLI复现了finish命令改变工作树后仍绑定变化后的摘要，缺少变化原因。现稳定候选才保存workspaceHash，变化时保留真实报告、记录WORKSPACE_CHANGED并等待重新验收。专项6／6、完整测试215／215、源码与Windows完整桌面通过。两端各3个持久编码案例完成，正式包回看和启动器两次重连通过，实际结果记录于下方0.3.12小节。

- **0.3.11 交接文件记录与暂存源码交付。** 交接清单从完整检查点和已核对的中断编辑派生，按最后编辑保留最近16个路径。最终忽略检查核对起始提交的文件类型及路径，已暂存的新源码也能识别，Windows大小写兼容。最终全量211／211、源码与包版完整桌面、10个Windows编码目标及持久回看通过，实际结果记录于下方0.3.11小节。

- **0.3.10 最终验收与读取进展。** 所有代码目标的最终验收核对候选差异及已编辑源码的忽略状态，验收期间差异变化保留真实报告并等待重新验收。重复失败交付的累计次数跨成功读取保留，手工继续按既有规则重置。实际送达的文件正文、检索结果及工具／验收对应状态纳入停滞判定，新材料可以继续推进。

- **0.3.9 操作中断后接续读取与检索。** 文件预检和命令授权通过后保存本轮读取请求，暂停重启并核对后接续文件、历史报告、报告目录和搜索。检索在下一次模型请求前读取当前工作树，结果保存与清理请求同事务完成，失败沿现有重试预算处理。核对详情展示已保留请求，角色切换清理上一角色材料。
- Chat空字符串、纯空白及缺少正文按未取得答复处理。原生续接核对累计用量基线，旧用量重复发布进入本地估算，估算保留当前段已确认的客户端开销。任务文件记录按最后一次编辑排序，最近修改的早期文件进入最近16条预览。新可选持久字段沿用格式10。

- **0.3.8 中断确认计轮与编辑交接。** 原生轮次成功且有非空终答时立即保存回执、已计标记与用量，网关收尾期间暂停或重启保留已收到的答复。空输出、纯空白与仅进度消息沿重试路径处理。正常完成与失败处理跳过已计的答复。补充要求与修订任务保留原生来源及独立会话计数快照。
- 写文件前保存各项修改前后摘要，逐文件成功后持久记录结果。核对时用受保护的同步有界读取确认实际文件状态，已完成记录保留历史依据，摘要补认限于首个未回执项。确认的文件编辑进入原任务执行记录与新段交接。暂停时阻止后续批写，停止后台待已有任务结束后释放单写者管道。新增信息复用格式 10。

- **0.3.7 已核对恢复报告与执行归属。** 计划请求保存任务与周期快照，在途修订后保留原任务要求。`src/model-run.mjs` 在人工核对事务中保存经校验且匹配本次操作的报告摘要；`src/plan.mjs` 合并已提交步骤与核对记录，按报告 ID 去重并遵循任务修订及完成边界。`src/check-history.mjs`、`src/code-files.mjs` 为模型目录和正文派生执行归属，坏报告保留后台来源，磁盘自带归属由后台校准。恢复报告进入后续任务、汇总与独立复核。[使用说明](README.md)
- `src/goals.mjs` 与 `src/daemon.mjs` 使用冻结的任务信息记录恢复事件并投影桌面，格式 10 保存任务快照、核对摘要和报告归属，兼容格式 1 至 9。`web/plan.js`、`web/conversation.js` 显示“中断后核对”、任务修订、计划周期与来源会话。旧请求按同会话记录及可证明的未修订任务回退，无法可靠恢复的旧归属保留已有信息。

- **0.3.6 模型分页查询命令报告目录。** `working` 与 `listChecks:true` 查询首页，`listChecks:{before:报告UUID}` 接续。下轮 `code.checkHistory` 返回最多 20 个条目、目录总数、游标和省略状态或查询错误，按小写 UUID 倒序排列。`src/check-history.mjs` 先过滤并取页，再复用报告校验读取本页；`src/code-files.mjs` 校验请求并交付结果。单个长任务超出最近 8 份报告时，后续编码与独立复核可自主发现早期报告 ID，再用 `readChecks` 读取正文。[使用说明](README.md)
- `src/model-run.mjs`、`src/daemon.mjs`、`src/context.mjs` 和 `src/goals.mjs` 保存目录请求与输入，换段、暂停和重启保留请求，角色切换清理。预算压缩更新实际末条游标，格式 9 保留空目录和查询错误，兼容格式 1 至 8。桌面 `web/conversation.js` 展示当轮目录、查询错误、报告及内联入口。回归覆盖 21／42 份分页、坏报告、查询中新记录、无效游标、父路径文件、原文复核与恢复。

- **0.3.5 模型主动读取历史命令报告。** 后续子任务、主会话和独立复核可用 `working` 与 `readChecks` 请求每轮最多 4 份不同报告，下一轮在 `code.checks` 收到真实输出、结果和诊断或逐份错误。`src/check-history.mjs` 复用 CLI 校验并绑定早期自动验收的检查点结果，`src/code-files.mjs` 读取报告，`src/context.mjs` 在小预算下分配正文空间、保留尾部及省略标记。`src/model-run.mjs`、`src/daemon.mjs` 和 `src/goals.mjs` 管理换段、中断恢复、重复进度与格式 8。兼容格式 1 至 7，角色切换清理待取请求。[使用说明](README.md)
- 桌面 `web/conversation.js` 在执行详情显示该轮收到的历史报告及读取错误，沿用按 ID 打开全文和内联预览。`src/daemon.mjs` 只投影有界摘要与省略状态。新增回归覆盖伪改结果、小预算、跨段、暂停重启、坏报告恢复、角色切换、原文复核及窄屏入口。

- **GitHub 与 Gitee 均为公开仓库（2026-12-30）。** GitHub 已从私有改为公开，Gitee 已创建同名公开仓库并同步源码。默认分支均为 `main`，匿名接口核对两边均可读取，实际远端提交与本地一致。本机新增 `gitee` remote，GitHub 的 `origin` 继续用于主工作树。项目源码和许可公开，运行目录通过现有 Git 忽略规则管理。[GitHub](https://github.com/yunhanhai/xucheng-agent) · [Gitee](https://gitee.com/yunhanhai/xucheng-agent)

- **0.3.4 完整任务要求与执行记录交接。** 参考用户指定的 Pirten Orchestrator 公开设计。`src/plan.mjs` 按任务 ID、修订和完成时点派生执行记录，后续子任务、汇总与独立复核都收到完整要求。`src/context.mjs` 小预算时精简作者成果，保留任务要求、实际报告与已读源码。沿用格式 1 至 7 的存档，从已有检查点重建信息。[使用说明](README.md)
- `src/daemon.mjs` 把当轮实际发送的要求、补充序号、已读规则、命令权限与省略提示投影给桌面。`web/plan.js`、`web/plan.css` 展示完整要求、编辑文件和可逐次打开的命令报告。`web/conversation.js` 展示当轮收到的材料。`web/app.js` 在窄屏打开报告时关闭计划抽屉，刷新后恢复任务详情及指定报告的焦点。新的回归位于 `test/plan.test.mjs`、`test/context.test.mjs`、`test/quality-review.test.mjs` 和 `scripts/check-desktop.mjs`。

- **0.3.3 交付前独立复核。** 桌面新代码对话和高级代码任务默认启用，可在创建时取消。CLI 用 `--quality-review` 开启，可搭配 `--plan`。同一模型在新会话中根据用户要求、代码、真实命令记录独立复核，按需只读检索。发现反例会转入修复，验收后再次复核。额外模型调用随实际检查和修复轮数增加。设置与原生线程规则见 [README](README.md)。
- `src/quality-evidence.mjs` 提取有界的 Git 差异和跨文件候选引用，`src/quality-review.mjs` 检查引用、角色权限、工作树和报告。`src/model-run.mjs`、`src/plan.mjs`、`src/goals.mjs`、`src/daemon.mjs`、`src/context.mjs` 保存角色、反例、失败验收、追问和中断恢复。`src/cli.mjs`、`src/ipc.mjs` 用 `submit-quality` 防止旧后台忽略新选项。启用时使用格式 7，兼容格式 1 至 6。
- `src/code-workspace.mjs`、`src/code-review.mjs` 使局部应用、确认完成和批准的完整差异对应，`src/check-history.mjs` 核对复核相关的实际报告。`web/app.js`、`web/plan.js`、`web/conversation.js`、`web/style.css` 展示会话阶段、反例、可能受影响的位置和按 ID 回看的验收链接。回归见 `test/quality-evidence.test.mjs`、`test/quality-review.test.mjs`、`test/context.test.mjs` 及 `scripts/check-desktop.mjs`。

- **0.3.2 代码工具、跨文件修改与命令交接。** 在新对话的“会话设置”或“高级任务”选项目，展开“终端权限”允许按锁安装、构建和具体命令。已有代码对话可调整权限。CLI 提供可重复的 `--allow-command` 和 `commands`。授权固定程序与参数，直接编程和执行中的子任务每轮至多调用一条命令。CLI、桌面和后台共用接口，设置工具列表或保留按行读取请求时使用格式 6，兼容格式 1 至 5。[操作说明](README.md)
- `src/daemon.mjs`、`src/goals.mjs`、`src/model-run.mjs`、`src/plan.mjs` 和 `src/context.mjs` 管理权限、答复计数和编程交接。已答复进入文件或命令阶段时持久计一轮，中断核对后沿用实际报告。工具失败可按重试预算继续修复。`src/acceptance.mjs`、`src/check-worker.mjs`、`src/check-history.mjs`、`src/compiler-diagnostics.mjs` 区分工具、自动验收和完成前复验，支持历史核对与编译定位。
- `src/code-files.mjs` 和 `src/code-workspace.mjs` 提供按路径或内容分页搜索、按行读取和局部替换。`web/command-options.js`、`web/app.js`、`web/conversation.js` 和 `web/style.css` 展示授权、各段工具结果、补丁次数和编译位置。用 `test/code-files.test.mjs`、`test/tool-command.test.mjs`、`test/compiler-diagnostics.test.mjs`、`test/context.test.mjs` 和 `scripts/check-desktop.mjs` 回归。

- **0.3.1 Magpie 按段复用原生 Codex 线程。** `src/magpie.mjs`、`src/model-run.mjs` 和 `src/daemon.mjs` 按已确认回执续接，换段时创建新线程。答复轮数与模型请求尝试分别记录。编码任务使用 `medium`，文本任务保留 `low`。`src/code-files.mjs` 提供项目搜索，直接编程可在编辑前后运行预设命令。`web/conversation.js`、`web/app.js` 展示每轮进度、交接记录和原生回执。用法见 [README](README.md)。

- **0.3.0 主会话规划、独立子会话和会话守护。** 新对话可选直接对话或主会话规划。主会话跨段分析，完整校验分工后依次派发，最后汇总。各项独立计量，共用代码目标的工作树。默认每段 100 轮、244,000 token，运行中可调。CLI 提供 `--plan`、`--context-tokens`、`guards` 和 `edit-task`。规划或自定义上限使用格式 5，兼容原格式 1 至 4。操作见 [README](README.md)。
- `src/plan.mjs`、`src/model-run.mjs`、`src/context.mjs` 和两个模型适配器处理分配、实际用量、本地估算和交接压缩。`src/goals.mjs`、`src/daemon.mjs` 保存修订，取消尚在等待的旧回复，记录已经开始的写入和验收。子任务用 `runTest` 按需触发预设命令。主会话汇总后整体验收失败会产生修复任务，连续失败受重试预算约束。
- `web/plan.js`、`web/app.js`、`web/conversation.js` 和 `web/find.js` 负责分段、任务目录、按范围查找、即时修改和守护设置。`src/feedback.cjs` 和 `web/feedback.js` 提供默认关闭的本机建议，开发版可看实时汇总。先勾选同意，再逐条预览并通过原生确认才可把固定文案带到 GitHub。最终由用户在网页上提交。入口与窄窗交互见 [DESIGN](DESIGN.md)。

- **0.2.8 增加跨会话查找、收起旧会话和历史复验回看。** `Ctrl+K` 搜索标题与项目，可结合状态筛选。`Ctrl+F` 查找当前对话，匹配时打开折叠段及执行详情。侧栏亮底和圆环跟随阅读位置，实心圆标出“最新”。顶栏支持收起全部旧段和展开全部。新对话列出最近三个项目，沿用窗口内该目录的草稿和会话设置。入口与交互见 [使用说明](README.md) 和 [界面规则](DESIGN.md)。
- `web/find.js` 使用浏览器 Range 和自定义高亮查找显示文本。`web/app.js`、`web/index.html`、`web/style.css` 和 `web/vendor/lucide.svg` 更新导航、输入区、执行记录和窄窗口交互。`web/conversation.js` 合并检查点保存的上次报告与当前报告，按 ID 去重并关联到原会话。新用例在 `scripts/check-desktop.mjs`。本版沿用既有后台协议、存档和依赖版本。
- 本机只有主工作树，`main` 跟踪 GitHub 公开仓库的 `origin/main`，Gitee 公开仓库的 `gitee/main` 同步当前源码。原来只有项目初始化提交 `18e97b0`。已核对 0.2.7 源码包与工作区的 58 个文件一致，单独提交并推送基线 `be8150d`。0.2.8 在该基线上开发。运行数据、实测项目、窗口截图和交付包在本机保留，以下 `artifacts/` 链接相对项目根目录。[GitHub 仓库](https://github.com/yunhanhai/xucheng-agent) · [Gitee 仓库](https://gitee.com/yunhanhai/xucheng-agent)
- **0.2.7 已跑通 Magpie 真实连续编程和可折叠的会话导航。** 用户指定本项目后续真实模型测试只用本机 Magpie 的“xingchiapi-测试”，对应 `api.xingchiapi.com` 和 `xingchiapi/gpt-6.3-astra`。先核对供应商 ID、地址及模型，使用该单模型的临时网关密钥。该项授权用于本项目测试，测试资料放在隔离示例目录内。若该路不可用，保留现场并排查。其他模型与路由组均不参与真实测试。
- `src/magpie.mjs` 调用本机 Magpie 和官方 Codex CLI 的 `app-server`，每轮以临时会话提交续程整理的文本或编程输入，复用原有工作树、编辑、验收与错误处理。`src/chat-completions.mjs`、`src/daemon.mjs`、`src/ipc.mjs`、`src/cli.mjs` 按已选连接方式、网关和模型核对请求。`src/desktop.cjs`、`src/preload.cjs`、`src/diagnostics.mjs` 和 `web/app.js` 支持选择本机模型及检查设置。普通 Chat 保留旧配置格式。安装前置与用法见 [README](README.md) 和 [依赖说明](LICENSES/DEPENDENCIES.md)。
- `web/app.js`、`web/conversation.js`、`web/index.html`、`web/style.css` 在新对话设置中提供每会话轮数（默认 100）。接力后，侧栏显示有时间和摘要的连续会话目录。可跳转、折叠目录或单独收起一段，按对话保存选择。首次交接时上翻阅读位置不动。按实际 sessionId 分段，包含仅有错误的会话。回归见 `test/model.test.mjs`、`test/code.test.mjs` 和 `scripts/check-desktop.mjs`。
- **0.2.6 对话内查看重试时间、暂停和继续。** `web/index.html`、`web/app.js`、`web/conversation.js` 和 `web/style.css` 将限流提示和操作放到输入框上方。计时只更新本地文字，后台决定请求时机。`src/goals.mjs` 修复暂停后用追问唤醒时重置失败计数的问题。桌面还修复了补充表单刚关闭时点击确认完成可能丢失错误提示的问题。回归见 `test/model.test.mjs` 和 `scripts/check-desktop.mjs`。存档格式、协议与依赖沿用既有版本。
- **0.2.5 同一项目的同名代码对话可以按编号和起始提交找回。** 继续沿用直接发消息、改代码和追问的主入口。`src/goals.mjs` 为代码对话的 `list` 摘要补上已有的 `base`。`web/conversation.js` 按完整列表的创建顺序分组，标题按单行显示方式归并空白。`web/app.js` 和 `web/style.css` 在侧栏、顶栏和冲突跳转处展示编号，任务信息列出完整提交号和工作树。编号不参与寻址，未改动原始标题、模型输入、存档格式或依赖。复测用例在 `test/code.test.mjs` 和 `scripts/check-desktop.mjs`。
- 已将 `D:\Projects\local-dev-flow` 的最新版项目级 Skill 接入本项目：`D:\Projects\xucheng-agent\.claude\skills\local-dev-flow` 是指向其 `skills\local-dev-flow` 的 Windows junction，不覆盖本项目现有源码、规则或全局 Claude Code 配置。Claude Code 使用说明在源项目 `docs/Claude Code使用.md`，当前项目应在新会话中显式调用 `/local-dev-flow`。已用实际 Claude Code 2.1.357 在 `D:\Projects\xucheng-agent` 做正常非 bare 冷启动探测，其初始化输出的 `slash_commands` 和 `skills` 均包含 `local-dev-flow`；`plugin validate` 对真实 Skill 目录通过。已向本机自适应档案显式记录一次 `verification/success`，`profile --json` 显示 1 条记录、版本指纹 `021e4c75306b`。
- `local-dev-flow` 已同步到包含“近期反馈排序和工作区复核”的上游更新（`0a3e741`），并保留本地文档提交。最终源仓库提交为 `a7060e7`，本地状态干净，GitHub 与 Gitee 的 `main` 均已核验到同一提交。仓库全量测试 `node --test` **78/78 通过**；新增 Claude Code 使用说明及其 Markdown 链接检查通过。自适应档案仍是本机显式反馈提醒，不会自动读取聊天、改写规则或证明模型质量。本机 PATH 上的 `claude` npm shim 仍因安装占位文件不是原生 Windows 二进制而不可直接执行；验证使用的是 VS Code 扩展自带的 Claude Code 2.1.357 二进制。
- 独立的本地 Git 仓库位于 `D:\Projects\xucheng-agent`，已建立项目开发约定、功能验收表、接手提示词和本机 PowerShell 项目环境脚本。
- M1 后台与命令行已实现并通过独立进程验收。启动、提交和重连的 PowerShell 示例见 [README.md](README.md)。
- `src/cli.mjs` 提供 `start / submit / list / status / pause / resume / stop`。`src/daemon.mjs` 在独立进程内调度目标并执行步骤，CLI 退出后继续推进。`src/ipc.mjs` 按数据目录定位 Windows 命名管道，同一目录同时启动的客户端共用一个后台。
- `src/goals.mjs` 将目标、验收条件、状态和步骤结果一起写入临时文件，刷新后替换 `goals.json`，保存成功后才确认进度。后台同时执行一个目标，恢复时沿用目标 ID 和已提交检查点。暂停的目标等待用户继续。
- M1 的演示执行器先记录输入，再为第一步记录计算 SHA-256。两步都保存执行 PID 和时间。运行时只用 Node 内置模块。
- M2 文本执行器已接入独立后台。`src/chat-completions.mjs` 实现 DeepSeek 兼容的 HTTP 适配器。`src/model-policy.mjs` 和 `src/model-run.mjs` 负责错误分类、重试时间、会话轮数、交接与文本验收。`src/workspace-evidence.mjs` 在每轮请求前只读核对用户指定的 Git 工作区。CLI 的 `--executor model`、`note` 和 `resume --checked` 均经过正常入口测试。
- 后台按目标保存服务基址、模型名和请求标识，密钥由启动环境提供。首次写入模型目标时存档升级为格式 2。旧格式 1 的演示目标可继续读取，其暂停状态和检查点均通过兼容测试。
- M3 代码任务已从 CLI 跑通。`--executor code --project ... --test ...` 创建目标专属 Git worktree；`src/code-files.mjs` 按文件摘要读写文本，`src/acceptance.mjs`、`src/check-worker.mjs` 和 `src/command.mjs` 运行真实验收命令，失败输出进入下一轮。首次写入代码目标时存档使用格式 3，继续兼容格式 1、2。
- `src/code-workspace.mjs` 和 `src/code-review.mjs` 提供差异预览、逐文件应用、按批次撤销、中断核对和完成确认。验收通过先进入 `review`，用户运行 `finish` 才重新验收并确认完成。每次文件操作先保存操作前后摘要；新应用批次额外保存原始字节，撤销不丢失原文件换行。
- 本次接续完成 M3 收尾，修复了两个实际复现的问题：撤销在 `core.autocrlf=true` 下把原有 LF 变成 CRLF 却报告成功；`review` 后新增要求未进入执行轮次仍可完成。还补上暂停后文件核对阶段的取消检查，取消验收后直接保存报告，避免退出过程中继续生成差异。
- `src/persistence.mjs` 对 Windows 原子替换遇到的短暂文件占用做有上限重试，真实 PowerShell 文件锁回归已通过。`README.md` 已补齐 M3 操作、状态和限制。
- M4 桌面客户端已实现并通过实际窗口验收。`src/desktop.cjs`、`src/preload.cjs`、`web/` 连接现有命名管道；CLI 和桌面共用 `src/launcher.mjs` 的独立后台启动器。关闭所有桌面窗口后后台继续，重开能读到同一目标。
- 桌面支持 demo/model/code 目标、状态筛选、暂停与继续、补充要求、真实验收记录、逐文件预览/应用/按批次撤销、执行中断的核对说明及文件事务核对。模型配置通过 `safeStorage` 加密保存，密钥不回传界面，后台运行期间拒绝替换设置。
- Windows 便携包与源码打包入口在 `scripts/package-win.mjs`，包含固定 Electron 44.9.3、自带 Node 26.13.1/npm 11.20.0、CLI 启动脚本和第三方许可。新增根目录 MIT `LICENSE` 与 `LICENSES/DEPENDENCIES.md`；名称仍沿用工作名“续程 Agent”，没有外部发布。
- `PRODUCT.md`、`DESIGN.md` 和 `.impeccable/design.json` 记录继承原型的产品事实及实际视觉规则。键盘焦点、异步表单时序、深色侧栏焦点对比度已根据独立复核修复并增加桌面回归。
- 0.1.1 新增已完成代码目标的归档、恢复与中断核对。`src/code-archive.mjs` 先保存普通文件（含忽略/未跟踪/二进制/空目录）、暂存补丁和当前 HEAD 历史 bundle，校验后才经 Git 解除 worktree；原项目、验收与撤销备份保留。CLI 和桌面均可正常操作，首次归档将存档升级为格式 4，继续读取旧格式 1–3。
- 归档拒绝过期预览、嵌套仓库、链接、子模块、特殊索引/工作树配置、未完成 Git 操作及不在当前 HEAD 历史中的 reflog 提交。恢复拒绝损坏归档和占用路径。`archiveTx` 保留中断现场；列表通过 `needsAttention` 显示“归档待核对”，桌面“需要处理”可找回。
- 已生成 0.1.1 Windows 便携预览包和源码包，0.1.0 保留。当前仍未提交 Git、未对外发布、未调用真实线上模型。
- 0.1.2 增加代码验收历史。`src/check-history.mjs` 读取既有报告，检查 UUID、目标工作目录、报告格式及 512 KiB 单份大小限制；旧报告无需迁移。CLI 的 `checks / check` 与桌面共用后台入口，报告独立于工作树，归档后仍可查阅。
- `src/check-worker.mjs` 的新报告记录验收 ID 和来源（自动验收/完成前复验）。桌面可切换报告、查看命令、退出码、时间和输出；默认跟随最新，手动选择后刷新保留选择。异步读取通过版本号和目标 ID 避免旧响应覆盖当前记录。
- 已生成并验收 0.1.2 Windows 便携预览包和源码包，旧版交付保留。核心回归 25/25 通过，开发版与便携版真实窗口流程通过。未调用真实线上模型，代码仍未提交或对外发布。
- 0.1.3 增加 `src/diagnostics.mjs`，CLI `doctor` 与桌面设置中的“运行诊断”检查 Node/npm、Git、数据目录、基础存档格式及模型配置。`src/chat-completions.mjs` 的配置校验接受显式环境，诊断与实际执行复用规则；`src/desktop.cjs` 的启动与诊断共用环境构造。
- 诊断分别报告客户端下次启动环境与当前后台实际环境，使用有超时的只读 IPC 请求；仅写入自己的临时探针，不更改目标存档，不启动、停止或恢复后台，不发送模型请求。界面保留未保存草稿，关闭表单后的旧响应不会污染新表单。
- 已生成并验证 0.1.3 Windows 便携包与源码包，保留旧版交付。29 项进程回归、开发版和便携版桌面流程通过；诊断的包内 CLI 与桌面识别同一个后台和包内 Node。仍为未签名本地预览版，模型只用本机模拟端点验收。
- 0.1.4 修复诊断等待与异常后台响应：`src/ipc.mjs` 的显式超时限制整次请求，即使持续收到数据也按时结束；`src/diagnostics.mjs` 校验后台 PID 与检查项结构，异常结果只降级当前后台部分，本机结果保留。目标操作的原有超时策略不变。
- 新增真实命名管道故障回归、Windows ACL 拒绝与恢复用例，以及桌面旧协议/异常响应/持续未结束响应的回归。专项 9/9、全量 34/34、真实 0.1.2 后台兼容、开发版与 0.1.4 便携版桌面流程均通过，Windows 包和源码包已生成；旧版交付保留。
- 0.1.5 修复中断验收报告损坏阻止整个后台启动、错误报告替换可信结果、停止后台时丢失完成前复验核对记录。`src/check-history.mjs`、`src/acceptance.mjs` 与 `src/goals.mjs` 共用报告校验；`src/code-review.mjs`、`src/daemon.mjs` 和 `web/app.js` 区分正在复验与中断待核对，保留工作树、原始报告和人工核对入口。
- **0.2.0 用户明确纠正方向：桌面首先是能直接发消息、读写项目和连续追问的编程对话，不以任务管理台为主界面。** `web/index.html`、`web/app.js`、`web/conversation.js` 与 `web/style.css` 提供新对话、常驻输入框、完整公开回复、操作记录和对应验收跳转。高级表单、文件审查、中断核对和归档仍可用。后续验收优先走对话入口。
- `src/goals.mjs`、`src/daemon.mjs`、`src/desktop.cjs`、`src/cli.mjs` 新增 `message`，同一次落盘保存追问并按需重新排队。`src/model-run.mjs` 为新检查点保留编辑路径和验收摘要，旧记录不捏造操作。前端固定分发 markdown-it 14.1.0 与 Lucide 0.468.0 图标子集，来源及许可见 `LICENSES/`。无存档迁移。
- 0.2.1 在 `web/conversation.js` 按条更新对话，提供逐文件当前差异与按报告 ID 读取的当轮命令输出。复验时只更新上一轮的标记，保留正文选择和展开的命令输出。`web/app.js`、`web/index.html` 和 `web/style.css` 保留窗口内的阅读位置、未读数和草稿。上翻提示独占一行。按对话在本机记录已展开的执行详情序号，重开窗口无需再找回该折叠项。未改变后台、存档格式、依赖和默认验收命令。
- 0.2.2 支持同名 Git 项目之间切换。`src/goals.mjs` 的 `list` 为代码目标返回原项目路径，沿用现有存档。`web/conversation.js`、`web/app.js` 和 `web/style.css` 在对话列表和输入框标出项目，按需要补父目录。新对话按输入的路径分开保存草稿与已确认的命令，追问按对话 ID 分开保存。仅在当前窗口内保留这些草稿和新对话命令偏好。已有目标仍从后台读取验收命令。切换期间暂时停用旧视图，迟到的操作不能改变另一对话的选择。
- 0.2.3 增加同一原项目的跨对话文件保护。`src/code-workspace.mjs`、`src/code-review.mjs` 在显式选文件时返回冲突路径和可选的关联对话，应用前再次核对。写入前记录 `reviewTx.previousBatchIds`，正常完成或中断核对通过后，在一次存档替换中写入新批次并给重叠的旧批次记下 `supersededBy`。`web/app.js`、`web/conversation.js` 与 `web/style.css` 保留可读的差异和勾选，提供相关对话跳转与重新核对。同一项目的桌面预览按序读取，跳过失效选择。存档格式号和依赖未变。
- 0.2.4 在 `src/code-workspace.mjs` 和 `src/code-review.mjs` 区分原项目提交变化与文件冲突。显式选文件的 `diff` 对前者返回 `conflict.kind = head-changed`、`base` 和 `head`，不关联其他对话的历史应用批次。重叠的中断事务仍需优先核对。`web/app.js` 和 `web/style.css` 显示两次提交的编号，允许新建同项目草稿。仅当没有该项目的草稿时填入旧对话首条需求，沿用窗口内该路径的验收设置，未设置时使用默认差异格式检查。手动发送经现有 `submit` 创建新工作树，旧对话不变。依赖和存档格式未变。

## 可复用的东西在哪里

原型“续程工坊”位于 `D:\Projects\xucheng-desk`，已核对基线提交 `57d6473`，其 Windows 桌面包在该仓库的 `artifacts\`。原始 Harness Studio 位于 `D:\Program Files\develop\vscode\her`。

| 原型文件（相对 xucheng-desk） | 可以借鉴的部分 |
| --- | --- |
| `src/policy.mjs`、`src/desk.mjs` | 错误分类、重试等待、进度记录、会话交接以及目标的启动与恢复 |
| `src/workspace.mjs` | 每目标的 Git worktree、真实测试、差异、选择应用和撤销前核对 |
| `src/agent.mjs`、`src/worker-client.mjs` | 通过独立 Node 进程接入官方 SDK 的经验，原型锁定 SDK 与 Harness 版本为 0.2.2-rc.5 |
| `src/desktop.cjs` | 原型退出应用时调用 `desk.shutdown()`。本仓库的 M1 由独立后台持有目标生命周期 |
| `test/desk.test.mjs`、`scripts/check-sdk.mjs`、`scripts/check-desktop.mjs` | 原型上已有的功能、协议及桌面回归用例；移植后在新工程中重新运行 |

历史证据：原型的 10 项回归测试通过，真实 Harness 子进程与本机模拟模型服务跑通了限流、换会话、文件修改和验收。该对照涉及官方 DeepSeek Harness，不是与 Hermes 的实机比较。

本项目沿用原型 `57d6473` 中 `src/desk.mjs` 的临时文件替换保存方式，M2 的错误分类和指数退避改自该版本的 `src/policy.mjs`，M3 的 worktree、临时索引、补丁核对及参数数组命令执行参考其 `src/workspace.mjs`。M4 复用 Electron 隔离方式、加密本地设置、桌面布局/调色、几何图标及打包/测试经验。后台与 CLI 不依赖第三方 npm 模块，桌面和构建新增锁定 Electron、rcedit 依赖。后台、命令行与进程测试均在本仓库运行。[原型版权声明和 MIT 许可](LICENSES/xucheng-desk.txt) · [完整依赖说明](LICENSES/DEPENDENCIES.md)

## 已验证与待验证

### 0.3.21 大批源码交接、读取保护和跨段重试（2027-01-01）

从 `527e591` 接续。以下结果来自隔离 Git 工程、本机固定模型答复和实际运行的命令。报告、包和截图保存在本机。

- **跨版恢复。** 0.3.20 正式 CLI 请求 9 份共 945,798 字节的源码，构建失败后，下一轮输入估算 380,974 token。首次交接和普通继续都停在 244,000 上限。0.3.21 在相同目标、工作树和预算下接手第 2 段，保留旧检查点及原报告，分批补完 10,818 行。第 4 轮修正第 9 个文件第 1201 行并重建。共 8 轮、8 段，4 份命令报告退出码 2、0、0、0。核对 10,800 笔应收 3,159,000 分，旧命令重放 0 次。[旧包](artifacts/audit-052-large-0.3.20.json) · [新版](artifacts/audit-052-large-0.3.21.json)
- **文件保护。** 只读取材料时普通文件逐项反馈错误。编辑和命令仍先做整批预检。必要材料优先，超预算后仅缩短发送副本，保留项目规则、整文件摘要、实际行号和待补读范围。自动缩减后禁止用片段整写或删除，局部替换校验整文件摘要。仅有行号时，复核须补查原文。更短的重复摘录消耗停滞预算。[修复前](artifacts/audit-052-before.log) · [修复后](artifacts/audit-052-after.log) · [保护回归](artifacts/audit-052-safety-after.log)
- **跨段重试。** 每段 1 轮、额外重试 1 次，分别交替调用工具和读源码、提前验收和读源码。旧版在两次相同失败后仍收到第 4 次请求，由测试服务主动叫停。新版在第 3 轮保存第 2 份失败报告并停止，手工继续后两例均在第 8 轮修复并完成。改变工作树、命令、诊断或输出时重新比较实际结果。[旧版](artifacts/audit-052-alternating-0.3.20.json) · [新版](artifacts/audit-052-alternating-0.3.21.json) · [重试回归](artifacts/audit-052-retry-after.log)
- **原生和默认轮次。** 官方 Codex 0.180.0、本机模拟网关和固定 Responses 运行 8 轮、6 个原生线程，分布 2、1、2、1、1、1。输入估算峰值 15,990，上限 16,000。实现和复核从第 121 和 116 行补读，1001 克结算从 700 修正到 900 分，5 份命令报告和 20,004 项独立验算通过。另用默认上限跑了 104 轮，分布 100、2、2。第 101 轮接手第 100 轮失败构建，修正手续费后 1,980 笔合计 413,940 分。[原生](artifacts/audit-052-native-case-0.3.21.json) · [默认上限](artifacts/audit-052-default.json)
- **交付。** `npm.cmd test` 运行 275 项全部通过。便携版桌面套件完成 57 次模拟请求，执行详情显示实际交接的 1–240 行、待补读范围和另一份文件的错误。重开后 390 像素 CSS 视口可查。启动器 5 个测试窗口均已关闭，重连使用同一后台。Windows x64 预览包未签名，核对 2,057 个便携文件、52 个应用文件和 79 个源码文件。[回归](artifacts/audit-052-tests.log) · [桌面](artifacts/audit-052-desktop-suite.log) · [宽屏](artifacts/desktop-0.3.21/source-ranges.png) · [窄屏](artifacts/desktop-0.3.21/source-ranges-narrow.png) · [启动器](artifacts/audit-052-launcher-desktop.json) · [包校验](artifacts/audit-052-release-final.json) · [双仓记录](artifacts/audit-052-final.json)
- **待实测。** 回放 046 轮 9 份真实历史答复，解析成功。047 轮的指定服务请求仍是 1 次派发、0 回复、HTTP 403。052 轮新增真实请求 0 次。线上自主编码质量与费用待服务确认支持当前接入方式后验证。[历史回放](artifacts/audit-052-evidence-replay.json) · [冻结目标](artifacts/audit-052-readback.json) · [服务核对](artifacts/audit-052-provider-public.json)

### 0.3.20 同一文件内撤回或改写失败用例（2027-01-01）

从 `4db6999` 接续，沿用存档格式 1 至 10。051 轮各案例的模型输出与复核意见均由本机固定服务提供。Git 工作树、获准的命令、验收、报告回读和桌面操作实际执行。案例覆盖一次撤回、一次迁移和一次等效改写，复核结论仍由模型根据具体项目判断。以下大体积验收材料保存在本机。

- **构建和回归。** `npm.cmd test` 一次通过 267／267，失败、取消和跳过均为 0。`npm.cmd run dist:win` 生成未签名的 Windows x64 便携预览版及源码包。对照 2,057 个便携文件、52 个应用文件和 79 个源码文件，最终交接文档随包同步。[完整回归](artifacts/audit-051-tests.log) · [构建](artifacts/audit-051-build.log) · [压缩包校验](artifacts/audit-051-release-final.json) · [双仓库与交付记录](artifacts/audit-051-final.json)
- **从 0.3.19 中途升级。** 用旧包第 6 段验收启动时的真实快照和已落盘的失败报告模拟中断，在同一个隔离工程改用新版继续。保留了前 5 个检查点、2 份命令报告和格式 10。核对后取得 `modifiedFiles`、报告与两份待读文件。旧档缺少行级快照时，新增行原文保持缺省。固定回复依据首问和当前源码要求补回 1001 克用例，最终复验通过。重启增发和新增命令均为 0，累计 5 次命令无重放。[升级实测](artifacts/audit-051-upgrade.json)
- **保存与核对。** 在正式验收启动前，从同一个 Git 快照提取本次退回后确认写过的路径中的新增行。首次正常退出且退出码非零的验收保留该样本。稳定复验通过后，按路径和原文出现次数与完整差异核对。仅行号变化时原文仍可匹配。仍在差异内的文件由 `removedLines` 给出减少的新增行，整文件退出差异沿用 `missingFiles` 和 `restoredFiles`。历史摘录单独提供给复审，复核引用当前改动时仍须有当前代码依据。样本限 64 行、每行最多 1,024 字节、记录数组最多 8 KiB。取样或发送时发生省略会标记 `linesTruncated`。超限、二进制和排除目录的内容可能缺失，具体行为及测试覆盖须查阅当前文件和报告。[修复前 0／2](artifacts/audit-051-before.log) · [修复后 2／2](artifacts/audit-051-after.log) · [边界和恢复 8／8](artifacts/audit-051-bounds.log)
- **撤回与中断恢复。** 旧包中 `check.mjs` 保留 1000 克断言，仅撤回第 12 行 1001 克断言。原报告只写“退出码 1”。首轮复审与后续补读都缺少原行，测试服务主动返回受阻。两个版本均在隔离工程实际启动验收、保存当时的在途快照，报告落盘停机后恢复快照，模拟检查点尚未提交。新版重启增发和新增命令均为 0，人工核对后继续。第 8、9 段都能找回第 12 行及第 6 段原报告。退回补回用例后复核通过并完成。共 13 次本机派发，含 1 次为准备中断窗口模拟的 403。12 份答复形成 11 个检查点和 1 条已核对报告，5 次命令与实际进程记录一致，2,501 项独立验算通过。[旧版复现](artifacts/audit-051-withdrawn-0.3.19.json) · [新版验收](artifacts/audit-051-withdrawn-0.3.20.json)
- **跨文件迁移。** 规划模式每段 2 轮，15 次派发、15 个检查点、10 段，第 6、7、10 段由达到轮数上限触发。第 8 轮验收复现 `700 !== 900`，第 9 轮保留原文件 1000 克断言，将 1001 克断言迁移至 `boundary.test.mjs`。旧包依靠测试脚本主动补读也能完成任务，但复核缺少原行。新版第 13 至 15 轮均看到 `base.test.mjs` 第 5 行。第 15 轮换段后读回第 8 轮失败报告、第 12 轮成功报告及两份测试，确认同一断言在新文件第 3 行且实际执行。7 份命令报告与原件一致。重启增发 0，完成前复验和 2,501 项独立验算通过。[旧版](artifacts/audit-051-plan-0.3.19.json) · [新版](artifacts/audit-051-plan-0.3.20.json)
- **等效改写与原生交接。** 正式 CLI 调用官方 Codex 0.180.0 app-server，本机模拟 Magpie 和 Responses。11 轮、6 个原生线程，段长 2、2、2、2、2、1。第 6 轮验收退出 7，第 7 轮修正实现、保留第 6 行并将第 7 行改为等值断言，实际构建一次。第 9 至 11 轮复审均收到原失败行。第 11 轮在新线程读回失败和成功两份报告及改写后的测试。旧实现运行原断言和改写后的断言分别退出 7、1，新实现均退出 0。5 份命令报告逐项匹配，20,004 项独立验算通过。[原生案例](artifacts/audit-051-native-case-0.3.20.json) · [执行日志](artifacts/audit-051-native-case-0.3.20.log)
- **默认轮数。** 使用便携包内置 Node 与 CLI，沿用 100 轮和 244,000 token，99 页检索 1,980 笔订单。第 100 轮构建退出 2，第 101 轮按上限换段接手原报告、`FEE001` 诊断、源码与 413,820 分小计，修正手续费类型后重建。第 102 轮自动验收，第 103、104 轮独立复核。三段 100、2、2 轮，峰值估算 149,992 token，最终应收 413,940 分。测试包为同步最后交接文档前的构建。[默认上限](artifacts/audit-051-default.json) · [核验清单](artifacts/audit-051-release-before.json)
- **桌面与启动入口。** 正式包桌面套件通过，模拟请求 57 次。“复验时有变化的新增行”展开可见 `boundary.mjs` 第 3 行的原文，窄屏按 390 × 830 CSS 视口检验换行及横向溢出。核对了失败和通过报告的入口，重开仍能查看历史行。日常入口另验启动互斥、附接网关、自启、关窗及重连，两次诊断连接同一后台，5 个测试窗口和自有进程退出，已存设置与旧版归属保留，入口验证模型请求 0。[桌面套件](artifacts/audit-051-desktop-suite.log) · [宽屏](artifacts/desktop-0.3.20/quality-pass.png) · [窄屏](artifacts/desktop-0.3.20/quality-restored-narrow.png) · [启动器验收](artifacts/audit-051-launcher-desktop.json) · [本机说明](artifacts/Start-Coding-0.3.20.md)
- **服务与真实材料。** 本机 Codex CLI、npm 和官方 GitHub 稳定版均为 0.180.0，指定服务的公开首页未提供支持当前 app-server 接入的确认。离线解析 046 轮 9 份真实历史答复，包含 5 份数组证据及旧版拒收的 2 份复核，新版均能解析。新版 CLI 读回 047 轮冻结副本，原目标保留 1 次派发、0 轮、0 检查点和上次 HTTP 403。051 轮新增真实请求 0。上游实时可用性、真实模型的自主判断和实际费用仍待验证。[公开信息](artifacts/audit-051-provider-public.json) · [历史答复](artifacts/audit-051-evidence-replay.json) · [冻结目标读回](artifacts/audit-051-readback.json) · [离线检查](artifacts/audit-051-live-inspection.json)

### 0.3.19 编码冲突重试、失败测试和中断接续（2027-01-01）

从 `cd42695` 接续，沿用存档格式 1 至 10。050 轮对照了两个指定项目的新版本。Pirten 会话交接 0.11.1 强调恢复前核对现场和有效证据，Pirten Orchestrator 0.1.4 的公开说明强调工具完成后再交接。本项目由后台分别记录派发、答复计轮和命令完成状态。新段沿用同一个目标和工作树，独立复核和角色转换也会开启新段。验证用的新增回复来自本机固定服务，Git、Node 和便携版 CLI 实际执行。下列 artifacts 链接均为本机验收材料。[会话交接](https://github.com/yunhanhai/magpie-handoff/blob/b2c7d8d8898006b972d29e1d79e47d2c6717c6ec/README.md) · [Pirten Orchestrator](https://github.com/wzj1122/pirten-orchestrator/blob/6697af6644195d96ae2ff960770a8be49ad8a3ca/README.md)

- **默认 100 轮。** 重制包用内置 Node 提交代码目标，省略轮数和上下文参数，读取到 100 轮和 244,000 token。分页检索 `ledger.mjs` 中的 1,980 笔订单，第 100 轮准备交接，构建因手续费类型错误退出 2。第 101 轮由轮数上限触发新会话，收到原失败报告、`FEE001` 文件行列、源码、已核对的 413,820 分小计和下一步。按摘要局部修改手续费为整数 120 后构建通过。第 102 轮自动验收，第 103、104 轮独立复核，再确认完成。实际 104 次请求、104 个检查点，段长为 100、2、2，四次命令退出码依次为 2、0、0、0，最终应收 413,940 分。峰值估算 149,992 token。该案例使用本机固定 Chat Completions，实测 ZIP 对应最后同步交接文档前的构建。[默认上限实测](artifacts/audit-050-default.json) · [日志](artifacts/audit-050-default.log) · [实测包清单](artifacts/audit-050-release-rebuilt.json)
- **构建和回归。** `npm.cmd test` 首轮通过 261／261。补入中断接续和旧档核对后，完整回归通过 263／263，失败、取消、跳过均为 0。`npm.cmd run dist:win` 生成 Windows x64 未签名预览版和源码包。首包与补齐旧档回退前的中间包已分别留作对照。重制包校验覆盖 2,057 个便携文件、52 个应用文件与 79 个源码文件。最终交接文档随包同步。[首轮](artifacts/audit-050-tests.log) · [最终回归](artifacts/audit-050-tests-final.log) · [构建](artifacts/audit-050-build-release.log) · [压缩包校验](artifacts/audit-050-release-final.json) · [交付记录](artifacts/audit-050-final.json)
- **桌面复核。** Windows 桌面套件初测和重制包复验均通过，各用 57 次模拟请求。复核卡显示已还原的 `check.mjs` 和保留用例的 `boundary.mjs`，能分别打开失败和成功报告。重开后路径与两个报告 ID 一致，390 × 830 CSS 视口下提示和长路径可换行。[桌面复验](artifacts/audit-050-desktop-suite-recheck1.log) · [宽屏](artifacts/desktop-0.3.19/quality-pass.png) · [窄屏](artifacts/desktop-0.3.19/quality-restored-narrow.png)
- **本机启动。** [Open-Coding-0.3.19.cmd](artifacts/Open-Coding-0.3.19.cmd) 使用 data/coding。验证了启动、查询、停止的互斥锁，附接独立网关后停止客户端保留网关。入口自启网关后关窗再开，两次诊断连接同一后台。5 个窗口和全部测试自有进程均已退出。已存设置、旧版网关归属和原 GUI 均已核对。入口验证新增模型请求 0。[本机说明](artifacts/Start-Coding-0.3.19.md) · [启动验收](artifacts/audit-050-launcher-desktop-recheck1.json)
- **文件冲突和轮数。** 0.3.18 遇到相同的过期编辑，文件名 `billing.mjs`、`checkout-price.mjs`、`context_length_exceeded.mjs` 分别导致停止、重试、换段。新版只对有 HTTP 状态或原生服务来源的错误解析配额和会话提示，仍识别明确的服务错误码。三个目标都按预算重试，各完成 5 轮，段长 2、2、1。保留后加的人工注释，将单价从 150 分改为 175 分，两件合计 350 分。9 份命令报告均通过。[旧包](artifacts/audit-050-policy-0.3.18.json) · [新版](artifacts/audit-050-policy-0.3.19-recheck1.json) · [修复前 0／3](artifacts/audit-050-policy-before.log) · [修复后 3／3](artifacts/audit-050-policy-after.log) · [相关回归 9／9](artifacts/audit-050-policy-related.log)
- **官方 Codex 0.180.0 原生线程。** 便携包调用官方 app-server，本机模拟 Magpie、Responses 和人工修改。第 2 轮拟改两个文件，第二个文件的摘要已过期。预检保留两个文件，工具启动 0 次。旧包到此受阻。新版使用 1 次重试，因上段已满 2 轮，第 3 轮开启新线程重读两处源码。第 4 轮按新摘要修改，保留 35 分手续费，构建一次。第 5 轮再换线程，读到 `build due=335`。5 份回复、5 个检查点、3 个原生线程，3 份命令报告与 202 项独立断言通过。[旧包](artifacts/audit-050-native-case-0.3.18.json) · [新版](artifacts/audit-050-native-case-0.3.19-recheck1.json)
- **修复时撤回测试。** 只收集最近一次退回后已确认的文件写入，包含已核对的中断写入。启动验收前与当前 Git 差异求交，随在途记录保存。首次正常退出且返回非零的验收保留新增和修改路径。复验时已退出差异的部分分别列入 `missingFiles` 和 `restoredFiles`。旧包在 `check.mjs` 被还原后漏掉这条线索，固定回复返回受阻。新版每段 1 轮，13 次派发含一次模拟 403，12 份答复对应 12 个检查点，6 次按轮数换段。重启后复核能按 ID 读回 `700 !== 900`，发现 1001 克用例被撤回，再退回补测。复核顺序为退回、退回、通过。5 份命令报告逐项核对，独立验算 2,501 项。路径退出差异提示复核等效覆盖，同一文件仍有差异时，单条断言的去留需要结合源码判断。[旧包](artifacts/audit-050-quality-0.3.18.json) · [新版](artifacts/audit-050-quality-0.3.19-recheck1.json) · [修复前 0／2](artifacts/audit-050-repair-before.log) · [修复后 2／2](artifacts/audit-050-repair-after.log)
- **迁移测试与规划。** 正式 CLI 的 `--plan --quality-review --rounds 2` 完成 15 轮、10 段，段长为 1、1、1、2、2、2、2、1、2、1。第 6、7、10 段由轮数触发。第 7 轮用已授权的 Git 命令暂存已有测试，第 8 轮单独验收失败。第 9 轮还原原文件和索引，把同一断言移到 `boundary.test.mjs`。第 15 轮跨段读回第 8 轮失败报告、原修复任务和第 12 轮成功报告，确认两个文件都已执行。重启增发 0，最终完成。7 份报告与原件一致，独立验算 2,501 项通过。[正式包规划报告](artifacts/audit-050-plan-0.3.19-recheck1.json)
- **命令完成与检查点之间中断。** 在隔离工程中用验收进程保存实际在途快照，命令报告落盘、停止后台后恢复该快照，模拟检查点尚未提交。首包核对后已取回失败报告，但新会话还沿用“运行验收”的旧待办。新版根据最近核对结果、角色、周期、任务修订与检查点位置提示先核对失败报告再修正，保留上一轮原文。重启增发和增命令均为 0，普通继续被拦截。核对后完成 12 个有效段、11 个检查点和 1 条已核对报告。5 次命令逐项匹配，无重放。另三份副本改动进程 ID、参数或用途后均被拒收。旧档缺少顶层周期时从来源会话恢复，初始修订按 0 处理。内存对照覆盖 4 种元数据、2 个版本、32 次显式换段观察。[首次复现](artifacts/audit-050-recovery-0.3.19.json) · [重制包复验](artifacts/audit-050-recovery-0.3.19-recheck1.json) · [旧档对照](artifacts/audit-050-cycle.json) · [修复前 0／2](artifacts/audit-050-next-before.log) · [旧档补验 1／2](artifacts/audit-050-next-legacy-before.log) · [修复后 2／2](artifacts/audit-050-next-legacy-after.log)
- **真实材料和服务边界。** 用新版便携包离线解析 046 轮真实任务的 9 份历史答复，5 份数组证据和当时被拒收的 2 份复核均通过解析。047 轮的指定上游最后一次实际请求返回 HTTP 403，提示仅支持官方交互式客户端。新版 CLI 读回冻结副本，原目标仍为 1 次派发、0 份回复、0 检查点，原始字节和工作树一致。050 轮新增真实模型请求 0。指定服务当前可用性、真实模型自主编码和复核表现、长链续跑及费用仍待在线验收。[历史答复回放](artifacts/audit-050-evidence-replay.json) · [上游原记录](artifacts/audit-047-provider-result.json) · [新版读回](artifacts/audit-050-readback-recheck1.json) · [离线核对](artifacts/audit-050-live-inspection.json)

### 0.3.18 重新规划与历史任务回看（2027-01-01）

从 `36bd6e2` 接续。049 轮沿用目标格式 1 至 10。下列新模型答复均来自本机测试服务，文件、Git 工作树、命令与桌面操作实际执行。预算对照单独使用内存样本。

- **构建和回归。** `npm.cmd test` 一次通过 255／255，失败、取消、跳过均为 0。`npm.cmd run dist:win` 生成 Windows x64 未签名预览版和源码包。核对 2,057 个便携文件、52 个包内应用文件和 79 个源码文件。交付记录及大体积验收材料留在本机 artifacts 目录。[完整回归](artifacts/audit-049-tests.log) · [构建](artifacts/audit-049-build.log) · [压缩包校验](artifacts/audit-049-release-final.json) · [双仓库与交付记录](artifacts/audit-049-final.json)
- **桌面与本机入口。** 对正式 Windows 包运行 `node ./scripts/check-desktop.mjs './artifacts/Xucheng-Agent-0.3.18-win-x64/Xucheng Agent.exe'` 通过，模拟请求 57 次。套件在追问后核对首个任务的失败、中断、成功报告 ID，并从历史任务打开中断报告原文。本机 [Open-Coding-0.3.18.cmd](artifacts/Open-Coding-0.3.18.cmd) 沿用 data/coding。锁竞争下启动、查询、停止均拦截，附接网关后停止保留原网关。私有网关正常启动，关窗后重开连接同一后台。5 个测试窗口与本次自有进程均已退出，已存设置及旧版所有权记录保留。启动器验证新增模型请求 0。[桌面套件](artifacts/audit-049-desktop-suite.log) · [启动验收](artifacts/audit-049-launcher-desktop.json) · [本机说明](artifacts/Start-Coding-0.3.18.md)
- **主会话重新规划。** 0.3.17 在首周期完成 18 轮、3 个子任务后重启并追问。早期规则任务已离开最近 8 步，规划输入仅有旧要求、状态、修订和摘要。测试服务因缺少原报告 ID 主动返回受阻。0.3.18 在切换计划时保存上次实际分工的 ID、周期、修订、要求、状态、完成位置和执行记录。主会话按新要求核对现场，继续同一规划时保留本阶段的下一步。若新分工产生前反复暂停和补充，继续沿用上次真实分工。新计划派发时移除旧清单。同名新任务有独立 ID。旧清单缺 ID 时保留已知要求。已核对操作、修订和周期边界在后台统一判断。[旧包对照](artifacts/audit-049-plan-0.3.17.json) · [修复前 0／3](artifacts/audit-049-plan-before.log) · [修复后 3／3](artifacts/audit-049-plan-after.log)
- **正式 CLI 长任务。** 上限 2 轮，同一目标依次修正续重计费、增加包邮、增加运费封顶。每周期修订第二项要求，经过实际失败用例、修改、构建、整体验收、独立复核与完成前复验。两次后台重启各新增 0 次请求。累计 54 次派发、54 份答复、54 个检查点、30 段。其中第 2、5、7、10、12、15、17、20、22、25、27、30 段由轮数上限触发。第 19、37 步从交接清单取得第 7／8、25／26 步的报告 ID，第 20、38 步读回失败验收与成功构建的输出，第 21、39 步换段后仍有完整清单。6 次工具、9 次自动验收、3 次完成前复验的报告均与 CLI 对应，含 3 次预期失败。三个阶段各 135 项报价断言通过，原工程干净。[新版报告](artifacts/audit-049-plan-0.3.18.json) · [日志](artifacts/audit-049-plan-0.3.18.log)
- **官方 Codex 原生线程。** 正式 CLI 调用 Codex 0.180.0，使用本机模拟 Magpie 与 Responses。2 个周期、11 次派发和答复、11 个检查点、8 段及 8 个原生线程，各段轮数 `[1,2,1,1,2,1,2,1]`。同段续接 3 次，子任务与主规划达到 2 轮上限后分别换至第 3、6 段。重启后第 7 步请求第 2 步的工具报告，第 8 步在新线程读回 `double=300`，最近一次工具输出为 `five=750`。两条工具各运行一次，3 次验收、2 次完成前复验通过，7 份报告与 CLI 匹配，独立断言 202／202。原工程干净，两个后台及 11 个 app-server 均已退出。[原生演练](artifacts/audit-049-native-case-0.3.18.json)
- **上下文预算。** 源码与 0.3.17 正式包在内存中对照 32 项任务，每项 4,000 字要求和 6,000 个 UTF-16 单元的摘要。旧版估算最低 322,532 token，超出 244,000 默认预算。新版只缩短发送副本中的历史摘要，标记 `summaryTruncated`，保留完整要求、ID、修订和执行记录，估算 235,867 token。64,000 上限下必要材料仍超限，0 派发、0 轮并提示调整。提高到 500,000 后，同一目标和会话恢复完整摘要。旧版无 ID 清单亦可接续。[预算修复前 1／2](artifacts/audit-049-budget-before.log) · [修复后 2／2](artifacts/audit-049-budget-after.log) · [版本对照](artifacts/audit-049-budget-recheck1.json)
- **桌面历史。** 从原检查点和中断核对事件按任务 ID 恢复最近派发修订，按周期与修订匹配报告。0.3.17 两个同名任务中，历史任务只有要求。新版新目标和旧版存档副本均能从“此前的子任务”打开 `price.mjs` 的 300 分原价报告，当前任务对应 `discount.mjs` 的 240 分折扣报告。每组 6 份 CLI 原件一致。1480 × 1080 视口按回车打开，重开保留展开，390 × 920 CSS 视口点击后抽屉关闭，报告原文匹配，均无横向溢出。旧档回看新增 0 次请求。首次新版助手漏发回车文本，按桌面套件补齐后复验通过。[旧版](artifacts/audit-049-desktop-case-0.3.17.json) · [首次助手](artifacts/audit-049-desktop-case-0.3.18.json) · [新版](artifacts/audit-049-desktop-case-0.3.18-recheck1.json) · [旧档回看](artifacts/audit-049-desktop-case-0.3.18-legacy.json)
- **同段改要求。** 首次请求被拒时 0 轮，修改任务后可复用本段。后续首次命令中断并核对，原桌面仍取首条错误的修订 0。现在同段选取最新派发修订 1，能够与后台的中断报告匹配。内存助手首次加载浏览器依赖失败，调整模块加载后复现并修复。开发时后台状态函数曾有语法错误，修正后关联专项由 4／7 变为 7／7。[修订复现](artifacts/audit-049-revision-before-recheck1.log) · [修订复验](artifacts/audit-049-revision-after.log) · [首次专项](artifacts/audit-049-history.log) · [专项复验](artifacts/audit-049-history-recheck1.log)
- **历史记录的省略提示。** 在三周期已完成目标的隔离副本中分别模拟缩短摘要、编辑路径和命令预览。新版后台的桌面接口准确标识三处省略，完整摘要及旧版无 ID 摘要正常显示。6 个历史任务的周期、修订和执行记录逐项匹配原结果。读回前后原件和副本各自的摘要一致。[桌面接口校验](artifacts/audit-049-preview.json)
- **早期真实存档。** 取 0.3.0 的格式 5 代码目标在内存副本中追问。正式包从已完成的第 9 段准备第 2 个规划周期、第 10 段第 1 轮，原轮数上限 100。规划和桌面分别还原两项任务、修订 0／1、完成步 5／8 和 3 条编辑记录。4 份原报告全部读回，2 份属于子任务，2 份属于整体目标。255 项字段与完整性比较通过，6 份原件摘要一致。全程离线，沿用原报告。[脱敏结果](artifacts/audit-049-old-plan.json)
- **真实服务。** 此轮新增真实供应商请求 0。新版 CLI 在隔离副本读回 047 轮受阻目标，仍为 1 次派发、HTTP 403、0 轮、0 检查点、0 报告。工作树干净，原件、冻结存档和副本的 SHA-256 一致。真实服务接续、中型任务的生成质量和计费仍待验证。[原请求](artifacts/audit-047-provider-result.json) · [正式包离线读回](artifacts/audit-049-readback.json) · [接续前离线检查](artifacts/audit-049-live-inspection.json)

### 0.3.17 大段编辑与请求恢复（2027-01-01）

从 `3ae6f96` 接续。048 轮沿用目标格式 1 至 10。全量 `npm.cmd test` 一次通过 249／249，失败、取消、跳过均为 0。正式包 `node ./scripts/check-desktop.mjs './artifacts/Xucheng-Agent-0.3.17-win-x64/Xucheng Agent.exe'` 通过，模拟模型请求 56 次。Windows 便携版为未签名预览版，压缩包核对 2,057 个便携文件、52 个包内应用文件及 79 个源码文件。[完整回归](artifacts/audit-048-tests.log) · [桌面套件](artifacts/audit-048-desktop-suite.log) · [压缩包校验](artifacts/audit-048-release-final.json) · [双仓库与交付记录](artifacts/audit-048-final.json)

- **原生上下文。** 已经确认的原生答复可能包含大段编辑，检查点重放只保存提炼后的结果。续接时用上次已确认的用量加上新输入估算，与同段重放估算比较，按较大值判断是否换段。收到新的有效用量时以服务值为准，缺失时同段续接会累加本轮输入和原始答复，重建线程走重放估算。19,542 字节的编辑案例在重启后复现了 15,900／16,000 token 仍沿用原线程的问题。修复后提前换段，宽预算下同段续接缺用量的估算从 9,454 修正为 16,481。刚好等于上限可续接，少 1 token 会换段。专项修复前 1／4，修复后 4／4，另有相关 7／7。[修复前](artifacts/audit-048-native-before.log) · [修复后](artifacts/audit-048-native-after.log) · [相关计量与中断](artifacts/audit-048-native-related.log)
- **恢复检索。** 当前一轮连续完成并马上派发下一轮时复用刚得到的结果。请求失败、等待重试、重启或人工继续时，复用原查询的关键词、路径、模式和偏移，对现有工作树重新检索。检索范围失效时清除旧结果并记录错误。CLI 专项在 403 后重启、429 后自动重试，文件与检索均依次读到 A、B、C，构建命令只执行一次。旧记录的检索对象仍可继续使用。
- **重复命令。** 后台核对命令参数、状态、输出、诊断和差异摘要。构建从 pending 变为 ready 时允许继续。重复相同命令产生的报告 ID、时间、进程号和自身引起的目录增长，以及 Node 测试输出中的标准用时字段，均从停滞判断中排除。原报告和实际传送内容保留。验证了页满、页外新增、游标改变、报告损坏、外部新报告、测试名称、数量、跳过原因和业务耗时变化。工具专项修复前 0／4、修复后 4／4。追加的 Node 用时对照首次失败，处理后通过。[旧版](artifacts/audit-048-tools-before.log) · [新版](artifacts/audit-048-tools-after.log) · [用时对照](artifacts/audit-048-timing-before.log) · [用时修复](artifacts/audit-048-timing-after.log)
- **正常原生入口。** Windows 正式 CLI、Codex 0.180.0、Git、文件和命令实际运行。模拟 Magpie 和本机 Responses 在第二段首次请求返回 403，保存为本段 1 次请求、0 轮。手工将源码第 1 行的 40 移到第 2 行并改为 41。重启后请求增量为 0。继续同一目标时，0.3.16 仍将第 1 行 40 交给模型，0.3.17 的正文和检索一致。新版首次演练的私有答复同时请求 edits 和 search，后台按现有规则拒绝。助手改为编辑后用 readFiles 核对，重建案例通过。6 次派发、5 份答复、5 个检查点，3 段各 2／2／1 轮，含未获答复的线程共 4 个原生线程。原工具仅调用一次，原报告和目录匹配，5 份报告中有 1 次预期失败。修改到 42 后独立复核、完成前复验和 101 项断言通过，原项目干净，6 个原生客户端和 2 个后台均已退出。[旧包对照](artifacts/audit-048-native-case-0.3.16.json) · [首个新版记录](artifacts/audit-048-native-case-0.3.17.json) · [新版复验](artifacts/audit-048-native-case-0.3.17-recheck1.json)
- **正式桌面与同一目标追问。** 使用本机 Chat Completions 固定回复，两阶段多仓运费任务首次通过。关窗后后台继续。第 2 段第 2 轮首次派发时模拟 403，后台停在该段 2 次请求、1 轮。停止后台并在工作树的运费模块首行手工加注释。重启后点击“继续执行”，同段同轮的检索位置从第 10 行更新到第 11 行，正文及原始报告匹配。展开交接记录看到第 2 段 2／2 轮、3 次请求，旧构建的文件已变化，新验收对应接手时文件。确认完成后重启并向同一目标追加满额包邮要求，保留人工注释。共 15 次派发、14 份答复与检查点、8 段（2、2、2、1、2、2、2、1 轮）、10 份真实命令报告。两阶段独立验算 14,100 和 17,700 项断言全过。已目视核对受阻、两阶段审查、交接和完成 5 张截图。[桌面记录](artifacts/audit-048-chat-1798741217149.json) · [交接截图](artifacts/audit-048-chat-1798741217149-handoff.png) · [完成截图](artifacts/audit-048-chat-1798741217149-completed.png)
- **停滞与人工继续。** 正式包 CLI 在每段 1 轮、额外重试 1 次下运行真实 Node 测试，含跳过与 TODO 标记。前 4 份报告只有测试用时变化，目录随命令增长。第 3、4 段各记录一次 NO_PROGRESS，第 4 段后按预算等待人工处理。手动继续后原工作树在第 5 段通过验收并确认完成。5 份本机固定回复，6 份命令报告的 CLI 输出均匹配原件。[验收记录](artifacts/audit-048-stall.json)
- **本机入口。** 使用 [Open-Coding-0.3.17.cmd](artifacts/Open-Coding-0.3.17.cmd) 和原 data/coding。锁竞争时启动、查询、停止均已拦截，接入独立的测试网关时停止操作保留了网关。普通 CMD 启动本版私有网关、关窗后后台继续、重新连接同一后台均通过。原 GUI、已存设置和旧版网关所有权记录保留。初次助手过早关窗，第一次复验的诊断窗口提前退出，改用独立 Windows PowerShell 5.1 并等待窗口就绪后验收通过。5 个自有窗口均已关闭，模型请求增量为 0。[本机说明](artifacts/Start-Coding-0.3.17.md) · [启动验收](artifacts/audit-048-launcher-desktop-recheck2.json)
- 供应商公开材料仍无法确认当前接入方式。真实目标与冻结副本见 [047 轮脱敏记录](artifacts/audit-047-provider-result.json)。本轮演练新增真实模型请求 0，真实中型任务的生成质量和费用待验证。 0.3.17 正式 CLI 在隔离目录读回该目标，核对唯一目标 blocked、1 次派发、0 轮、0 个检查点、0 份报告，工作树干净。原件、冻结副本和隔离副本摘要一致。新版私有接续助手已通过离线检查，线上分支仍待服务恢复后验证。[读回记录](artifacts/audit-048-readback.json) · [离线检查](artifacts/audit-048-live-inspection.json)

### 0.3.16 复核证据与多实例编程入口（2027-01-01）

从 `main` 的 `75ae6cd` 接续。本轮有两项从旧现场复现的修复。

- **更正 046 轮“复核缺字段”的判断。** 回放原生线程的公开答复后确认，两次复核都给出了完整的 `review`，`evidence` 分别是 4 项和 3 项文本数组。旧 `readProgress` 把数组置空，导致两次复核被拒收。第 3 段的两份进度也因此丢失依据。`src/model-policy.mjs` 现在按行合并纯字符串数组，去除空项，仍以最长 3,000 字符的字符串保存。`src/model-run.mjs` 和 `src/quality-review.mjs` 明确输出要求，复核时拒收空白或混合类型的证据。原 9 份答复离线回放，5 份数组均保留，两次复核分别保留 424 和 388 字符，拒收数从 2 降为 0。原 14 份材料摘要一致。回放逐条复用当时的输入，无法据此推算线上节省的轮数或费用。[回放](artifacts/audit-047-evidence-replay.json) · [修复前](artifacts/audit-047-evidence-before.log) · [修复后](artifacts/audit-047-evidence-after.log)
- **多实例选择。** 同机安装版优先于 PATH 中的便携版，且离线便携 CLI 在未指定监听地址时，实际发现了运行中的另一套网关。`src/magpie.mjs` 允许用 `XUCHENG_MAGPIE_CLI` 指定绝对路径，发现和请求各自固定使用同一客户端。指定便携版时检查本地网关记录的 PID 和地址，`src/ipc.mjs`、`src/daemon.mjs` 核对显式客户端选择，目标仍按连接方式、地址和模型保存。`src/diagnostics.mjs` 为下次启动和当前后台提供路径。旧 PID、不同客户端及无效路径均已覆盖。单独模拟仅地址失配时为 0 派发、0 轮，修正地址后原目标 1 轮完成。[修复前](artifacts/audit-047-gateway-before.log) · [修复后](artifacts/audit-047-gateway-after.log) · [地址恢复](artifacts/audit-047-portable-recovery.log)

正式 0.3.16 包以两个新建的 Git 示例项目验证两阶段多仓运费任务。首阶段先复现 1,800 分与应收 1,400 分的偏差，修改报价、结算和共享算法，新增边界测试。确认完成并重启后台后，对同一目标追加满 10,000 分包邮。新用例先复现多收 1,400 分，再修改实现，检查 9,999／10,000／10,001 分及原单参数报价。每条路径各有 14 份固定答复、14 个有效检查点和 8 段，段内轮数均为 `[2,2,2,1,2,2,2,1]`。第 2、4、6、8 段由轮数上限触发，第 3、7 段进入独立复核，第 5 段接收追问。每条路径各有 2 次模块加载与空订单冒烟检查、6 次自动验收和 2 次完成前复验。独立验算分别通过 3,525 组订单的 14,100 项断言和 3,540 组订单的 17,700 项断言。两个原项目均干净。

- 桌面通过高级任务提交，关窗后后台继续，重开后确认完成。重启后台并通过输入框追问，复核读取了旧段的完成报告。脚本首次把“确认完成”限定在错误容器，改用实际操作按钮后重建案例通过。Chat Completions 回复由本机提供，正式 Electron、后台、Git、文件和 Node 命令实际运行。[桌面案例](artifacts/audit-047-chat-1798737113579.json) · [完成截图](artifacts/audit-047-chat-1798737113579-completed.png) · [首次助手记录](artifacts/audit-047-chat-1798736986928.json)
- 正式 CLI 和官方 Codex 0.180.0 的 `app-server` 实际运行，Magpie 及 Responses 在本机模拟。8 段各一个原生线程，同段续接。14 轮数组证据逐条核对，53 条报告目录与正文来源匹配。首阶段完成报告在第 9、14 个检查点中仍指向第 4 段的 `afterStep=7`。14 次模拟授权均已回收，14 个原生客户端均已退出。[原生案例](artifacts/audit-047-native.json) · [日志](artifacts/audit-047-native.log)
- 本机日常入口 `artifacts/Open-Coding-0.3.16.cmd` 使用私有网关和独立 `data/coding`。首次加密保存、三次诊断、关窗重连、普通 CMD 启动和停止自有进程通过。已核对两张设置与诊断截图，启动验收新增模型请求 0。首版私有启动脚本误将目录尾部的网关 URL 计为模型，已按供应商和模型名格式修正。独立外部网关的附接和并发锁竞争未专项验证。私有配置、案例和启动脚本仅保存在本机。[操作说明](artifacts/Start-Coding-0.3.16.md) · [验收](artifacts/audit-047-launcher-desktop-recheck1.json) · [视觉核对](artifacts/audit-047-launcher-visual.json)
- **真实服务仍有阻塞。** 核对两套配置发现，原 GUI 的供应商设置未显式开启 `codexAsSent` 和 `passErrors`，未配置固定模型清单，全局设置缺少显式 `proxy`。私有实例使用 direct、单模型和上述两个选项。两者主机相同，046 轮 GUI 的 502／EOF 原因仍未确定。047 轮从正式桌面提交新目标 `30d67050-5741-4181-888e-a4ec6902abb2`，在私有网关上按原生线程确认指定供应商、主机和模型。上游及网关均为 403，提示使用最新官方交互式编程客户端。实际官方 CLI 与 npm、GitHub 稳定版均为 0.180.0。目标 blocked，1 派发、0 轮、0 检查点、0 命令，工作树干净，临时授权余量为 0。首次私有助手仅输出空错误代码，另据存档与网关记录核对了 HTTP 状态。该中型任务的真实生成质量、上游尝试次数及费用待验证。[真实请求核对](artifacts/audit-047-provider-result.json) · [原始运行](artifacts/audit-047-medium-1798736396245.json) · [版本](artifacts/audit-047-codex-release.json)
- 两组新增专项修复前各 0／2，修复后各 2／2。`node --test --test-concurrency=1 test/diagnostics.test.mjs test/model.test.mjs test/context.test.mjs test/native-turn.test.mjs test/quality-review.test.mjs` 通过 104／104。另单独复验上轮超时的主会话忽略源码案例通过，上轮其余两项超时案例已在本次 104 项中通过。正式 Windows 包完整桌面套件通过，模拟模型请求 56 次。本轮未执行全套 `npm test`。Windows 便携版仍为未签名预览版。发布资料核对 2,057 个便携文件、52 个包内应用文件及 79 个源码文件，双仓库提交与匿名访问结果见交付记录。[相关回归](artifacts/audit-047-regression.log) · [独立复验](artifacts/audit-047-prior-timeout.log) · [桌面套件](artifacts/audit-047-desktop-suite.log) · [包校验](artifacts/audit-047-release-final.json) · [交付记录](artifacts/audit-047-final.json)

### 0.3.15 已发送历史报告的结果绑定（2026-12-31）

从main的`24c2ccc83a844220f3415fbdf1095ae9a7e92c5f`接续，开始时工作树干净。先读项目约定、README、HANDOFF、报告结果绑定与人工复验的恢复流程。046轮使用D盘新隔离目录，保留旧目标、原项目、正式0.3.14包与发布摘要。

- 正式0.3.14包的规划场景完成16请求／回复／检查点、8段和5份实际报告。人工finish保持运行后stop／start恢复cancelled，blocked状态保存note与rounds=3，原来源会话、cycle1和afterStep8保持。`resume --checked`核对后进入cycle2 planning，新段0轮／0请求，新等待任务revision1生效，局部修改目标值为43，实际Node验收与最终finish通过。6条旧取消报告正文／目录来源准确，原项目5文件与旧证据6份SHA保持，13个自有PID退出。[规划验收](artifacts/audit-046-plan.json) · [日志](artifacts/audit-046-plan.log) · [补证](artifacts/audit-046-plan-proof.json)

- 正式0.3.14包的直接编码关闭／开启复核各完成7／13请求与检查点、3／6段、7份实际报告，合计20请求／回复／检查点、9段和14报告。人工finish中断后两次后台重启，blocked状态补充要求并从每段3轮改为2轮。普通resume提示先核对，`resume --checked`继续同一目标，新增quantityTotal(2)=84并重新验收完成。12条旧cancelled正文／目录来源保持，全部自有进程退出。[直接编码验收](artifacts/audit-046-finish-before-verified.json) · [日志](artifacts/audit-046-finish-before-verified.log)

- 旧044首接手自动验收中断目标的成功finish仅在第4检查点目录和第5检查点正文保存true／0，当前lastRealTest已替换，其余已提交与核对记录均缺该ID。新副本只将报告改为false／9后，正常CLI check、codeContext正文与目录仍接受，来源正确但结果绑定缺失。新增模型请求0，旧存档与6报告及旧045记录等10份引用SHA保持。[缺口复现](artifacts/audit-046-review-outcome-before.json) · [日志](artifacts/audit-046-review-outcome-before.log)

- `src/check-history.mjs`在既有在途、工具、最近结果、已发送最近结果、已核对与已提交记录之后，逐检查点检索`input.code.checks`和`input.code.checkHistory.checks`。仅使用匹配ID、passed为布尔值且没有读取error的结果，继续由原解析器核对passed、exitCode、reason、purpose、argv及可用workerPid。原来源派生及恢复事务沿用既有逻辑。README补充历史正文／目录的结果校验范围，产品与锁文件升级为0.3.15。

- 新增5项专项在修复前实际1通过、4失败，修复后5／5通过、0跳过。覆盖仅正文／仅目录保存成功与失败结果，前置读取错误或缺passed后仍绑定有效条目，改写通过状态、退出码和cancelled原因在readCheck、正常CLI、listChecks与模型正文／目录均拒收。7种既有优先级分支通过，恢复原报告后正常读取，目标与存档字节保持。[修复前回归](artifacts/audit-046-regression-before.log) · [修复后回归](artifacts/audit-046-regression-after.log)

- 新源码独立副本后验通过。原字节的CLI、正文与目录成功读取，false／9改写三处均拒收“不匹配”，恢复复制报告原字节后三处再读取true／0。来源会话及afterStep1保持，goal、session、checkpoints、finishExecutions深度一致，10份原引用SHA保持，自有后台退出，新增模型请求0。首次源码后验在版本字段尚为0.3.14时运行，使用本轮新读取器，其SHA与正式0.3.15一致。[源码后验](artifacts/audit-046-review-outcome-after.json) · [日志](artifacts/audit-046-review-outcome-after.log)

- 正式0.3.15包的两条直接编码场景完成20请求／回复／检查点、9段和14报告，12条旧取消报告正文／目录来源及结果保持。新要求quantityTotal(2)=84、两轮交接、两次后台重启及最终finish通过。3032个不同文件的370,730,424字节后验通过，3013份保护文件继承原2865份校验值。33个历史PID按创建时点核对，自有活动进程0。[新版直接编码](artifacts/audit-046-finish-after-win.json) · [日志](artifacts/audit-046-finish-after-win.log)

- 正式0.3.15包的新规划目标完成16请求／回复／检查点、8段和5报告。人工取消报告保持原会话、cycle1与afterStep8，blocked下note与guards=3持久保存，checked进入新cycle2 planning，新等待任务revision1和实际Node43验收通过，最终completed。6条旧正文／目录来源、7核心模块、原目标与5报告SHA、原项目5文件及18份保护证据通过，13个自有PID再次确认退出。[新版规划](artifacts/audit-046-plan-after-win.json) · [日志](artifacts/audit-046-plan-after-win.log) · [补证](artifacts/audit-046-plan-after-win-proof.json)

- 正式0.3.15包用包内Node独立运行旧报告副本后验，CLI、正文与目录的false／9改写均拒收，恢复原字节后重新读取成功。原来源、目标、模型计量、10份旧引用SHA保持，自有后台退出。Windows与源码ZIP的首次完整校验通过，分别2103／79项、52／79份工作区文件，便携目录2057文件与Windows ZIP逐字节一致。[新版旧报告后验](artifacts/audit-046-review-outcome-after-win.json) · [日志](artifacts/audit-046-review-outcome-after-win.log) · [首次包校验](artifacts/audit-046-release-before.json)

- 读取器专项完整28／28通过、0跳过。整套npm首跑实际236项、233通过、3失败、0跳过，退出码1。三项均触发`test/support.mjs`现有30秒等待，分别等待主会话汇总的blocked状态、工具恢复后的第5轮输入，以及反例退回后的blocked状态。三项单独复验各1／1通过，随后用同一命令联合复验3／3通过、0跳过。原始完整失败记录与全部复验日志保留。[读取器完整回归](artifacts/audit-046-check-history.log) · [整套回归](artifacts/audit-046-tests.log) · [联合复验](artifacts/audit-046-timeout-rechecks.log)

- 新增正式0.3.15的指定真实模型任务，使用当前Magpie0.1.7900 GUI网关、官方Codex0.180.0与D盘新隔离工程。目标`ba1bd1d7-9e81-4962-a9b5-3bd54d166814`首次3次原生派发均收到502 BadGateway和`api.xingchiapi.com/v1/responses`连接EOF。核对0回复及0文件操作后，以正常CLI对同一目标note／resume，再追加3次派发，累计6派发、0回复、0检查点、0工具报告，状态blocked。两次运行的自有后台、Codex和临时授权均清理，原GUI存活确认。初次JSON、日志、源码及goals原字节独立保留。[首次真实任务](artifacts/as-sent-real-046.json) · [同目标重试](artifacts/as-sent-real-046-retry-1.json)

- 使用D盘单供应商／单模型私有Magpie配置，沿用同一上游key，设置`codex=as-sent`、`errors=pass`、`proxy=direct`。官方Codex客户端在同一枚完整ID权限的临时key下，对完整ID与metadata wire ID各完成1次派发与非空回复，私有网关两条记录均为200，实际上游模型、供应商和主机匹配指定值。原GUI的6条502记录按原生线程ID核对，上游模型也匹配。原始Node诊断因client限制得到403，wire权限pattern发行被CLI拒绝，原记录保留，后续使用受允许的官方客户端和完整ID权限完成诊断。[官方客户端诊断](artifacts/real-046-private-native.json)

- 正式0.3.15包以正常CLI在私有配置中新建真实代码目标`3d78e054-9978-4486-a796-e370168d8a57`，完成9次原生派发／回复、7有效检查点、5个Agent段、6个原生线程和5报告。4轮编码按每段2轮分为2段，独立复核按同一上限继续，实际第2、4、5段由轮数上限触发。两条复核缺字段的无效回复继续计轮，自动重试后通过，未形成检查点的段按实际新建原生线程记录。实际build1次、Node模型验收3次、finish1次，36项独立计费断言全部通过。工作树仅`pricing.mjs`变化，共享单价由1250分改为1500分，验收器、构建器、数据和原项目SHA保持，目录／正文读取、参数发现与独立复核通过。9条成功网关记录均为指定模型及200／200，自有后台、Codex、私有Magpie和临时授权清理通过。[真实编码](artifacts/as-sent-real-046-private.json) · [日志](artifacts/as-sent-real-046-private.log) · [真实系列汇总](artifacts/real-046-series-final.json)

- 正式0.3.15桌面定向回看通过，目标保持9派发／回复、7检查点、5段和6原生线程。有效回复按段显示为`[2,2,2,0,1]`，第4段两条无效复核答复通过错误执行记录展示，实际已计第1／2轮。5份报告的内联预览、详情和正常CLI逐字匹配，首次失败验收、成功build与最终finish均可读取。1490×1090宽窗和390×920 CSS视口无水平溢出，窄视口输出可滚到结尾，焦点轮廓可见。关窗后后台存活，重开同一目标与段目录保持。自有9个进程身份全部退出，原GUI、目标、工作树、报告及保护文件字节保持，新增模型请求0。首次私有助手因错误事件选择器的嵌套引号导致CDP表达式无法解析，原助手、JSON和日志保留，新副本复用已有选择器编码后通过。执行报告生成时的视觉字段保持原值，独立视觉报告保存逐张目视核对结果。[桌面补验](artifacts/audit-046-real-view-recheck1.json) · [视觉核对](artifacts/audit-046-real-view-visual.json) · [首次助手记录](artifacts/audit-046-real-view.json)

- 本机启动器的Start、Status、Checks、Stop四步通过，使用独立客户端目录复制已完成真实案例的记录与5份报告。后台、completed状态、独立复核、7检查点和第5段由正常CLI核对，停止时按PID、可执行路径与创建时点确认3个自有进程退出。四步新增模型请求0，私有用量、原GUI配置与成功目标原件保持。该入口依赖本机保留的私有Magpie配置，用于已完成案例的本地回看。[启动说明](artifacts/Start-Real-Coding-0.3.15.md) · [启动](artifacts/real-046-launcher-start.json) · [状态](artifacts/real-046-launcher-status.json) · [报告](artifacts/real-046-launcher-checks.json) · [停止](artifacts/real-046-launcher-stop.json)

- Windows与源码ZIP按最终交接文档同步并校验，版本、许可、运行时、源码与排除项由`artifacts/verify-0.3.15.ps1`核对。旧0.3.14包、旧发布摘要及原目标原件保留，最新发布摘要更新为0.3.15。GitHub与Gitee的公开访问、默认main及相同提交由匿名接口核验，交付报告同时核对干净Git状态和两端提交。[最终包校验](artifacts/audit-046-release-final.json) · [公开仓库核验](artifacts/audit-046-publication.json) · [最终交付汇总](artifacts/audit-046-final.json)

编码与规划的控制验证使用本机固定模型回复，Git、文件、Node、独立后台、CLI与Windows包内运行时实际执行，人工复验中断由真实stop／start触发。真实编码使用上述隔离网关条件，原GUI配置502／EOF的具体设置原因仍待定位。上游HTTP及计费尝试总数未直接观测，报告保存null。完整桌面套件沿用0.3.14已有记录，本轮0.3.15完成上述定向回看。390px为CDP CSS视口模拟，原生窗口最小宽度760px，未做正式WCAG全项、屏幕阅读器或系统文字缩放验收。单个小型真实案例的36项断言已通过，总体模型质量与长任务成本仍待更多任务核对。

首次规划助手将正确省略的task字段误期望为null，首次直接编码助手误读CLI checks对象结构与来源入口。私有审查助手误用了保护清单数量，私有汇总助手误读taskRevision对象与PID退出摘要。首次JSON、日志与助手原版保留，修正后新隔离案例与案例汇总通过。只读Magpie预检新增模型请求0，确认安装版本、运行服务和指定供应商／模型元数据，保留当时引用的0.3.10真实404记录。随后本轮新增真实任务及同目标重试结果记录于上方小节。[首次规划记录](artifacts/audit-046-plan-initial.json) · [首次直接编码记录](artifacts/audit-046-finish-before.json) · [首次审查记录](artifacts/audit-046-review-release-initial.log) · [案例汇总](artifacts/audit-046-cases-summary.json) · [线路预检](artifacts/provider-046-precheck.json)

### 0.3.14 后续验收覆盖归档恢复与长任务（2026-12-31）

从main的`edf9705e1d899f77475eab964cdd7028a50b48f5`接续，开始时工作树干净。先读项目约定、README、HANDOFF、来源记录及归档／恢复链，验收使用正式0.3.14包与新D盘隔离目录。产品实现保持既有版本，旧Windows／源码ZIP、SHA文件及0.3.14发行报告保留原件。

- 正式包3个正常CLI归档场景完成，直接编码关闭复核7请求／检查点、3段、8报告，开启复核13请求／检查点、6段、8报告，恢复确认保存故障注入7请求／检查点、3段、8报告。合计27请求／回复／检查点、12段、24实际报告，3目标completed。每段上限3轮，实际读取、局部修复、工具构建与Node验收运行。旧退出7与成功finish来源冻结，归档后stop／start及checks／check读取保持归档状态，工作树未重建且模型新增0。恢复后同目标追问增加quantityTotal，实际验收quantityTotal(2)=84，最终finish通过。[正式包归档验收](artifacts/audit-045-archive.json) · [日志](artifacts/audit-045-archive.log)
- 12条旧finish目录／正文来源与原会话及afterStep一致，来源表独立快照、旧报告SHA和完整归档备份保持。工作树两份忽略二进制文件、空目录和暂存索引原样，原项目用户暂存／未暂存／忽略文件、HEAD与status保持。第三场景在恢复文件已完整匹配后覆盖CodeArchive.completeRestore使最终确认保存抛错，明确为故障注入。新后台从archiveTx现场通过正常archive-reconcile核对恢复，再继续编码并完成。55个保存PID最终退出，附加扫描曾读到一个历史PID暂时存在，查询及复查已退出，未操作该进程。
- 源码用同一正常CLI helper独立复演3场景，合计27请求／回复／检查点、12段、24报告，三个目标完成。旧finish来源、归档后读取不重建工作树、恢复追问quantityTotal(2)=84、忽略字节／空目录／索引／原项目用户文件及来源快照均通过。481份正式包案例／旧产物路径SHA在运行前后保持，全部自有进程退出。[源码归档验收](artifacts/audit-045-archive-source.json) · [日志](artifacts/audit-045-archive-source.log)
- 正式包规划长任务每段3轮，cycle1为24检查点，cycle2为12检查点，共36请求／回复／检查点、12段、14报告，目标completed。两子任务中等待项实际修改至revision1，读取多个文件、搜索、局部公式替换和实际工具／验收运行。相同工具回复先退出8后恢复为0，新报告支持继续，工作树Node验证商品7500、运费800、总额8300通过。4次轮数上限自动交接及角色交接均匹配，每段实际3回复。
- 第一次finish来源为cycle1、afterStep24，正常归档、后台重启读取和恢复后来源表、检查点、报告与工作树字节保持。第二周期新要求读取旧失败tool、model和成功finish，24条保存来源材料仍指向原task／cycle／step，整体finish省略task。第二次finish为cycle2、afterStep36，原项目HEAD和9个源码文件SHA保持，31个保存PID退出，7份旧0.3.14证据SHA保持。[规划长任务](artifacts/audit-045-long.json) · [日志](artifacts/audit-045-long.log) · [原文补证](artifacts/audit-045-long-proof.json)
- 独立HEAD边界正常CLI探针使用1次本机固定回复、2份实际Node报告。新隔离目标完成后在工作树建立本地提交，归档／恢复保留该HEAD、来源表及报告SHA。随后message在下一次模型请求前按现有ensureWorktree的HEAD守护进入blocked，新增模型请求0。属于README已有的基线限制，成果和历史报告保留，原项目与提交未改，后台及本机服务退出。README补充恢复后继续编码的同一HEAD条件。[HEAD边界核对](artifacts/audit-045-review-head.json) · [日志](artifacts/audit-045-review-head.log)
- 只读模型线路预检确认Magpie0.1.7900、原GUI11636／3425、指定供应商／主机／完整模型元数据与5份旧证据SHA保持。新增真实供应商请求0，最近真实请求仍为0.3.10的404／model_not_found。[线路预检](artifacts/provider-045-precheck.json)
- 规划长任务定向桌面回看通过，3份旧tool／model／finish和当前finish的内联、详情与CLI读取一致，6条来源显示为原cycle／task／step／afterStep，当前finish位于第二周期来源段。关闭窗口后台存活，重开同一目标与详情，390px焦点、换行和溢出检查通过。14报告、来源表、goal、工作树、原项目和7份旧证据SHA保持，两图已逐张目视核对，后台10136与窗口23740／33424退出，新增模型请求0。首轮操作已通过，窄截图定位到长详情未完整纳入聚焦输出，保留首次资料后调整私有截图位置，正常回看复验通过。[定向桌面验收](artifacts/audit-045-long-view.json) · [日志](artifacts/audit-045-long-view.log) · [最终补证](artifacts/audit-045-long-view-final.log)
- 只读架构审查核对12个既有目标、60条人工来源记录和4个中断恢复案例，当前来源、正文与目录匹配原会话和位置，人工及模型报告ID分离。218份旧发布包／摘要／便携文档／代码／目标／报告SHA保持，六产品模块在工作区、便携目录及两个ZIP相同。当前验收未发现需要修改产品实现的缺口。[只读审查](artifacts/audit-045-review.json) · [日志](artifacts/audit-045-review.log)

本轮仅更新README与HANDOFF中的恢复继续说明和实际验收记录。GitHub和Gitee公开main同步本轮文档提交，匿名仓库／分支核对与最终原件校验记录在本轮汇总。产品源码继续使用edf9705，原0.3.14发布包、校验文件及发行汇总保持。新增目标、工作树、备份和私有验收脚本集中保留于D盘，本轮没有新增目录清理标记。[公开核对](artifacts/audit-045-publication.json) · [本轮验收汇总](artifacts/audit-045-final.json)

上述编码回复来自本机固定服务，Node、Git、CLI、后台、Electron与命令报告实际运行，恢复末确认失败属于明确故障注入。本轮真实供应商请求0，全量检查沿用0.3.14原记录，原包为未签名预览版。工作树含本地新提交的目标恢复后保留成果，继续编码仍受现有HEAD检查约束，真实模型生成质量待指定线路恢复后验证。

### 0.3.14 完成前复验的来源交接（2026-12-31）

从main的`b098ff3df7811e682b9b82c21135149441a28eff`接续，修改前工作树干净。先读项目约定、README、HANDOFF、报告来源、人工复验和核对恢复链。基线复现使用正式0.3.13包，新工程与产物留在D盘，保留原目标、报告和旧包，构建测试前加载项目环境。

- 正式包3个正常CLI来源场景完成。直接编程关闭／开启复核各冻结退出7、变化退出9和成功finish的真实来源会话及afterStep，六次追问后旧报告离开最近8份，目录和正文仍缺来源。独立首接手工具轮中断场景已启动真实工具且尚无接收检查点，暂停、停止、重启核对后新段handoff指向接收轮，旧finish实际来源为更早一段，来源仍缺省。3目标38请求／回复、37检查点、38段、45报告，7个冻结ID对应16条缺省观察，原工程和报告SHA保持、全部自有进程退出。[直接与工具中断复现](artifacts/audit-044-origins-before.json) · [日志](artifacts/audit-044-origins-before.log)
- 正式包另做首接手自动验收中断，旧finish成功后追问，接手done启动实际自动验收，暂停时未提交接收检查点。停止、重启核对后取消报告与新报告覆盖lastRealTest，检查点和错误均没有旧finishID来源锚点。后续目录与正文原结果和SHA正确，来源未知，handoff属于接收过程。1目标6请求／回复、5检查点、6段、6报告完成，全部自有进程退出。[自动验收中断复现](artifacts/audit-044-receiver-check-before.json) · [日志](artifacts/audit-044-receiver-check-before.log)
- 正式包两种复核设置的规划目标各完成3周期、2子任务和一次等待任务revision1修改。原整体finish在cycle2规划、新修订子任务及cycle3规划被读取，6次正文与6次目录均缺来源，原发起cycle1／afterStep5或6已冻结。35请求／检查点／段、12报告、2目标完成，临时伪造磁盘来源和2099时间后来源字段被剔除，原件恢复、原项目保持、全部自有进程退出。首次私有helper路径分隔符转义在语法检查失败，改用path.sep后正常案例首次通过。[规划来源复现](artifacts/audit-044-plan-before.json) · [日志](artifacts/audit-044-plan-before.log) · [原文补证](artifacts/audit-044-plan-before-proof.json)
- `src/code-review.mjs`在创建人工inFlight的同一事务追加可选finishExecutions，记录报告ID、来源会话独立快照、已有检查点数和原规划周期。正常结果、停止和快照异常保留来源记录，人工inFlight保持原计轮及恢复语义。`src/goals.mjs`把新字段纳入格式10，继续读取格式1至10。
- `src/plan.mjs`沿用已提交和已核对记录优先，新增finish来源投影。旧finish从明确变化事件及有报告ID锚点的相邻已通过验收／独立复核记录恢复来源，未通过的规划或子任务完成记录保持缺省，无法证明的旧自动验收接手中断来源保持未知。整体finish省略task，返回独立投影。
- `src/model-run.mjs`在新简报和同段历史重放中校准lastRealTest／lastCommand的磁盘来源字段，原报告结果、正文和检查点保持。`src/daemon.mjs`为桌面重新派生报告来源，保留有界投影；`web/conversation.js`按派生来源放置历史finish，继续沿用原报告回看入口。
- 新增5项纯来源回归、3项缓存回归和1项复验来源保存失败回归，扩展既有停止、快照异常及4项复验变化断言。专项16／16通过、0跳过。来源保存失败时原目标、存档和报告目录保持，成功保存后为格式10，原模型计量与检查点保持。缓存第三项覆盖旧历史的伪造字段过滤、可信code.checks／目录材料保留和原件不变。[专项验证](artifacts/audit-044-regression.log) · [来源纯回归](artifacts/audit-044-plan-regression.log) · [缓存回归](artifacts/audit-044-cache-regression-final.log)
- 新读取器只读验证旧格式10的2个规划目标，原cycle1、来源会话和afterStep5／6在正文与目录一致，整体finish无task，2个目标和12份报告SHA保持，新增模型请求0。首个读取报告生成时package仍为0.3.13但使用工作区新代码，随后另存完整0.3.14读取报告，两个记录保留。原存档及before报告核对均为格式10。旧自动验收接手中断目标确无来源锚点，新读取器继续返回未知，原6份报告与存档SHA保持。[旧规划读取](artifacts/audit-044-plan-reader-0.3.14.json) · [旧未知来源](artifacts/audit-044-unknown-legacy.json)
- 源码规划after两个目标完成，35请求／检查点／段、12报告，3周期的finishExecutions保留原来源、位置和cycle。跨新规划及revision1的6次正文与目录均指向原周期，原模型计量、报告SHA、项目HEAD／status及重启存档保持。25份before／旧reader／旧资料证据保持，26个保存PID退出。[源码规划](artifacts/audit-044-plan-after.json) · [日志](artifacts/audit-044-plan-after.log) · [原文补证](artifacts/audit-044-plan-after-proof.json)
- 源码直接／复核／首接手工具中断3场景完成，38请求／回复、37检查点、38段和45报告，16条目录与正文来源匹配冻结事实，来源表逐记录独立快照保持，人工计量和原项目字节保持。另首接手自动验收中断场景完成6请求／回复、5检查点、6段和6报告，旧成功finish在接手检查点缺失及新报告覆盖缓存后仍指向原来源。4目标合计44请求／回复、42检查点、44段、51报告，18条来源读取通过，24次人工finish来源保持，桌面IPC投影正确，全部自有进程退出。[源码来源](artifacts/audit-044-origins-after.json) · [日志](artifacts/audit-044-origins-after.log) · [自动验收接手](artifacts/audit-044-receiver-check-after.json) · [日志](artifacts/audit-044-receiver-check-after.log)
- 首轮完整测试的旧归档用例仍预期格式4，新增人工来源记录已使用格式10，因此该断言失败。窄复验确认10与4的差异，更新期望并增加归档／恢复后的来源表深度一致断言后，原正常CLI归档用例1／1通过，0跳过。源码ZIP同步了当前归档回归文件，两包SHA重新计算。[原断言复验](artifacts/audit-044-archive-recheck.log) · [归档复验](artifacts/audit-044-archive-after.log)
- 正式包4个来源与首接手中断场景通过，44请求／回复、42检查点、44段和51报告，18条目录正文来源匹配原冻结事实，24次人工复验来源表及原计量保持。首接手工具／自动验收无接收检查点且后续报告覆盖缓存，旧成功finish仍指向原发起会话。4个桌面IPC投影来源正确，原goal与磁盘深等、51份报告SHA保持，108个保存PID最终确认退出。[Windows来源](artifacts/audit-044-origins-after-win.json) · [日志](artifacts/audit-044-origins-after-win.log) · [Windows自动接手](artifacts/audit-044-receiver-check-after-win.json) · [日志](artifacts/audit-044-receiver-check-after-win.log)
- 正式包2个规划目标通过，35请求／回复／检查点／段、12报告，3周期和revision1后6次旧报告正文／目录仍为原cycle1、afterStep5／6，整体finish无task。3次人工来源记录、原计量、报告SHA和重启目标保持，45份源after／旧reader／旧资料证据SHA一致，28个保存PID及4后台退出。[Windows规划](artifacts/audit-044-plan-after-win.json) · [日志](artifacts/audit-044-plan-after-win.log) · [原文补证](artifacts/audit-044-plan-after-win-proof.json)
- 0.3.14包初校验2,057便携文件、52产品文件和79源码条目通过，新解压副本逐SHA一致。正式包只读核对29历史目录、56目标、28任务、251旧文件字节，39份旧finish来源按独立冻结事实恢复，原125报告来源加39份为164，48处输入保持。另2个旧规划首finish来源与1个未知自动接手旧记录核对，25份附加文件和3目录保持。首次兼容helper误把首finish来源预期用于后续cycle报告，按每例明确冻结首报告修正后通过，全部原报告SHA仍保护。[包初校验](artifacts/origins-044-release-before.json) · [解压比对](artifacts/origins-044-copy.json) · [旧数据兼容](artifacts/origins-044-legacy.json) · [首次helper日志](artifacts/origins-044-legacy-initial.log)
- 源码完整桌面首次480秒超时，唯一用例取消，已完成的操作诊断与截图保留。临时验收脚本仅把用例总时限调整至960秒并使用独立截图目录，原公共脚本SHA保持。同套完整流程复验517.3秒通过、56次本机模拟请求，真实Electron、IPC、后台、Git和Node运行，交接、核对恢复、历史报告、归档和关窗续跑全部通过。[首次桌面日志](artifacts/origins-044-desktop-dev-initial.log) · [验收脚本变更记录](artifacts/origins-044-desktop-harness.json) · [源码桌面复验](artifacts/origins-044-desktop-dev.log)
- Windows解压版完整桌面首次在计划面板缩窄后等待修改当前任务入口超时，45秒局部等待未完成，首次318.2秒结果与截图保留。临时验收脚本将局部等待调整至120秒并增加超时布局记录，原公共脚本保持。同套完整流程再次347.1秒通过、56次本机模拟请求，计划编辑、来源报告、独立复核、关窗续跑与核对恢复均通过，源码与Windows各保留88张本次完成截图。[首次Windows日志](artifacts/origins-044-desktop-win-initial.log) · [Windows完整复验](artifacts/origins-044-desktop-win.log) · [来源与报告截图](artifacts/origins-044-desktop-win-images/history-finish.png)
- 完整npm test实际为231项，230通过、1失败，取消和跳过均为0，退出码1。唯一失败是首轮已定位的归档格式断言10与4，该断言修正并增加来源记录保持检查后，单项归档复验1／1通过。产品代码在完整执行期间保持一致，其余230项通过记录和修后归档记录共同核对本轮231项，完整运行的原失败状态保留。[完整测试](artifacts/origins-044-full.log) · [修后归档测试](artifacts/audit-044-archive-after.log) · [语法检查](artifacts/origins-044-syntax.json)
- 正式包回看6个原Windows目标，79请求／回复、77检查点、79段、63原报告一致。10份旧finish及6份当前finish的内联、详情和CLI读取匹配，20条正文／目录来源与原会话、afterStep和周期一致，当前finish归入来源段。关闭窗口后后台存活，重开恢复目标和详情，390／320px焦点、换行与溢出检查通过，12图已逐张目视核对。最终补证深度比较6个原goal与Windows证据，来源表、63报告、工作树、原项目及3份来源证据SHA保持，6后台与12窗口均退出，新增模型请求0。临时Chat空密钥用于读取已完成资料。[持久回看](artifacts/origins-044-view.json) · [日志](artifacts/origins-044-view.log) · [最终补证](artifacts/origins-044-view-final.log) · [窄窗口来源](artifacts/044-views/receiver-automatic-check-interrupted-source-320.png)
- `artifacts/Open-Origins-0.3.14.cmd`两次正常打开同一completed目标，12请求／回复／检查点／段、20报告和每段1轮保持，模型计数12至12，新增0。界面、aria和磁盘选择一致，关闭窗口后台存活，重开保持详情和旧finish来源摘要。原goal、10条来源记录和20报告SHA与Windows证据深度一致，后台25832和窗口39104／26912已只读确认退出，实际退出码0。[启动器](artifacts/Open-Origins-0.3.14.cmd) · [启动验收](artifacts/origins-044-launch.json) · [日志](artifacts/origins-044-launch.log)
- 解压副本与正式包2,057文件逐SHA一致，链接、关联进程、Git条目、注册工作树和有效执行引用均为0。回看与启动器完成后重做预检，45份新旧保护证据SHA保持。普通副本标记为`scratch/portable-check-0.3.14_可删除+2026-12-31`，清单SHA为`85d1437b5e11a90464c97ff23b0c6641929726b9de775956a7d05a2bdcef13ce`，所有原工程、工作树、报告及旧包保留。[最终清理预检](artifacts/origins-044-cleanup-preview.json) · [标记结果](artifacts/origins-044-cleanup.json)

**最终交付与公开同步**

- 最终文档通过`& .\artifacts\verify-0.3.14.ps1 -SyncDocs`同步到正式便携目录及Windows／源码ZIP，核对2,057便携文件、52产品源码／说明、79源码条目和两份SHA-256。只读复查使用同一脚本省略`-SyncDocs`。[最终包校验](artifacts/origins-044-release.json) · [Windows ZIP](artifacts/Xucheng-Agent-0.3.14-win-x64.zip) · [源码ZIP](artifacts/Xucheng-Agent-0.3.14-source.zip) · [SHA-256](artifacts/Xucheng-Agent-0.3.14-win-x64-SHA256SUMS.txt)
- GitHub和Gitee的公开main按本轮提交同步。`scratch/check-origins-publication.ps1`通过匿名GitHub仓库／分支API和关闭凭据助手的Gitee ls-remote核对公开性、默认main和本地HEAD。`scratch/write-044-release.mjs`核对最终包、两端6个编码目标、报告与来源SHA、完整测试原结果和修后归档、双桌面与临时验收脚本、持久回看、启动器和真实线路边界，写入本版与当前交付汇总。推送采用进程级系统代理及Schannel，日志记录实际警告与结果。[GitHub推送](artifacts/origins-044-push-github.log) · [Gitee推送](artifacts/origins-044-push-gitee.log) · [匿名核对](artifacts/origins-044-publication.json) · [本版交付汇总](artifacts/public-release-0.3.14.json)

首个缓存回归的同段重放断言受helper缺省answer字段与JSON形式差异影响，使用正常readProgress入口后最终3项通过。规划及回看私有helper准备时的转义问题已修正，实际正常案例和回看主体首次通过。上述模型回复为本机固定服务，Git、Node、后台、CLI、Electron和报告实际运行，真实供应商新请求0。只读预检确认Magpie0.1.7900、原GUI11636／3425、指定供应商／主机／完整模型元数据与5份旧证据SHA保持。最近真实请求仍为0.3.10的404／model_not_found，1请求、0答复／检查点／命令报告，原临时授权清理通过。真实模型生成质量待线路恢复后验证，Windows包为未签名预览版。缺少来源锚点的旧首接手自动验收记录继续保持未知。[线路预检](artifacts/provider-044-precheck.json) · [最近真实请求](artifacts/as-sent-real-040.json)

### 0.3.13 完成报告恢复与历史结果核对（2026-12-30至31）

从main的`7211e28a44fef4aac9ed09eb67630d0e2c4fff88`接续，修改前工作树干净。先读项目约定、README、HANDOFF、完成前复验、历史报告和核对恢复路径。独立复现使用新D盘隔离工程与正式0.3.12包，保留旧目标、报告及包，构建测试前加载项目环境。

- 正式0.3.12包运行3个worker场景。实际finish已生成有效报告，离线模拟目标提交前中断及OS将旧worker PID复用为自有idle Node，报告ID、用途、命令、目录和worker记录均通过校验，checked仍被存活PID拒绝。损坏报告加活PID对照也拒绝。第三场景让实际finish命令保持运行、本次报告尚未生成，CLI由项目审查守护拒绝，停止后恢复取消报告、checked、验收和finish完成。两个模拟场景恢复各自原存档与报告字节，所有自有后台、idle及命令进程退出。PID复用为明确模拟，实际Node报告与CLI运行。首次完整执行退出0。[恢复守护复现](artifacts/audit-043-worker-before.json) · [日志](artifacts/audit-043-worker-before.log)
- 两个正常长任务分别关闭与开启独立复核，每段1轮。各保留退出7的普通finish失败，以及写receipt后退出9的变化失败。五次完成后发消息重开目标，继续验收和finish。两份旧报告在16报告目录中排到最近第15／13位，原件仍可由CLI及模型目录、readChecks读到。临时把新隔离目录的旧报告改为退出0与passed=true后，关闭复核的CLI和模型均接受，开启复核均拒绝。原结果已在早期input.lastRealTest保存。关闭复核14请求／回复／检查点／段，开启复核24，合计40实际报告；原件SHA恢复、Node答案42、原项目HEAD和干净状态保持，两后台退出。[长任务复现](artifacts/audit-043-history.json) · [日志](artifacts/audit-043-history.log)
- `src/goals.mjs`将工作进程检查移入核对事务，在事务副本中先recoverCheck。有匹配有效的本次完成报告时允许核对继续；报告缺失、损坏或尚未进入命令报告阶段时沿原进程检查处理。校验、进程判断、文件核对或保存失败均保持事务边界。`src/check-history.mjs`继续优先核对工具的实际调用，最近及早期input.lastRealTest结果绑定统一应用于普通代码目标，兼容可选的旧input。
- 新增3项有效／缺失／损坏报告的活PID回归，核对拒绝时内存和磁盘原件、人工计量及有效报告归属。新增2项收尾快照异常后的直接／重启核对，实际验收把源码文件改为目录后报告已写，后置snapshot返回路径错误，原pending与本次报告可读取，恢复合法文件、checked、再次验收和finish完成。新增2项复核开关下的历史finish结果回归，五次继续后旧报告退出最近8条，CLI和模型拒收伪改结果，恢复原件后正常读取。专项7／7通过、0跳过，4个修改模块语法与git diff --check通过。[专项验证](artifacts/audit-043-regression.log)
- 独立基线另做4个正常CLI收尾快照场景，复核关闭／开启、退出0／7、3个重启核对及1个直接核对通过。验收将已跟踪目录改为普通文件，worker写有效finish报告后snapshot返回路径错误。保留review、inFlight与前次lastRealTest，CLI可按本次ID读取，重启恢复报告并blocked，修复目录后checked和稳定finish完成。10请求／回复／检查点／段、16报告、4目标完成，格式10来自既有已核对报告，原件SHA及原项目保持，自有进程退出。现有待核对事务符合该恢复路径。[快照恢复执行](artifacts/audit-043-snapshot.json) · [原文补证](artifacts/audit-043-snapshot-proof.json)

首次snapshot脚本误判非法目录会在模型请求前阻断，随后固定回复使用了过期摘要。已按实际入口修正为恢复目录后再checked，首版现场与错误记录保留。上述模型回复均为本机固定服务，CLI、Node、Git及命令报告实际运行，真实供应商新请求0。模型目录与正文中的旧finish执行来源目前缺省，已保存原结果的绑定纳入本轮修复。[首次脚本记录](artifacts/audit-043-snapshot-initial.json) · [首次日志](artifacts/audit-043-snapshot-initial.log)

**源码与便携版验收**

- 最终55个JS模块语法及git diff --check通过，串行完整npm test为222／222通过，0失败、取消或跳过。7新增回归及原停止、报告恢复、质量复核、旧格式、命令权限和自动交接均通过。[语法检查](artifacts/recovery-043-syntax.json) · [完整验证](artifacts/recovery-043-full.log)
- 源码和正式Windows包各重演2个长任务，每组38请求／回复／检查点／段、40实际报告。五次完成后重开目标，原退出7／9报告离开最近8份仍可读取；临时伪改成功结果后两种复核设置的CLI及模型均拒收，恢复原件后可再读原结果并完成。4个原报告SHA与各最终目标存档、工作树和原项目核对。每段1轮，模型报告来源字段保持当前缺省，before的135个文件逐字节保持，全部自有后台退出。[源码长任务](artifacts/audit-043-history-after.json) · [源码日志](artifacts/audit-043-history-after.log) · [Windows长任务](artifacts/audit-043-history-after-win.json) · [Windows日志](artifacts/audit-043-history-after-win.log)
- 源码和正式包各3个恢复守护场景完成，每组5次本机模拟模型请求。实际有效finish报告加模拟OS PID复用允许checked，核对报告ID、用途finish、来源会话、afterStep和人工计量保持，后续验收与finish完成。损坏报告加活PID继续阻挡并保持拒绝前存档字节，真实finish运行／尚无报告由原项目审查入口阻挡，停止后恢复取消报告并完成。模拟场景恢复各自原报告与完成档案，所有自有后台、idle和命令PID退出。Windows执行前后before与source-after证据SHA保持。[源码守护](artifacts/audit-043-worker-after.json) · [源码日志](artifacts/audit-043-worker-after.log) · [Windows守护](artifacts/audit-043-worker-after-win.json) · [Windows日志](artifacts/audit-043-worker-after-win.log)
- 0.3.13正式Windows包、源码ZIP和SHA文件已构建，Node26.13.1、npm11.20.0及Electron44.9.3保持锁定版本。初步校验2,057便携文件、52产品源码／说明和79源码条目通过，解压副本逐SHA一致。正式包只读载入29个历史目录、56目标、28任务，251旧文件与目录记录保持字节，125报告及48处输入归属匹配，新增模型请求0。首次复用旧兼容helper因版本白名单只含0.3.10至12而退出，复制为本轮明确0.3.13的helper后完整通过，首次日志保留。[构建](artifacts/recovery-043-build.log) · [初步包校验](artifacts/recovery-043-release-before.json) · [解压比对](artifacts/recovery-043-copy.json) · [旧数据兼容](artifacts/recovery-043-legacy.json) · [首次helper日志](artifacts/recovery-043-legacy-initial.log)
- 源码完整桌面330.9秒通过，56次本机模拟请求。实际Electron、后台、IPC、Git和Node运行，自动交接、工具及完成复验中断核对、关窗后继续、历史报告按ID回看、任务归属、独立复核和390px界面均通过。截图已独立保存，完成报告与窄窗口历史读取截图已目视核对。[源码桌面](artifacts/recovery-043-desktop-dev.log) · [完成报告](artifacts/recovery-043-desktop-dev-images/history-finish.png) · [窄窗历史报告](artifacts/recovery-043-desktop-dev-images/history-reports-narrow.png)
- Windows解压版完整桌面356.2秒通过，56次本机模拟请求。同一套正常桌面、后台、Git及Node验收覆盖自动交接、报告核对、独立复核、关窗续跑、归档恢复和390px入口。两端各保留88张本次截图。[Windows完整桌面](artifacts/recovery-043-desktop-win.log) · [完成报告](artifacts/recovery-043-desktop-win-images/history-finish.png)
- 正式包回看两个原Windows长目标，38请求／回复／检查点／段、40原报告一致。4份旧finish退出7／9的来源段、内联、详情和CLI读取匹配，关闭窗口后台存活，重开恢复目标、选择及执行详情，再按原ID打开通过。390px旧退出7和320px旧退出9的焦点、换行及溢出检查通过，6图已逐张目视核对。存档、报告、工作树、原项目及原HEAD／status保持，新增模型请求0。临时Chat与空密钥用于读取已完成资料，两个后台与4个窗口均退出。[持久回看](artifacts/recovery-043-view.json) · [日志](artifacts/recovery-043-view.log) · [长历史](artifacts/043-views/quality-off-history.png) · [320px旧报告](artifacts/043-views/quality-on-old-9-320.png)
- 正式`artifacts/Open-Recovery-0.3.13.cmd`两次打开同一已完成quality-off目标。14请求／回复／检查点／段、20报告和每段1轮保持，模型计数14至14，新增0。界面、aria与磁盘选择一致，关窗后台存活，重开连接同一后台并恢复详情。存档与原报告SHA保持，目标与Windows原证据深度一致，后台28220和窗口3552／10896均只读确认退出，实际退出码0。最终附加SHA清单的首个内联脚本发生转义语法错误，改用既有projectFiles读取逻辑后核对通过，主体回看和启动器均首次通过。[启动器](artifacts/Open-Recovery-0.3.13.cmd) · [启动验收](artifacts/recovery-043-launch.json) · [日志](artifacts/recovery-043-launch.log)
- 解压副本2,057文件与正式包逐SHA一致，无活动关联进程、链接、Git条目、工作树或有效执行引用。清理预检17份已有报告保持，标记前追加回看及启动器的保护，19份报告SHA保持。普通副本标记为`scratch/portable-check-0.3.13_可删除+2026-12-31`，清单SHA为`a218ea5ca28ea796120ba041cdbeaf0bf5d938032858171b60fabefef5c48109`，所有原长任务、恢复演练工程、存档及旧包保留。[标记预检](artifacts/recovery-043-cleanup-preview.json) · [标记结果](artifacts/recovery-043-cleanup.json)
- 只读线路预检核对Magpie0.1.7900、原GUI11636／3425、指定供应商／主机／完整模型元数据及5份旧证据SHA，均保持。真实服务最新实测仍为0.3.10指定模型的404／model_not_found，1请求、0答复／检查点／命令报告，目标blocked，原临时授权清理通过。本轮新真实请求0。[线路预检](artifacts/provider-043-precheck.json) · [最新真实结果](artifacts/as-sent-real-040.json)

**最终交付与公开同步**

- 最终文档通过`& .\artifacts\verify-0.3.13.ps1 -SyncDocs`同步到正式便携目录及Windows／源码ZIP，核对2,057便携文件、52产品源码／说明、79源码条目和两份SHA-256。只读复查使用同一脚本省略`-SyncDocs`。[最终包校验](artifacts/recovery-043-release.json) · [Windows ZIP](artifacts/Xucheng-Agent-0.3.13-win-x64.zip) · [源码ZIP](artifacts/Xucheng-Agent-0.3.13-source.zip) · [SHA-256](artifacts/Xucheng-Agent-0.3.13-win-x64-SHA256SUMS.txt)
- GitHub和Gitee的公开main按本轮提交同步。`scratch/check-recovery-publication.ps1`通过匿名GitHub仓库／分支API及关闭凭据助手的Gitee ls-remote核对公开性、默认分支和本地HEAD。`scratch/write-043-release.mjs`核对最终包、原目标与报告SHA、完整测试、双桌面、持久回看、启动器、清理及真实线路边界，写入本版与当前交付汇总。推送使用进程级系统代理与Schannel，日志记录实际警告和结果。[GitHub推送](artifacts/recovery-043-push-github.log) · [Gitee推送](artifacts/recovery-043-push-gitee.log) · [匿名核对](artifacts/recovery-043-publication.json) · [本版交付汇总](artifacts/public-release-0.3.13.json)

Windows包为未签名预览版。编码、工具与桌面验收中的模型回复均来自本机固定服务，真实模型的生成质量仍待指定线路恢复后验证。模型报告目录和正文的历史finish来源字段目前缺省，后续依据可证明的原执行事实补齐。

### 0.3.12 完成前复验的候选差异与恢复（2026-12-30）

从main的`ba6b6763f5a2cced1cf1217ce6c22a7a63f30736`接续，修改前工作树干净。先读项目约定、README、HANDOFF、finish执行和报告恢复链，保留用户数据与已有包，所有可控写入留在D盘，构建测试前加载项目环境。

- 正常CLI基线3场景复现，关闭复核的通过命令在finish生成未跟踪receipt，开启复核的通过命令在finish修改calc，关闭复核的命令修改calc后退出7。三者均blocked、inFlight清空，但lastRealTest无条件绑定after.hash，errors为空。原通过／失败结果均保留，重启goal字面及存档SHA同，清flag后resume修复、稳定验收和finish完成。8请求／答复／检查点／段，12报告，模型为本机固定服务。首版fixture嵌套源码换行错误在自动验收阶段失败，尚未进入finish，修正后才执行上述3场景，首版现场和报告保留。[基线复现](artifacts/audit-042-finish-before.json) · [日志](artifacts/audit-042-finish-before.log) · [首版fixture](artifacts/audit-042-finish-initial-fixture.json)
- `src/code-review.mjs`在finish最后保存事务中仅给前后稳定的差异绑定workspaceHash，变化时清除摘要，保存真实passed、退出码、输出及报告ID，并记录WORKSPACE_CHANGED、purpose=finish、本次复验ID和来源会话快照。状态保持blocked，由继续执行重新验收。人工inFlight继续不含模型会话ID，报告恢复仍识别finish，模型轮数、派发数和失败预算沿用既有行为。
- `test/code.test.mjs`新增复核开启／关闭与命令退出0／8四种变化组合，核对错误与报告归属、摘要未绑定、状态和人工计量、重启保留原件、重新验收及finish通过。既有停止复验用例补充pending无模型sessionID、取消报告无hash、计量与检查点保持的断言。四新增及停止恢复、稳定失败专项6／6通过，0跳过。[专项验证](artifacts/audit-042-finish-tests.log)

**源码持久案例**

- 新版源码正常CLI再做3场景，变化finish均保存blocked、缺省workspaceHash和一条WORKSPACE_CHANGED，report ID、用途finish、来源会话快照与报告时间匹配。人工复验前后模型轮数、请求数、失败预算、retryAt和检查点保持。重启goal字面及存档SHA不变，原报告保留，清flag后resume、稳定验收和finish均completed。8请求／答复／检查点／段、12报告。[修复后执行](artifacts/audit-042-finish-after.json) · [日志](artifacts/audit-042-finish-after.log)
- Node原文补证通过，3个最终goal与磁盘记录深度一致，实际格式3、7与基线逐场景一致。原报告SHA、工作树和原项目HEAD／status均核对，全部自有后台／工作进程及命令PID退出。补证只读保存记录，新增模型请求0。[原文补证](artifacts/audit-042-finish-after-proof.json)
- 55个JS模块语法检查及git diff --check通过，串行完整npm test为215／215通过，0跳过。全部新增复验变化、稳定验收、停止恢复和旧报告路径通过。[语法检查](artifacts/finish-042-syntax.json) · [完整验证](artifacts/finish-042-full.log)

**桌面与便携版**

- 源码完整Electron回归267.8秒通过，56次本机模拟请求。实际桌面、IPC、后台、Git和Node运行，确认完成、停止与核对恢复、原报告按ID回看、关窗重连和390px界面通过。源码截图保存在`artifacts/finish-042-desktop-dev-images/`。[源码桌面](artifacts/finish-042-desktop-dev.log)
- 构建0.3.12 Windows便携目录、源码ZIP和SHA文件，初步版本、源码、许可核对通过。解压副本2,057文件逐项SHA一致。正式包只读加载29历史目录、56目标、28任务，251旧文件逐字节一致，覆盖实际格式2、3、5、6、7、8、9、10，125报告与48处输入执行归属通过，新增模型请求0。[构建](artifacts/finish-042-build.log) · [初步包校验](artifacts/finish-042-release-before.json) · [解压比对](artifacts/finish-042-copy.json) · [旧数据兼容](artifacts/finish-042-legacy.json)
- 正式包使用自身Node、CLI和独立后台重演3个场景，8请求／答复／检查点／段、12份报告全部核对通过。变化报告缺省workspaceHash，唯一WORKSPACE_CHANGED与报告ID、用途finish、时间和来源会话一致，人工计量保持，重启goal及原报告SHA不变。清flag继续后3个目标均稳定验收及finish完成，原项目HEAD／status保持。Node原文补证与磁盘深度一致，实际格式3、7与基线逐场景相同，所有自有后台／工作进程和命令PID退出，新增真实模型请求0。[Windows演练](artifacts/audit-042-finish-after-win.json) · [日志](artifacts/audit-042-finish-after-win.log) · [原文补证](artifacts/audit-042-finish-after-win-proof.json)
- 解压副本完整Windows桌面295.4秒通过，56次本机模拟请求，确认完成、失败与取消报告、工具中断、独立复核、关窗重连、390px界面和旧报告回看通过。两端实际窗口、后台与Node均运行，Windows截图保存在`artifacts/finish-042-desktop-win-images/`。[Windows完整桌面](artifacts/finish-042-desktop-win.log)
- 正式包逐个重开3个原持久目录，8份答复／检查点／段、12报告核对通过。变化原因及其原finish报告归入发起会话，报告内联、详情与CLI读取一致，后续模型和稳定finish报告保持。关窗后台存活，重开恢复目标及详情，再按原ID打开历史报告，3宽／3个390px共6张图溢出为空。原存档、blocked快照、报告、工作树、原项目字节及HEAD／status一致，新增模型请求0，3个后台和6个窗口全部退出。临时Chat空key只用于读取完成资料。[持久回看](artifacts/finish-042-view.json) · [日志](artifacts/finish-042-view.log) · [变化原因与交接](artifacts/finish-views/pass-untracked-quality-off-history.png) · [失败报告窄屏](artifacts/finish-views/fail-source-quality-off-report-narrow.png)
- `& .\scratch\check-finish-start.ps1`通过正式`artifacts/Open-Finish-0.3.12.cmd`两次打开同一completed目标，界面选择、aria选择和磁盘目标一致。关闭窗口后包内Node后台33220继续存活，重开连接同一后台并恢复原选择。2请求／答复／检查点、2段、4报告和每段1轮保持，新增模型请求0。目标与Windows原文补证深度一致，存档及4报告SHA保持，后台33220和窗口20004／16588均已只读确认退出，启动验收退出码0。[启动器](artifacts/Open-Finish-0.3.12.cmd) · [启动验收](artifacts/finish-042-launch.json) · [日志](artifacts/finish-042-launch.log)
- 解压副本2,057文件与正式包逐SHA一致，无活动进程、链接、Git条目、注册工作树或有效脚本引用，12份保留proof字节不变。普通副本标记为`scratch/portable-check-0.3.12_可删除+2026-12-30`，原演练工程、工作树、存档和旧包保留。[标记预检](artifacts/finish-042-cleanup-preview.json) · [标记结果](artifacts/finish-042-cleanup.json)

**最终交付与公开同步**

- 最终文档使用`& .\artifacts\verify-0.3.12.ps1 -SyncDocs`同步到正式便携目录及Windows／源码ZIP，并校验2,057便携文件、52产品源码／说明、79源码包条目和两份SHA-256。后续只读校验使用同一脚本省略`-SyncDocs`。[最终包校验](artifacts/finish-042-release.json) · [Windows ZIP](artifacts/Xucheng-Agent-0.3.12-win-x64.zip) · [源码ZIP](artifacts/Xucheng-Agent-0.3.12-source.zip) · [SHA-256](artifacts/Xucheng-Agent-0.3.12-win-x64-SHA256SUMS.txt)
- GitHub和Gitee的公开`main`按本轮提交同步。`scratch/check-finish-publication.ps1`通过匿名GitHub仓库／分支API及关闭凭据助手的Gitee`ls-remote --symref`核对公开性、默认分支与本地HEAD。`scratch/write-finish-release.mjs`核对最终包SHA、原目标和报告、完整测试、两端桌面、回看、启动器及真实线路边界，写入本版和当前交付汇总。推送使用进程级系统代理与Schannel，沿用本机Git配置，日志记录实际警告和结果。[GitHub推送](artifacts/finish-042-push-github.log) · [Gitee推送](artifacts/finish-042-push-gitee.log) · [匿名核对](artifacts/finish-042-publication.json) · [本版交付汇总](artifacts/public-release-0.3.12.json)

上述编码与桌面验证使用实际CLI、Git、Node、Electron及本机固定模型回包，本轮真实服务新请求0。只读预检确认Magpie0.1.7900、原GUI11636／3425和指定供应商／主机／模型元数据保持，5份旧证据SHA一致。最近真实请求属于0.3.10，指定完整模型as-sent／errors=pass收到404／model_not_found，1请求、0答复／检查点／命令报告，目标blocked。临时授权清理通过，该线路尚未取得成功答复。Windows包为未签名预览版。[本轮线路预检](artifacts/provider-042-precheck.json) · [最近真实请求](artifacts/as-sent-real-040.json) · [原请求清理](artifacts/provider-040-portable-final.json)

### 0.3.11 交接文件记录与暂存源码交付（2026-12-30）

从main的`b84f7c7bdf29eb949ee49275dba915a36c97f1f7`接续，修改前工作树干净。先读项目约定、README、HANDOFF、执行与验收代码，由独立审阅通过正常CLI、真实Git及Node复现。所有可控写入留在D盘工作区，测试前加载项目环境。

- 直接编程每段3轮，先修改a，再批写16个b文件，最后按实际读取摘要再次局部修改a。第4次请求进入新段，交接文件清单保留b1至b16并漏掉刚改的a。4次本机固定回复、4个检查点、2段和2份真实Node报告，finish完成，原项目干净。完整现场与请求保留。[文件清单复现](artifacts/audit-041-handoff.json) · [日志](artifacts/audit-041-handoff.log)
- 获准工具先git add新增answer.mjs，随后模型新增同路径忽略规则，最终验收及finish通过，完整应用差异只含.gitignore，原项目Node以ERR_MODULE_NOT_FOUND／退出1失败。启用和关闭独立复核均复现。未暂存的两组对照按NO_PROGRESS阻断。原因是交付snapshot以base临时索引采集差异，而hiddenEdits使用真实索引判断忽略，已暂存的新文件漏检。[暂存源码复现](artifacts/audit-041-quality-staged-ignore.json) · [日志](artifacts/audit-041-quality-staged-ignore.log)
- base已有answer.mjs先编辑再恢复原文，同时新增忽略规则，启用及关闭复核均正常交付，原项目Node退出0。直接使用check-ignore --no-index会报告该路径，需要按base已有源码保留这两组兼容对照。[基线恢复对照](artifacts/audit-041-quality-base-ignore.json) · [日志](artifacts/audit-041-quality-base-ignore.log)

**实施与专项结果**

- `src/model-run.mjs`从完整检查点及带位置的已核对编辑派生交接清单，按真实发生位置与最后一次编辑排序，保留最近16个路径。最近8步继续用于进度摘要。沿用跨段、跨角色累计编辑的既有语义，旧核对记录缺位置时按来源会话回退，独立复核沿用当前候选差异。新增3个context用例和1个正常CLI用例，加上原核对兼容用例5／5通过。[交接专项](artifacts/audit-041-handoff-regression.log)
- 源码4个正常CLI目标完成，直接编程、核对后直接接续、核对后规划接续及9轮源段均保留应交接的编辑路径，累计24请求／答复、22检查点、10段和10份真实报告。两个核对场景各保留一份取消工具报告，继续后验收及finish通过。所有原项目HEAD和干净状态保持，后台已停止。[源码接续汇总](artifacts/audit-041-handoff-after.json)
- `src/quality-review.mjs`先从base树核对剩余已编辑路径，排除原本已有的blob源码，再以check-ignore --no-index检查新路径的实际忽略状态。新增暂存、未暂存和基线恢复在复核开关两条路径的6个正常CLI用例，以及目录、gitlink、已删除路径的专项，7／7通过，原忽略／中断／失败预算专项3／3通过。新路径阻断后可以重启、继续修复规则、完整应用、原项目Node验收和finish。基线恢复两组保持正常交付。[新增验收专项](artifacts/audit-041-quality-after-tests.log) · [既有路径复验](artifacts/audit-041-quality-after-existing.log) · [六场景源码记录](artifacts/audit-041-quality-after.json)
- 55个JS模块语法检查及git diff --check通过，首轮串行完整npm test为209／209通过，0跳过。[语法检查](artifacts/continuation-041-syntax.json) · [首轮全量](artifacts/continuation-041-full.log)
- 独立复核新增实现时，base记录Shipping.mjs而已支持的文件工具使用shipping.mjs，恢复原文字节后被新增基线精确查询误判为新文件。窄Git及导出函数实际复现。全局icase与literal pathspec不能组合，base临时索引也不能自动修正大小写，均保留探针记录。Windows基线核对改为读取base的类型与完整路径，按平台的路径大小写规则比较；非Windows保留精确路径语义。Windows基线全树输出沿用现有Git命令8MiB预算，超过时保留明确命令错误，尚未在该规模的生产仓库验收。[大小写复现](artifacts/audit-041-handoff-quality-path.json)
- 两个Windows混合大小写正常CLI用例通过。类型fixture首次用普通文件替换基线目录，真实snapshot按既有路径保护拒绝，现先断言该保护，再恢复合法目录核对Git链接、字面文件名和删除路径。九项复验中两条多轮复核超过原30秒状态等待时限，7／9通过；两条原样单项复测2／2通过。新增用例沿用project已提供的逐轮request等待，再核对终态，全部九项在最终全量通过。[混合大小写初验](artifacts/audit-041-quality-mixed-tests.log) · [九项复验](artifacts/audit-041-quality-final-tests.log) · [超时单项复测](artifacts/audit-041-quality-timeout-retry.log)
- 源码质量六场景的补证用Node按原JSON重新生成，6目标全部completed，26请求／答复／段、16报告。逐goal与原存档对象深度相同，毫秒时间字符串原样保留，原执行报告及四份before报告SHA一致。补证只读原状态，原项目预期status由初始干净仓库和应用批次派生。[最终源码补证](artifacts/audit-041-quality-after-proof.json)
- 新增质量回归沿用已有f.request逐轮等待，保留每轮30秒及最后状态核对。最终串行npm test为211／211通过，0跳过，新增Windows大小写及全部九个忽略验收用例在本次执行中通过。[最终全量](artifacts/continuation-041-full-final.log)

**桌面与包版验证**

- 源码完整桌面回归通过，56次本机模拟请求，覆盖正常对话、自动换段、代码追问、工具暂停／恢复、独立复核、按ID回看报告、关窗重连和390px界面。实际Electron窗口、IPC、后台、Git及Node均运行，源码截图另外保存在`artifacts/continuation-041-desktop-dev-images/`。[源码桌面](artifacts/continuation-041-desktop-dev.log)
- 构建0.3.11 Windows便携版、源码ZIP和SHA文件，初步版本／源码／许可核对通过。解压副本2,057文件逐项SHA一致。正式包只读加载29目录、56目标、28任务，251旧文件逐字节一致，覆盖实际格式2、3、5、6、7、8、9、10，125报告与48处输入执行归属通过，新增模型请求0。[构建](artifacts/continuation-041-build.log) · [初步校验](artifacts/continuation-041-release-before.json) · [解压比对](artifacts/continuation-041-copy.json) · [历史兼容](artifacts/continuation-041-legacy.json)
- 正式包用自身Node／CLI／后台重演4个交接案例全部completed，24请求／答复、22检查点、10段、10报告，分别每段3／3／3／9轮。两份取消工具报告保留，8份Node验收及finish报告通过。实际派发输入、原goal、报告、工作树和原项目HEAD／干净状态核对，4个后台全部退出。汇总用Node保持原始时间及JSON值。[Windows接续汇总](artifacts/audit-041-handoff-after-win.json) · [日志](artifacts/audit-041-handoff-after-win.log)
- 正式包重演6个忽略源码与基线恢复目标全部completed，26请求／答复／检查点／段、16份真实报告。4个隐藏新源码目标先NO_PROGRESS阻断，重启后修复规则、完整应用、原项目Node验收和finish完成；2个基线恢复目标正常交付。实际报告和原项目Node路径均为包内运行时，原项目HEAD及按应用批次预期的Git status核对，6个后台退出。原项目保留本次已应用的预期改动。[Windows交付记录](artifacts/audit-041-quality-after-win.json) · [日志](artifacts/audit-041-quality-after-win.log)
- Windows质量补证使用Node按原JSON值保存，6个最终goal与原存档深度一致，26请求／答复／检查点／段和16报告匹配，原报告SHA与时间字面量保持。12个初始／重启后台PID实时核对均已退出。[Windows原文补证](artifacts/audit-041-quality-after-win-proof.json) · [进程退出核对](artifacts/audit-041-quality-after-win-processes.json)
- Win完整桌面首轮在scripts/check-desktop.mjs的窄屏侧栏自动折叠等待45秒超时，132.6秒退出1，此前代码追问与报告隔离通过。首轮日志与截图保留，原样串行复测310.3秒通过，56次本机模拟请求，窄屏侧栏及完整编码、报告、恢复流程通过。首轮侧栏状态延迟的具体原因未重建，UI公共源码保持当前实现。[首轮Windows桌面](artifacts/continuation-041-desktop-win-first.log) · [Windows完整通过](artifacts/continuation-041-desktop-win.log)
- 核对解压副本2,057文件与正式包逐SHA一致，无活动进程、链接、Git条目、注册工作树或有效脚本引用，18份保留报告不变。普通副本标记为`scratch/portable-check-0.3.11_可删除+2026-12-30`，所有演练工程、工作树、原数据和旧包保留。[标记预检](artifacts/continuation-041-cleanup-preview.json) · [标记结果](artifacts/continuation-041-cleanup.json)
- 正式包逐个重开10个原持久目录，50份原答复、48检查点、36段和26份报告核对通过。报告内联、详情及读取接口一致，交接清单、核对记录与独立复核卡可查，重开保留选中及执行详情，6张宽屏／390px图溢出检查为空。存档、报告、工作树、原项目源码及HEAD／预期status保持一致，10个后台和20个窗口全部退出，新增模型请求0。临时Chat空key用于回看完成资料。[持久回看](artifacts/continuation-041-view.json) · [日志](artifacts/continuation-041-view.log) · [近期编辑交接](artifacts/continuation-views/direct-history.png) · [源码交付窄屏](artifacts/continuation-views/staged-quality-on-narrow.png)
- 回看helper首次假设质量raw报告自带reportCount，四个交接案例通过后在第五个目标的计数比较失败，窗口尚未为第五项打开。helper改为从已保存reportPathSha条目数派生，原goal及报告保持，完整10项重跑通过。首轮JSON和日志保留。[回看初次记录](artifacts/continuation-041-view-first.json) · [初次日志](artifacts/continuation-041-view-first.log)
- `Open-Continuation-0.3.11.cmd`由Win直接交接案例的真实路径及目标生成，正常入口两次开关通过。选中目标98812643-42f4-4702-a5aa-9008fa538af4，1个completed目标、4请求／答复／检查点、2段、2报告，每段3轮。Chat空key读取保存资料，关闭窗口后同后台可连接，重开恢复选择，存档与报告逐字节一致，请求计数4→4，窗口和后台全部退出。[启动器](artifacts/Open-Continuation-0.3.11.cmd) · [入口验收](artifacts/continuation-041-launch.json) · [日志](artifacts/continuation-041-launch.log)
- 最终HANDOFF与依赖说明同步到正式便携目录及两个ZIP，按版本、源码、许可及SHA核对2,057便携文件、52产品源码／说明和79源码包文件。当前为Windows未签名预览包，源码与测试、说明共11个公共文件经main提交同步GitHub和Gitee，公开性和HEAD用匿名接口核对。精确提交及最终包摘要保存在本机交付报告。[最终校验](artifacts/continuation-041-release.json) · [公开性核对](artifacts/continuation-041-publication.json) · [0.3.11交付记录](artifacts/public-release-0.3.11.json)

本轮上述模型回包均由本机固定服务提供，真实模型新请求0。只读核对本机Magpie0.1.7900、原GUI11636／3425、指定供应商与主机及模型元数据，和0.3.10记录一致，五份旧证据SHA保持一致。首次预检脚本只匹配模型完整ID，而provider show展示模型本体，修正识别后预检通过，首版报告保留。最新真实线路证据仍为0.3.10的指定完整模型as-sent／errors=pass请求返回404／model_not_found，线上自主编码与复核质量待指定线路实测。[本轮线路预检](artifacts/provider-041-precheck.json) · [预检初版](artifacts/provider-041-precheck-initial.json)

### 0.3.10 最终验收与读取进展核对（2026-12-30）

从 main 的 `6f641ed` 接续。已核对工作树、README、HANDOFF及项目约定，修改前工作树干净。构建和测试先加载项目环境，所有可控写入留在D盘工作区。

**正常入口复现**

- 正常代码目标新增源码模块并同时增加忽略规则，模块从交付差异中消失。关闭独立复核的路径仍进入review、finish完成，应用只包含.gitignore，原项目Node验算报模块缺失。相同启用复核场景在验收前记录NO_PROGRESS。验收命令新建待交付receipt文件时，关闭复核路径接受验收后的差异并finish；启用复核路径记录WORKSPACE_CHANGED并保留通过的真实报告。四场景均用真实CLI／Git／Node和本机模拟模型执行。[修改前验收](artifacts/audit-040-coding.json)
- 未跟踪源码文件在读取期间被外部更新，两次正文及摘要不同，但Git状态／差异摘要相同。修改前模型继续请求同路径时被判为NO_PROGRESS，3请求／3段／2检查点后阻塞。现已补齐实际送达读取内容的进展比较。

**实施与实际专项**

- 最终验收的before快照及忽略源码检查适用于全部代码目标，quality的退回hash判断保留。工具和提前runTest可以按原入口准备文件，最终验收对稳定候选执行，原通过报告的实际输出／退出码保留。关闭复核的直接／规划目标实际阻断缺失模块与验收中变化，重启resume后修复／复验，完整差异应用到原项目，Node通过并finish完成。[验收after](artifacts/audit-040-coding-after.json)
- 直接代码交付在done隐藏源码失败、working读取、再次done失败的正常链路中，累计失败原先被读取清零。before错误进入第4请求，现retries1在第3请求按两次交付失败阻塞；手工继续重置后可读取规则、修复、验收／应用和完成。[预算before](artifacts/audit-040-coding-budget-before.log) · [预算after](artifacts/audit-040-coding-budget-after.log)
- 验收7／7、预算单项1／1、quality既有直接修复／规划修复／隐藏模块／差异变化4／4通过。首轮提前runTest专项等待review超时，原样单项和完整7组复测均通过，初次现场已按原fixture清理，具体超时原因未能重建。首个after模拟working回包缺next导致INVALID_PROGRESS，已修正并保留首次现场。[完整验收专项](artifacts/audit-040-coding-tests-final.log) · [提前验收复测](artifacts/audit-040-coding-early-test-retry.log) · [既有复核路径](artifacts/audit-040-coding-quality-tests.log)
- 停滞判定比较实际code.contents、code.search、lastCommandMatches和lastTestMatches，兼容旧输入的缺省字段。材料专项6／6通过，四个零额外重试／每段1轮的正常CLI目标完成局部替换、Node验收和finish，20请求／20检查点／20段／10报告，原项目干净、后台退出。before文件原地修改后Git摘要相同但四类新材料均被NO_PROGRESS阻断的证据保留。[材料专项](artifacts/audit-040-handoff/regression.log) · [材料after](artifacts/audit-040-handoff/materials-after.json)
- 当前原Magpie／D盘副本仍0.1.7900，原GUI11636／3425运行，副本63594停止，指定供应商／主机／完整ID及Responses元数据相同。新模型请求0，旧039／038四报告SHA匹配。预检采集时项目0.3.9，当前0.3.10，最近真实编码仍为指定模型model_not_found／0答复。[本轮线路预检](artifacts/provider-040-precheck.json)

首轮完整npm test为196／198，两项既有流程在30秒等待时限内未完成，源码桌面达到480秒总时限。代码流程原样单项1／1通过。串行完整npm test最终198／198通过，0跳过，两项首轮超时均在这次执行中通过，初次日志保留。新字段goal.failedChecks为代码目标的可选累计状态，沿用既有重试重置接口。源码桌面串行复验通过，56次本机模拟请求，覆盖自动交接、工具中断、独立复核、历史报告与390px界面。[首轮全量](artifacts/delivery-040-full.log) · [最终全量](artifacts/delivery-040-full-final.log) · [代码流程复验](artifacts/delivery-040-code-flow-retry.log) · [首轮桌面](artifacts/delivery-040-desktop-dev.log) · [源码桌面通过](artifacts/delivery-040-desktop-dev-final.log)

**Windows编码演练与历史兼容**

- 0.3.10解压副本的完整桌面回归通过，56次本机模拟请求，实际窗口、IPC、后台、Git、Node验收、独立复核、报告回看与390px界面均通过。首次启动命令的路径转义错误导致ENOENT，窗口尚未打开，修正命令后原测试完整通过。源码通过时的截图另外保存在`artifacts/delivery-040-desktop-dev-images/`。[Windows桌面通过](artifacts/delivery-040-desktop-win.log) · [启动命令失败记录](artifacts/delivery-040-desktop-win-input-error.log)
- 正式0.3.10包的CLI及Node完成4个关闭独立复核的直接／规划交付目标，16请求／答复／检查点、13段、10份真实命令报告，每段最多2轮。覆盖隐藏源码、验收中改动、阻断后后台重启、继续修复、稳定验收、完整应用和finish。原项目保留本次已应用的预期改动，HEAD保持起始提交。源码proof只读导出原现场，其中两个completed、两个预设blocked，新增模型请求0。[Windows交付演练](artifacts/delivery-case-win.json) · [源码现场导出](artifacts/delivery-case-dev.json)
- 正式包完成4个读取材料目标，20请求／答复／检查点／段、10份真实报告，每段1轮、额外重试0。正文、同查询搜索片段、工具报告对应状态、验收报告对应状态四类新材料均接续相同工作进度，按实际摘要局部修复后Node验收与finish通过。原项目HEAD及干净状态核对通过，后台已停止。模型回包由本机固定服务提供。[Windows材料演练](artifacts/delivery-materials-win.json) · [源码现场导出](artifacts/delivery-materials-dev.json)
- 正式包只读加载29个历史目录、56个目标、28项任务，覆盖实际格式2、3、5、6、7、8、9、10。251文件逐字节一致，旧168文件基线完整保留，125份报告及48处输入的执行归属通过。最初不稳定报告缺省workspaceHash、源码预设blocked和已应用状态均按原记录核对。新增模型请求0。[历史兼容](artifacts/delivery-040-legacy.json)

**持久回看与交付包**

- `node scratch/delivery-view.mjs`用正式包逐个打开两个原数据目录，8个已完成目标共36份答复、33段和20份命令报告。按检查点核对正文、交接与实际输入，全部报告的内联预览、详情页和读取接口匹配。重点回看hidden-direct、mutation-plan、contents和lastTestMatches，6张宽屏／390px截图经本机ui-design-toolkit验收指南及目视核对，全部溢出检查为空。[回看报告](artifacts/delivery-040-view.json) · [日志](artifacts/delivery-040-view.log) · [交付接续](artifacts/delivery-views/hidden-direct-history.png) · [材料窄屏](artifacts/delivery-views/materials-reopened-narrow.png)
- 回看关闭窗口后连接同一后台，重开恢复所选目标及执行详情，新增模型请求0。2份目标存档、20份报告、32份工作树文件和14份原项目文件逐字节一致，原项目HEAD及预期status一致。工作树8次及已应用原项目4次Node复验全部通过，生成receipt的命令重写同内容且前后字节一致。临时Chat空key只用于打开已完成资料，2个自有后台与4个窗口全部退出。[完整回看证据](artifacts/delivery-040-view.json)
- 完成逐文件、进程、Git、注册工作树、链接与有效脚本引用核对后，将普通解压副本标记为`scratch/portable-check-0.3.10_可删除+2026-12-30`。2,057文件与正式包一致，21项目及536脚本核对通过，27份保留报告字节不变。演练工程、工作树、模型现场及旧包继续保留。[标记预检](artifacts/delivery-040-cleanup-preview.json) · [标记结果](artifacts/delivery-040-cleanup.json)
- `& ./scratch/check-delivery-start.ps1`实际从`Open-Delivery-0.3.10.cmd`两次启动正式包。第一次按正常对话按钮选中hidden-direct，第二次恢复持久选择，核对aria-current、本机设置与后台状态一致。4个completed目标、16请求／答复／检查点、13段和10报告匹配，Chat空key只回看已完成资料。关窗后台继续、重连和原存档／报告字节核对通过，本次窗口及后台停止。[启动器](artifacts/Open-Delivery-0.3.10.cmd) · [入口验收](artifacts/delivery-040-launch.json) · [日志](artifacts/delivery-040-launch.log)
- 55个JS模块语法检查及git diff --check通过。Windows预览包包含Node26.13.1／npm11.20.0和Electron44.9.3，保留源码、原型与运行时许可。最终交接文档同步到便携目录及两个ZIP，再按版本、文件、许可和SHA核对2,057便携文件、52产品源码／说明和79源码包文件。当前Windows便携版为未签名预览包。[语法检查](artifacts/delivery-040-syntax.json) · [交付校验](artifacts/delivery-040-release.json) · [SHA文件](artifacts/Xucheng-Agent-0.3.10-win-x64-SHA256SUMS.txt)
- 本轮源码与测试、说明合计12个公共文件，通过项目main提交同步两个公开仓库。GitHub匿名仓库／分支API与Gitee禁用凭据的ls-remote核对公开性、默认分支及本地HEAD。精确提交、包SHA和实际验收结果集中记录于本机交付报告，旧版报告及交付包保留。[公开性与HEAD核对](artifacts/delivery-040-publication.json) · [0.3.10交付记录](artifacts/public-release-0.3.10.json)

**指定真实模型的as-sent复测**

新建D盘Magpie0.1.7900 Portable，使用direct、官方codex=as-sent和errors=pass，持久设置均核对为true。通过源码CLI、后台和官方Codex0.180.0／medium派发正常编码目标，完整模型仍为`xingchiapi/gpt-6.3-astra`，供应商`xingchiapi-测试`、主机`api.xingchiapi.com`匹配。1次派发与1次上游Responses流请求，0答复、0检查点、0命令报告，目标`c09b3439-1868-43aa-865d-07eab41ebf17`在编码阶段blocked。上游返回404／model_not_found，request ID为`217d02e7fb3b6909b595500a298e1cda`。原始错误透传已生效，指定模型仍被供应商账户组拒绝。独立验算保留12组36断言的起始失败状态，其中8组存在偏差，工作树与原项目未被模型修改。

复测结束后，自有后台13824、私有engine30296及parent33260均已退出，临时授权和私有caller-keys均为0，原GUI11636继续运行。既有038／039四份报告SHA保持一致。本轮真实服务编码未完成，线上自主编码、跨段修复及复核质量仍待指定线路可用后验证。[真实编码结果](artifacts/as-sent-real-040.json) · [真实日志](artifacts/as-sent-real-040.log) · [私有配置](artifacts/provider-040-portable-config.json) · [清理核对](artifacts/provider-040-portable-final.json)

### 0.3.9 操作中断后接续读取与检索（2026-12-30）

从 main 的 `53979c5` 接续。修改前读取了README、HANDOFF及项目约定，工作树干净。所有可控脚本、案例和输出留在D盘项目工作区，测试与构建先加载项目环境。

**正常入口复现与修复**

- 同一编程答复请求文件、历史报告、报告目录、检索和工具命令，长命令暂停、停止后台、重启、`resume --checked` 后，下轮四类材料全部缺失。工具实际只产生一份取消报告，已计2轮。现在预检与授权成功后保存 `inFlight.readRequests`，核对后接续读取，检索保留为 `pendingSearch` 并在下次模型请求前执行。请求与实际结果分开保存，成功／失败的保存及请求清理同事务完成，角色切换与重新规划清请求。[修改前读取遗漏](artifacts/audit-039-pending.json) · [修改后CLI](artifacts/audit-039-pending-after.json)
- 长任务先写a，再写16个其他文件，最后重改a时，旧版最近16路径仍排除a。路径改为按最后出现顺序去重，保留17个不同路径总数，最近16为b2至b16和a。[修改前路径](artifacts/audit-039-file-order.json) · [修改后CLI](artifacts/audit-039-file-order-after.json)
- Chat的stop加空字符串、纯空白或缺少正文被多计1轮，上限1时重试提前换段。现在按实际非空正文判断答复，非空格式错误保持计轮。[修改前Chat](artifacts/audit-039-chat.json) · [修改后Chat](artifacts/audit-039-chat-after.json)
- 官方Codex0.180.0在续接时，缺少本轮usage会在当前turnId下再次发布上一轮last值，累计total未增长。现读取匹配前一回执的累计基线，当前累计未增长时采用估算，保留仅last、无可证基线和新线程总量的既有接口。缺失用量时估算保留当前段客户端开销，新的有效用量重新校准。[修改前原生](artifacts/audit-039-native.json) · [修改后原生](artifacts/audit-039-native-after.json)

**专项验收**

- 恢复读取10／10通过，覆盖文件／报告／目录／检索的同轮工具暂停重启、用户更改文件、逐项读取失败、搜索失败预算、无工具读取、授权／预检拒绝、任务修订、重新规划、旧字段、格式及pendingSearch两次重启。原命令没有重放。首次测试有片段末尾换行断言与非法search加edits夹具，修正后完整专项通过。[恢复专项](artifacts/audit-039-read-requests-final.log)
- 用量与计轮9／9通过，含新增Chat4目标、Codex连续5轮的相同有效量／缺失／零量、原用量双参接口、线程重建、暂停与停机既有回归。两个详细CLI after分别保留4目标8请求和4轮4请求，全部后台及app-server退出，供应商请求0。[原生专项](artifacts/audit-039-native-after.log)
- 最近文件与完成边界2／2通过，重新编辑及已核对再次编辑均更新最近路径，原数据不变。[文件顺序专项](artifacts/reads-039-file-order.log)
- 本轮原Magpie及D盘副本仍为0.1.7900，供应商／地址／指定完整ID和Responses元数据相同，原GUI运行，副本停止。旧038报告逐字节保留，本轮模型请求0。最近真实编码仍为HTTP404／model_not_found、0答复，本轮以本机固定模型和真实CLI／Git／Node／官方Codex验证恢复能力。[真实线路预检](artifacts/provider-039-precheck.json)

**完整入口与交付验收**

- `npm.cmd test` **186／186通过，0跳过**。源码与Windows完整Electron桌面各56次模拟请求通过，新增保留读取请求的活动及核对详情、报告入口、刷新／重开与390px均通过。[全量](artifacts/reads-039-full.log) · [源码桌面](artifacts/reads-039-desktop-dev.log) · [Windows桌面](artifacts/reads-039-desktop-win.log)
- `node scratch/reads-case.mjs` 只读核对两个源码after现场，保留24答复／22检查点／23段、5报告，原状态review、轮上限2／1，未新增finish。传入0.3.9解压包实际执行两个Win目标，统一每段2轮，24模拟答复／22检查点／15段、7份真实报告，均完成finish、独立Node验算及原项目干净检查。读取目标 `cdc40aa0-a81e-4335-8d75-d94c1b63a0a8` 为3答复／2检查点／2段／4报告，核对后新段送达全部请求材料。两任务17文件目标 `34369505-e150-46e0-bb40-071743d3fcfe` 为21答复／20检查点／13段／3报告，最近16包含最后重改的a，全部17文件验算通过。后台已停止，原现场与所有报告保留。[源码场景](artifacts/reads-case-dev.json) · [Win双场景](artifacts/reads-case-win.json)
- `node scratch/reads-metering.mjs` 无参只读导出既有源码4Chat目标／8请求及原生文本4轮证据，新增请求0。传入解压包，4Chat目标／8请求通过空答复计轮对照，Native直接编码目标 `a4463c6d-d827-457f-af1f-181e0a1327df` 完成5请求／5答复／5检查点／1段／1线程。前两轮10000token实测，缺失和0量估算为10749与11647，保留overhead7674，最后1200实测校准为0。第二轮局部修复并调用Node工具，第四轮预设验收、第五轮自动验收、finish复验，共4报告全部退出0，结果0／199／597。两个后台、5app-server退出，测试网关签发／清理5／5，真实供应商请求0。源码五轮有效同量另由公开专项验证。[源码计量证据](artifacts/reads-metering-dev.json) · [Win计量编码](artifacts/reads-metering-win.json)
- 正式包GoalStore／plan／报告接口只读加载22目录、40目标、24任务，实际格式2、3、5、6、7、8、9、10，旧134文件基线完整保留。22存档、128运行报告、12参考及6原生证据共168文件逐字节一致，目录清单相同。103报告归属、48输入归属、2读取快照、9轮原生计量及最近文件顺序核对通过。源码旧review／round1／未finish如实读取。初次报告分类把重复引用存档计入证据，已修正统计，字节核验通过。[历史兼容](artifacts/reads-039-legacy.json)
- `npm.cmd run dist:win` 生成0.3.9便携目录、WindowsZIP、源码ZIP及SHA，解压副本2,057文件与正式包逐项SHA一致。初步包校验核对52产品源码／说明与79源码包条目。最终HANDOFF和依赖说明用 `& .\artifacts\verify-0.3.9.ps1 -SyncDocs` 同步并重算SHA，Windows为未签名预览包。[构建](artifacts/reads-039-build.log) · [解压对照](artifacts/reads-039-copy.json) · [初步包校验](artifacts/reads-039-release-before.json)

- 比较解压副本与正式包全部2,057文件，并核对330进程、498脚本及12项目／32注册工作树后，标记 `scratch/portable-check-0.3.9_可删除+2026-12-30`。副本相关进程、有效执行引用、差异、链接及.git均为0，18份新旧proof哈希稳定，所有案例、Node输出、源工程和原工作树保留。[清理预览](artifacts/reads-039-cleanup-preview.json) · [标记结果](artifacts/reads-039-cleanup.json)

- `node scratch/reads-view.mjs` 使用正式0.3.9包回看两个读取／文件目标和一个原生计量目标，共2数据目录、3场景、6截图。读取恢复的2检查点／2段／4报告、17文件的20检查点／13段／3报告及原生5检查点／1段／4报告逐条匹配正文、内联和详情。最近16为b2至b16和a，总数17；三个目标Node独立复验通过。原生界面与投影显示10000／10000实测、10749／11647估算、1200实测，开销保留后重新校准。390px重开、展开详情及关窗后后台重连通过，两个存档、11报告与工作树逐字节一致，Chat4目标目录额外只读核对，新增模型请求0。原生回看通过临时chat空密钥读取已完成存档，原Magpie配置保留；读取两个场景的整体存档摘要因新增第二目标而改变，按最终整档与逐目标事实核对。自己的后台和全部窗口退出。[持久回看](artifacts/reads-039-view.json) · [读取恢复](artifacts/reads-views/reads-recovery.png) · [17文件](artifacts/reads-views/files17-recent.png) · [原生计量](artifacts/reads-views/native-metering.png)
- `& .\scratch\check-reads-start.ps1` 实际打开正式包 `artifacts/Open-Reads-0.3.9.cmd`，确认两目标、24模拟答复／22检查点／15段和7报告。关窗后同一后台重连，存档及报告字节一致，本次后台退出。[启动器](artifacts/Open-Reads-0.3.9.cmd) · [启动验收](artifacts/reads-039-launch.json)
- 最终 `& .\artifacts\verify-0.3.9.ps1 -SyncDocs` 同步HANDOFF与依赖版本到正式包及两个ZIP，核对2,057便携文件、52产品源码／说明、79源码包条目与SHA-256。GitHub和Gitee公开main同步本轮提交，匿名读取核对两边与当前提交一致。[最终发行验收](artifacts/reads-039-release.json) · [公开同步记录](artifacts/public-release-0.3.9.json)

旧真实线路、源码after现场和全部旧包／报告继续保留。本轮供应商元数据未出现可用性变化，模型请求0，最近真实代码失败仍以0.3.8指定完整ID的model_not_found记录为依据。

### 0.3.8 中断确认后的计轮与文件交接（2026-12-30）

从 main 的 `6116233` 接续。当前源码、测试与开发数据在 D 盘项目工作区，所有构建与测试先加载 `scripts/project-env.ps1`。

**复现与修复**

- 官方 Codex CLI 0.180.0 的本机 Responses 流复现了空原生收尾多计 1 轮，以及有效终答在网关清理期间暂停后漏计 1 轮。`src/magpie.mjs` 在非空终答和成功结束时确认答复，`src/daemon.mjs` 回调按请求 ID、信号与运行状态原子保存计轮、原生回执及用量。`completeTurn`、`failTurn` 和代码操作共用已计标记，格式错误但有内容的答复仍计轮。[原生复现](artifacts/audit-038-native.log)
- 同段规划补充要求时旧事件计数从 1／1 漂移到 2／2，已使用独立会话快照。修订任务与追问在网关收尾时保留原任务和回执。停止后台期间保留单写者管道，已有任务退出后再释放，第二个后台在此期间得到 `EADDRINUSE`。
- Windows 文件共享读锁使 alpha 成功写入、beta 的 rename 返回 `EPERM`。旧版核对后后续任务只收到 beta 的路径。现写入前保存摘要，逐文件保存成功结果。核对结果按受保护路径、最大 2 MiB＋1 的文件描述符读取与 bigint 文件身份／时间校验生成，打开后文件变化或消失标为无法确认。摘要补认限于首个无回执项，后续用户自行补成的文件保留未确认状态。已确认编辑按任务修订和完成边界合并，带入后续任务与新段，报告按原有规则产生。[旧文件漏记](artifacts/audit-038-file-recovery-before.json) · [最终CLI复现](artifacts/audit-038-file-recovery.json)

**已经完成的专项**

- 原生公开专项 4／4 通过，10 场景复验通过。空输出、空白、commentary和断流均不计轮，非空格式错计 1 轮。有效终答后暂停重启，核对保留原段 1 轮和回执，新段实际改写 total.mjs并完成 Node 验算 `3×199=597`。模型响应为本机固定测试服务，CLI、后台及官方 app-server实际执行。[公开专项](artifacts/native-038-public-after.log) · [10 场景](artifacts/native-038-cases-after.log)
- 新同段规划快照、停机与相关暂停 3／3 通过。旧事件计数保持 1／1，同段实际交接为 2／2。清理栅栏释放前第二个后台退出，旧档相同，释放后重启保留原生回执及 UNKNOWN_OUTCOME；旧文件操作没有重放。该测试文件现包含 6 项回归。[测试](test/native-turn.test.mjs)
- 文件与计划新边界 11／11 通过，异步校验取消 1／1、完整 code-files 18／18 通过。最终 CLI 案例目标 `d363001e-a1cb-435f-bfc7-38a80607e361` 在后台重启后核对 alpha、补写 beta，下一任务收到两个实际文件，`totalFiles=2`、`totalChecks=0`。真实验收、finish及原项目干净状态通过，本次后台退出。[文件边界](artifacts/audit-038-file-boundaries.log) · [取消专项](artifacts/audit-038-file-abort-validation.log) · [18 项回归](artifacts/audit-038-code-files-final.log) · [CLI最终日志](artifacts/audit-038-file-recovery-final.log)
- 新段交接文件专项 1／1 通过，前段已确认文件去重送达，其他段记录及旧尝试保留原位置。[交接专项](artifacts/handoff-038-files.log)

**完整入口与交付验收**

- `npm.cmd test` 最终 **173／173 通过，0 跳过**，覆盖新增6项原生客户端回归、文件摘要与取消边界、旧格式、命令报告与计划／复核。`npm.cmd run test:desktop` 源码和 `node scripts/check-desktop.mjs '<解压包>\Xucheng Agent.exe'` Windows完整桌面均通过，各56次模拟请求。确认状态、回执、核对文件、旧尝试、刷新与390px按实际数据展示。首版新增桌面选择器的字符串引号已修正，最终脚本语法与桌面均通过。[全量](artifacts/confirmation-038-full.log) · [源码桌面](artifacts/confirmation-038-desktop-dev.log) · [Windows桌面](artifacts/confirmation-038-desktop-win.log)
- `node scratch/confirmation-files.mjs` 从已完成的源码现场只读生成proof，包版附加目录实际重做一次文件锁与重启核对。两版各6答复／5检查点／5段，段内为1、1、2、1、1，满足2轮上限。第一项两文件部分写入后核对只确认alpha，后续补写beta，第二项接收两个实际路径，保留两项任务及2份通过报告，finish完成、原项目干净。Win目标 `fe1237cb-2b37-4961-aaf1-293f905f94e5` 的文件／报告／CLI原文核对通过，后台停止。首次proof模型字段已改为实际 `goal.model.name`，Win现场按一次执行保留。[源码文件案例](artifacts/confirmation-files-dev.json) · [Windows文件案例](artifacts/confirmation-files-win.json)
- `node scratch/confirmation-native.mjs '<解压包>'` 使用包内Node／CLI／后台与官方Codex0.180.0，在本机固定Responses服务复测10目标。21派发／13确认答复／11检查点／13段／3交接／20原生线程，9目标完成、1预设模型缺失目标blocked，18份实际Node报告全部退出0。每段1／2轮逐次核对，502所在段为3请求2轮，之后新线程接续。选中暂停案例 `9d877677-76e3-43fd-89fd-0329bdb9129c` 首段1请求／1答复／0检查点，核对保留回执，第二段1请求／1答复／1检查点，自动验收和finish复验均确认0、199、597分。21／21 app-server及两个后台退出，真实供应商调用0，存档与18报告摘要匹配。[原生Windows案例](artifacts/confirmation-native-win.json) · [运行日志](artifacts/confirmation-native-win-console.log)
- `npm.cmd run dist:win` 生成0.3.8便携目录、Windows ZIP、源码ZIP和SHA。解压副本2,057文件与正式包逐项SHA一致，初次包验收核对52个产品源码／说明文件、79个源码条目和2,057个便携文件。最终交接及依赖说明由 `& .\artifacts\verify-0.3.8.ps1 -SyncDocs` 同步到包目录与两个ZIP。Windows为未签名预览包。[构建](artifacts/confirmation-038-build.log) · [解压比对](artifacts/confirmation-038-copy.json) · [初次包校验](artifacts/confirmation-038-release-before.json)
- 指定线路的原Magpie已更新0.1.7900。复制当前exe／com到D盘隔离Portable，两个SHA与版本匹配；独立网关、私有direct、原provider ID／主机／凭据与唯一完整 `xingchiapi/gpt-6.3-astra` 核对通过。通过正常代码入口实际派发1次，原生medium／完整ID匹配，首请求HTTP404／model_not_found，当前账户组没有支持该模型的账号。0答复／检查点／报告／成功原生回执，工作树diff为空，12组36断言验算保留初始8组偏差。新测试后台与私有Magpie及父进程退出，临时授权0，原GUI继续运行。真实模型的工具调用、持续编码、交接与独立复核仍待指定供应商路由可用后验证。[预检](artifacts/provider-038-precheck.json) · [新版模型实测](artifacts/confirmation-real-038.json) · [最终清理](artifacts/provider-038-portable-final.json)

- 正式0.3.8包内 GoalStore／plan／报告读取接口只读加载15目录、26目标、20任务，格式3、5、6、7、8、9、10。15份存档、112份运行报告和7份参考报告共134文件逐字节一致，目录清单相同。90份报告归属、42处输入归属、4行文件确认状态以及NativeWin的11检查点和2错误回执与参考计量核对通过，新增模型请求0。[历史兼容](artifacts/confirmation-038-legacy.json)

- `node scratch/confirmation-view.mjs` 使用正式0.3.8包顺序回看文件与原生两组案例，每组3张截图均已逐张检查。文件案例的5已提交回复／5段、alpha已确认与beta写前状态、两任务执行路径及2报告匹配。原生列表10目标可读，选中暂停目标首段1请求／1确认答复／0检查点，第二段1请求／1答复／1检查点，新线程ID和原生回执匹配，Node再次确认0、199、597分。原报告详情／内联、390px、重开和关窗后后台重连通过，两组存档、2＋18份报告及4＋39个工作树文件逐字节一致，新增模型请求0。回看通过启动环境临时选聊天连接与空密钥，原native目标的Magpie配置保留于存档，读取过程由实际字节验收确认。自己的后台和窗口已退出。[持久回看](artifacts/confirmation-038-view.json) · [文件核对截图](artifacts/confirmation-views/files-reconciliation.png) · [原生计轮截图](artifacts/confirmation-views/native-reconciliation.png)
- `& .\scratch\check-confirmation-start.ps1` 实际打开 `artifacts/Open-Confirmation-0.3.8.cmd`，确认正式包、6模拟答复／5检查点／5段、两任务和2报告。关窗后重连同一后台，存档／报告字节一致，本次后台退出。[回看启动器](artifacts/Open-Confirmation-0.3.8.cmd) · [启动验收](artifacts/confirmation-038-launch.json)
- 核对解压副本与正式包2,057文件、337进程、5项目／18注册工作树及890脚本后，标记 `scratch/portable-check-0.3.8_可删除+2026-12-30`。实际运行引用和副本相关活进程均为0，所有案例、源工程、首次失败及真实模型证据保留，校验助手默认使用正式包。[清理预览](artifacts/confirmation-038-cleanup-preview.json) · [标记结果](artifacts/confirmation-038-cleanup.json)
- 最终 `& .\artifacts\verify-0.3.8.ps1 -SyncDocs` 同步交接及依赖说明，并核对源码／便携文件与SHA-256。GitHub、Gitee的公开main同步本轮提交，当前源工作树与两边提交一致。两个公共仓库继续提供源码，运行数据和案例保存在本机项目目录。[最终包验收](artifacts/confirmation-038-release.json) · [公开同步记录](artifacts/public-release-0.3.8.json)

旧真实模型现场和全部0.3.7包／报告继续保留。

### 0.3.7 暂停恢复后的真实执行记录（2026-12-30）

**正常入口复现与专项**

- 修改前两项代码任务在工具取消、后台重启与 `resume --checked` 后，第二项只收到前项一份成功报告，缺少已核对的取消记录，实际复现为 `1 !== 2`。在途任务从 rev0 修改至 rev1 后，核对记录错标新修订，实际复现为 `1 !== 0`。[恢复漏记](artifacts/recovery-task-before.log) · [修订误绑定](artifacts/recovery-revision-before.log)
- 新任务与快照专项 13 项已通过，覆盖任务快照隔离、周期、主会话空快照、旧请求回退、未知归属、恢复报告结果绑定、坏报告与磁盘伪造归属、任务完成边界和去重。初次快照专项两项缺少坏报告正文的执行归属，已补齐并重跑 2/2 通过。[任务专项](artifacts/recovery-task-after.log) · [快照专项](artifacts/recovery-snapshot-after.log) · [快照修正](artifacts/recovery-snapshot-fixed.log)
- 旧输入和目录恢复专项 3/3 通过。保存新报告归属后使用格式 10。首次 `npm.cmd test` 为 153/155，修正旧严格字段断言及最小测试目标缺少检查点数组的问题后，两项专项 2/2 通过。最终完整回归 **155/155 通过，0 跳过**。[旧输入](artifacts/recovery-legacy-input.log) · [首次全量](artifacts/recovery-full.log) · [修正专项](artifacts/recovery-existing-fixed.log) · [最终全量](artifacts/recovery-full-final.log)

**持续编码演练**

- `. .\scripts\project-env.ps1` 后运行 `node scratch/recovery-case.mjs`。源码 0.3.7 目标 `64acc119-4376-49ee-b02e-1538a2cbd3a1` 完成 16 次模拟模型答复、14 个已提交模型检查点、10 段，每段最多 2 轮。两次真实工具取消、停止后台、重启与人工核对完成。第一项交接初次失败、已核对取消和成功构建三份报告。第二项在途从 rev0 更新到 rev1，旧取消报告绑定原要求，rev1 只计自身验收与编辑。目录按任务修订选择恢复 ID，后续任务与独立复核四次正文交付均匹配 CLI／磁盘。独立计费验算 15 组、45 项通过，14 个文件逐字核对，`finish` 后 7 份报告，原项目干净，后台已停止。模型答复为本机模拟，CLI、Git、Node 和重启实际运行。[源码演练](artifacts/recovery-case-dev.json) · [控制台日志](artifacts/recovery-console-dev.log) · [脚本日志](artifacts/recovery-case-dev.log)
- `node scratch/recovery-case.mjs '<解压便携目录>'` 使用包内 Node 与 CLI，Windows 目标 `9c4270da-e9bc-43d3-a00d-ea04f69b3dbd` 同样完成 16 次答复、14 个检查点、10 段、两次工具取消与重启核对。两任务的报告、原要求、修订、四次正文送达、7 份最终报告、14 个文件和 15 组独立验算均通过，后台已停止。[Windows 演练](artifacts/recovery-case-win.json) · [控制台日志](artifacts/recovery-console-win.log)
- 两案例的 `replyCount=16` 包括两次工具中断前的模型答复，`checkpointCount=14` 记录已提交检查点。按存档中的会话、输入、交接与错误重新统计，各段实际答复为 `1、2、1、2、2、2、2、1、2、1`，每段均满足上限 2。统计补充前后两份存档和 14 份报告 SHA-256 一致。

**桌面与交付**

- `npm.cmd run test:desktop` 源码完整 Electron 回归通过，56 次本机模拟请求。新增场景通过正常代码对话执行长工具、暂停、取消报告、后台重启和核对后成功接续。报告与冻结要求留在原任务和来源会话，目录及读取显示修订，跨 2 轮读取、错误恢复、刷新、390px 与重开通过。首次桌面测试脚本用了 `plan.task` 读取已完成任务，已改为按 ID 查 `plan.tasks`，源码 ZIP 中的脚本同步通过。[首次桌面](artifacts/recovery-desktop-dev.log) · [源码桌面通过](artifacts/recovery-desktop-dev-final.log)
- `node scripts/check-desktop.mjs '<解压便携目录>\Xucheng Agent.exe'` Windows 完整 Electron 回归通过，56 次模拟请求。代码追问、工具权限、计划、独立复核、归档恢复、中断核对、窄屏与关闭后续跑均通过。[Windows 桌面](artifacts/recovery-desktop-win.log)
- `node scratch/recovery-view.mjs` 和附加便携目录的 Windows 回看均通过。14 份已提交回复、两次恢复事件、16 次总答复计量和 10 段匹配存档。第一项执行记录 3 份，第二项当前修订 1 只含自身 1 份，旧修订 0 报告保留完整要求。目录与原文来源、全部 7 份报告详情与内联、390px、重开及关窗后重连通过。每版各 6 图已逐张检查，存档、7 份报告及 14 个工作树文件逐字节一致，新增模型请求为 0，窗口和本次后台均已退出。[源码回看](artifacts/recovery-view-dev.json) · [Windows 回看](artifacts/recovery-view-win.json) · [旧修订](artifacts/recovery-views/win-recovery-old-revision.png) · [390px](artifacts/recovery-views/win-recovery-read-narrow.png)
- 包内 `GoalStore` 只读加载 12 个目录、14 个目标、16 项任务。实际样例格式为 3、5、6、7、8、9、10，79 份报告归属和 42 处既有输入归属匹配。12 份存档、90 份运行报告、3 份参考报告共 105 个文件逐字节一致，目录清单一致。首次采集遇到旧缓存子目录，调整采集后完整重跑通过。[历史兼容](artifacts/recovery-legacy.json)
- `& .\scratch\check-recovery-start.ps1` 实际打开 `artifacts/Open-Recovery-0.3.7.cmd`，确认正式 0.3.7 便携窗口、包内后台、16 次答复、14 个检查点、10 段、两任务和 7 报告。关闭窗口后后台重连与存档／报告字节核对通过，本次后台已停止。[回看入口](artifacts/Open-Recovery-0.3.7.cmd) · [启动验证](artifacts/recovery-launch.json)
- Windows 便携目录、Windows ZIP、源码 ZIP 和 SHA-256 已生成，解压副本 2,057 个文件与正式便携目录一致。初步包校验与测试脚本同步均通过，覆盖 52 个产品源码／说明文件、79 个源码包文件及 2,057 个便携文件。最终交接与依赖说明由 `& .\artifacts\verify-0.3.7.ps1 -SyncDocs` 同步到便携目录和两个 ZIP，重新计算 SHA-256。Windows 包为未签名预览版。[构建](artifacts/recovery-build.log) · [解压比对](artifacts/recovery-copy.json) · [脚本同步校验](artifacts/recovery-release-script.json) · [最终文件与 SHA 校验](artifacts/recovery-release.json) · [公开同步记录](artifacts/public-release-0.3.7.json)
- 比较解压副本与正式包全部 2,057 文件，核对额外文件、链接、活进程、有效脚本和注册工作树引用后，标记 `scratch/portable-check-0.3.7_可删除+2026-12-30`。兼容助手默认目录已改为正式便携目录，正式包只读 105 文件复核通过，原解压版兼容报告保留。两份持续案例和真实模型现场继续存于项目目录。[标记核对](artifacts/recovery-cleanup.json) · [清理预览](artifacts/recovery-cleanup-preview.json) · [解压版兼容记录](artifacts/recovery-legacy-extracted.json)

**真实模型线路与项目内复测**

- 本轮在已提交 0.3.6 基线上诊断指定 Magpie 0.1.7899。供应商、`api.xingchiapi.com` 和 `xingchiapi/gpt-6.3-astra` 匹配，模型列表 38 条、本供应商暴露 0。最小本机 Responses、Chat 和正常 CLI／官方 Codex 三种请求都返回 HTTP 502，上游 `/v1/responses` 报 EOF。CLI 一次派发、一个原生线程、0 次答复，后台及临时单模型授权已关闭。[初始诊断](artifacts/provider-037.json) · [日志](artifacts/provider-037.log)
- 同主机匿名直连完成受信 TLS 1.3，GET／HEAD 返回 401／404。系统回环代理接受 CONNECT 后，隧道 TLS 握手中断，curl 退出 35，.NET 为 `SecureConnectionError`／EOF。代理监听为 xray，父进程 v2rayN 7.24.9。匿名结果用于核对网络层，模型结果由实际请求验证。[隧道对照](artifacts/provider-037-tunnel.json)
- 补充核对官方 0.1.7899 文档后，采用 exe 旁空 `data` 的 Portable 布局和私有 `proxy=direct`。复制的 exe／com 与安装版 SHA-256 匹配。`magpie data` 实际确认文件与缓存均在 D 盘，进程级 `LOCALAPPDATA` 和 `MAGPIE_ADDR` 使现有续程入口连接独立网关，监听 PID 属于复制目录。官方文档明确支持 direct 优先于环境及系统代理。首次验收已按 `settings get --json` 的 JSON 字符串读取方式修正。[项目内方案](artifacts/provider-037-proposal.md) · [实例验收](artifacts/provider-037-portable-setup.json) · [官方代理支持](https://pkg.go.dev/github.com/yetone/magpie@v0.1.7899/internal/netproxy)
- 通过官方供应商 CLI 和 stdin 初始化私有实例，保留 `id=xingchiapi`、原凭据、同主机与完整模型 ID，`list=off` 显式提供该单模型。私有凭据匹配，现有 `magpieModels()` 实际发现唯一指定 ID，网关基址严格匹配。`MAGPIE_NO_ACCOUNTS=1` 用于该测试实例。[供应商与模型验收](artifacts/provider-037-portable-config.json)
- 项目内最小网关提交 1 次返回 HTTP 403，上游 `permission_error` 正文要求最新官方交互式编程客户端。正常 CLI／Codex 派发 1 次返回 HTTP 404／`model_not_found`，上游正文明确当前账户组没有支持指定模型的账号。完整 ID 在目标、原生上下文和路由中一致。初步将 404 解释为本机端点缺失的推断，已用实际上游正文与 usage 记录校正。[首次项目内实测](artifacts/provider-037-portable-minimal-probe-WP156N.json) · [日志](artifacts/provider-037-portable-minimal-probe-WP156N.log)
- 按同版本源码将私有实例设为 Chat-only，在原目标 `46a3c506-d77d-4a77-a14b-568016fbdcd8` 上实际执行一次正常 `resume`，新增 1 派发、0 答复、0 成功回执。usage 确认 `/v1/responses → /v1/chat/completions` 的转换路径，上游返回 HTTP 400／`chat_completions_disabled`，正文明确该接口已停用。两次正常调用的供应商 key ID 匹配，比较过程只保存布尔结果。单接口配置采用 CLI 的 auto 选择，`model api` setter 适用于多接口配置。已恢复私有 Responses-only 配置。[Chat 接口复测](artifacts/provider-037-portable-cli-chat-probe-WP156N.json) · [配置核对](artifacts/provider-037-portable-chat-config.json)
- 通过正常真实编码入口实际派发目标 `09dd2cc3-cc6a-4e4f-9d46-751363145348`，官方 Codex 原生上下文的 effort 为 `medium`，完整模型 ID 匹配。首请求返回 HTTP 404／`model_not_found`，进入 `coding / blocked`。1 派发、0 答复、0 检查点、0 命令报告、0 交接，原生线程已创建。原生 `task_complete` 收尾事件的 `last_agent_message=null`，成功回执为 0。独立验算运行 12 组、36 断言，初始样例仍有 8 组偏差，工作树 diff 为空，源树 HEAD 与干净状态核对通过。实际 schema 为 7，对应已产生的质量审查状态及尚待产生的报告来源字段。[真实编码报告](artifacts/recovery-real-037.json) · [阶段日志](artifacts/recovery-real-037.log) · [控制台](artifacts/recovery-real-037-console.log)
- 本轮 0.3.7 隔离线路共 4 次实际派发，0 答复、0 成功完成回执。文本与编码测试后台、临时单模型授权和私有 Magpie 服务均已停止或清理，授权剩余 0。当前系统代理例外与加密基线匹配。真实模型的持续编码、工具调用、自动换段及独立复核仍受指定供应商的模型路由阻塞。[最终现场与清理](artifacts/provider-037-portable-final.json)

### 0.3.6 长任务的报告目录与自主发现（2026-12-30）

**复现与专项验证**

- 旧版正常入口复现了长子任务首失败及 8 次成功命令后进入复核，模型无法查询未知报告 ID。`index-review-before.log` 在查询后缺少 `code.checkHistory` 处失败。目录与上下文旧版专项 13 项有 10 项失败，缺少目录字段和分页压缩。[旧版编码复现](artifacts/index-review-before.log) · [旧版目录与上下文](artifacts/index-context-before.log)
- 初次目录与上下文专项 31 项有 29 项通过，新增质量专项 6 项有 4 项通过。随后统一动作字段 `listChecks`、显式无效游标校验、分页省略标记和 Windows 父路径类型识别。修正专项 2/2 与 3/3 通过，额外父路径文件及合法未创建目录用例 1/1 通过。目录只解析当前页，坏报告占位，报告损坏／修复和时间变化保持 UUID 位置，21／42 份报告及新增记录可遍历。小预算保留实际页末游标、错误及当前源码，原始记录保持一致。[初次目录与上下文](artifacts/index-core-after.log) · [初次质量专项](artifacts/index-review-after.log) · [目录修正](artifacts/index-core-fixed.log) · [质量修正](artifacts/index-review-fixed.log) · [父路径修正](artifacts/index-parent-fixed.log)

**持续编码与桌面**

- `. .\scripts\project-env.ps1` 后运行 `node scratch/index-case.mjs`，源码 0.3.6 的目标 `f3182b69-0392-44d3-a67a-0b9b9dd7b487` 完成 29 个答复、30 次请求、17 段，每段上限 2 轮。一个长任务先复现 1250／1500 的单价错误并构建修复，再逐项增加 18 个数量边界。复核前共 21 份报告，首失败和首构建已退出最近 8 条执行预览，初次复核消息也未包含其 ID。独立复核以 20+1 页列全目录，按实际条目选择两份报告，第 30 次请求跨轮数上限读取全文。续页等答时暂停、重启并核对后保留原游标和同页内容。目录与正文均匹配 CLI、磁盘，当前命令和验收持续匹配。完成前复验后 22 份报告，独立验算 12 组、36 项通过，原项目干净，后台已退出。模型答复为本机模拟，CLI、Git、Node 与重启实际运行。本次目标报告均位于首页，完整遍历了末页。[源码演练](artifacts/index-case-dev.json) · [日志](artifacts/index-case-dev.log)
- `npm.cmd run test:desktop` 源码完整 Electron 回归通过，55 次本机模拟请求。正常代码对话中，独立复核先查目录，再从条目选出早期失败与成功报告，跨每段 2 轮收到正文与无效游标错误，重新列举后通过。目录与正文入口、内联输出、刷新、重开和 390px 均通过。[源码桌面](artifacts/index-desktop-dev.log)
- `npm.cmd test` **142/142 通过**，包含旧格式、工具调用、计划、复核、报告目录与上下文回归。额外父路径文件的针对性验证通过。[完整回归](artifacts/index-full.log)
- `npm.cmd run dist:win` 生成 Windows 0.3.6 便携目录、两个 ZIP 与 SHA-256。解压比对 2,057 个文件一致。包版完整 Electron 回归通过，55 次模拟请求。[打包](artifacts/index-build.log) · [解压比对](artifacts/index-copy.json) · [包版桌面](artifacts/index-desktop-win.log)
- `node scratch/index-case.mjs '<解压目录>'` 使用包内 Node 与 CLI 完成 29 个答复、30 次请求、17 段，目标 `8fed3912-9a1d-4f3a-b36d-fd5e373ecbff`。目录 20+1 页、续页暂停重启、未知 ID 发现、跨段读全文均通过，21 份报告与 CLI／磁盘匹配，`finish` 后 22 份。独立验算 12 组、36 项通过，原项目干净。首次包版演练的外层日志与脚本日志同名，Windows 返回 `EBUSY`，已核实首次后台退出，改用 `index-win-case-console.log` 完整重跑通过。首次现场和日志保留。[包版演练](artifacts/index-case-win.json) · [通过的控制台日志](artifacts/index-win-case-console.log) · [首次日志锁冲突](artifacts/index-win-first-console.log)
- `node scratch/index-view.mjs` 与附加解压目录的包版回看通过。两边 29 条回复、17 段含暂停错误、单任务总 20 条执行及最近 8 条预览、目录 20+1 页、实际原件读取均正确。目录详情、内联输出、390px、重开与关窗重连通过，各有六张截图，存档与 22 份报告字节一致，新增模型请求为 0。[源码回看](artifacts/index-view-dev.json) · [包版回看](artifacts/index-view-win.json) · [源码首目录页](artifacts/index-views/dev-index-first-page.png) · [源码续页](artifacts/index-views/dev-index-next-page.png) · [源码390px](artifacts/index-views/dev-index-directory-narrow.png)
- 包内 `GoalStore` 只读加载十个示例目录、十二个目标，格式 3、5、6、7、8、9 与原记录一致。`& .\scratch\check-index-start.ps1` 实际打开 [29 轮目录演练](artifacts/Open-Index-0.3.6.cmd)，确认 0.3.6 窗口、包内后台、29 轮与 17 段，关窗后重连和存档一致，本次后台已停止。[兼容验证](artifacts/index-legacy.json) · [启动验证](artifacts/index-launch.json)
- 目录总数包含错误条目，随本次查询变化；新增报告可重列首页发现。最终交接与依赖版本说明用 `& .\artifacts\verify-0.3.6.ps1 -SyncDocs` 同步到便携目录和两个 ZIP，再逐文件核对与重新计算 SHA-256。结果见 `artifacts/index-release.json`。Windows 包为未签名预览版。
- 确认解压副本与便携目录 2,057 个文件一致，核对进程、Git 与可执行路径引用后，标记 `scratch/portable-check-0.3.6_可删除+2026-12-30`。本轮仅标记该普通校验副本，编码工程、工作树、首次日志冲突现场及真实模型现场保留。回看入口使用 `artifacts/Xucheng-Agent-0.3.6-win-x64` 便携目录。[标记核对](artifacts/index-cleanup.json)

**真实线路状态**

- 新一轮先在 0.3.5 已提交基线上复查指定 Magpie。北京时间 2026-12-30 03:09 的目标 `e3440956-8a6f-417f-bb56-106bc3e253f1` 通过正常 CLI 与官方 Codex 派发，首次与两次重试均返回 HTTP 502，错误为 `api.xingchiapi.com/v1/responses` 的 `EOF`。后台记录 3 次请求、0 次答复，三份原生 rollout 已核实，未进入编程或复核。已停止本次后台，原 0.3.5 脚本和旧报告字节一致。[本轮初始复测](artifacts/index-real-baseline.json) · [基线日志](artifacts/index-real-baseline.log)
- 修正新复测脚本复制时遗留的固定 0.3.5 版本断言与日志，用实际版本记录；提示与追问先查目录，再按命令、用途和退出码选择报告 ID。北京时间 03:55 在 0.3.6 的目标 `a86bca44-f3cf-4bb3-a470-4ba3ae96072e` 再次实测，指定供应商、地址及完整模型 ID 均匹配，列表 38 条中指定 ID 未列出。仍按授权实际派发，首次与两次重试全部 502／EOF，3 次请求、0 次答复、三份原生 rollout，状态 `coding / blocked`，未产生检查点、报告或目录读取。原项目与工作树保持基线，验算仍有八组偏差，后台已正常退出。真实模型的编码、目录与独立复核仍待指定服务恢复后验证。[当前0.3.6实测](artifacts/history-real-036.json) · [日志](artifacts/history-real-036.log)

### 0.3.5 跨段读取历史报告（2026-12-30）

**复现与专项验收**

- 修改前 `history-before.log` 的 3 项专项有 2 项失败，早期验收的伪改结果被接受，1536 token 预算中的历史报告未压缩。18 轮两任务流程在第 14 轮缺少 `code.checks`，原版端到端复现失败。[首次专项](artifacts/history-before.log) · [首次两任务流程](artifacts/history-review-before.log)
- `node --test --test-concurrency=1 test/check-history.test.mjs test/context.test.mjs` **18/18 通过**。读取历史自动验收绑定检查点中的结果，模型视图剔除磁盘 `workspaceHash`。两份长报告在小预算内保留失败与成功尾部、原文和诊断，损坏报告错误保留。[专项通过](artifacts/history-core.log)
- `node --test --test-concurrency=1 --test-name-pattern='两项代码任务跨多段|历史报告|复核拒绝' test/quality-review.test.mjs` **6/6 通过**。18 轮两任务流程核对模型、磁盘与 CLI 的历史报告。7 类无效参数在写文件和命令前阻断。坏 JSON、跨目标和缺失逐份隔离，修复报告后相同请求可推进。待取请求跨轮数上限、暂停及重启保留，`resume --checked` 后新段继续复核，格式 8 保存历史输入。报告读取后仍须实读变更原文才能通过大差异复核。[专项通过](artifacts/history-review-after.log)

**本机持续编码演练**

- `. .\scripts\project-env.ps1` 后运行 `node scratch/history-case.mjs`。目标 `569587f4-d9de-497f-8e56-326563e4c604` 完成 19 轮、20 次实际请求、12 段，每段上限 2 轮。第二项编码和独立复核各主动读取首任务的失败验收与成功构建报告，三次送达内容均与磁盘及 CLI 一致。第 19 次请求等答时暂停并停后台，核对工作树和四份报告后重启，以 `resume --checked` 恢复，第 20 次请求重新收到两份报告，完成独立复核。历史读取保持最近命令和验收正确，`finish` 后五份报告退出码为 1、0、0、0、0。独立验算 12 组、36 项通过，原项目干净。模型与复核答复由本机模拟，CLI、后台、Git、Node 命令及报告实际执行。[源码演练](artifacts/history-case-dev.json) · [日志](artifacts/history-case-dev.log)

**桌面与交付验证**

- `npm.cmd run test:desktop` 源码版完整 Electron 回归通过，54 次本机模拟请求。任务证据场景按 ID 打开早期失败与成功报告，逐份显示读取错误，独立复核跨 2 轮上限接续。刷新、390px 窄屏和重开后详情保留，摘要含报告信息。[源码桌面](artifacts/history-desktop-dev.log)
- `npm.cmd test` **123/123 通过**，包含历史报告、旧数据、轮数守护、独立复核、文件和工具命令回归。本轮新增测试先复现再验证，产品代码只增加历史报告读取与对应持久化、上下文和桌面展示。[完整回归](artifacts/history-full.log)
- `npm.cmd run dist:win` 生成 Windows 0.3.5 便携目录、Windows ZIP、源码 ZIP 及 SHA-256。解压后逐文件比对 **2,057 个文件一致**。`node scripts/check-desktop.mjs '<解压目录>\Xucheng Agent.exe'` 完整回归通过，54 次模拟请求，覆盖最终新增的历史报告内联输出与错误链接。[打包](artifacts/history-build.log) · [解压比对](artifacts/history-copy.json) · [包版桌面](artifacts/history-desktop-win.log)
- `node scratch/history-case.mjs '<解压目录>'` 使用包内 Node 和 CLI，再做 19 轮、20 次请求、12 段的持续编码演练。目标 `2297eb02-3b86-4348-bfc4-c2185d5c751e` 完成，两次主动读取与三次报告送达均与原件一致，暂停重启后继续复核。独立验算 12 组、36 项通过，五份报告退出码为 1、0、0、0、0。[包版演练](artifacts/history-case-win.json) · [日志](artifacts/history-case-win.log)
- `node scratch/history-view.mjs` 及附加解压目录的包版回看均通过。19 条回复逐字匹配，12 段含仅有暂停错误的一段，两项完整要求和第 14、19 个检查点的历史报告正确展示。按 ID 读取、内联及全文、宽屏与 390px、重开详情、关窗重连均通过。存档与五份报告字节一致，两边新增模型请求为 0，各有六张截图。[源码回看](artifacts/history-view-dev.json) · [包版回看](artifacts/history-view-win.json) · [包版历史读取](artifacts/history-views/win-history-review.png) · [390px](artifacts/history-views/win-history-narrow.png)
- 包内 `GoalStore` 只读加载八个历史与当前示例目录、十个目标，格式 3、5、6、7、8 的目标及任务派生结果与原记录一致。`& .\scratch\check-history-start.ps1` 实际打开 [19 轮交接演练](artifacts/Open-History-0.3.5.cmd)，核对便携窗口、模型、包内后台、19 轮与 12 段。关闭窗口后重连成功，存档一致，本次后台已停止。[兼容验证](artifacts/history-legacy.json) · [启动验证](artifacts/history-launch.json)
- `& .\artifacts\verify-0.3.5.ps1 -SyncDocs` 同步最终交接及依赖版本说明到便携目录和两个 ZIP，重新计算校验值，再按源文件与发行清单核对。最终执行结果记录在 `artifacts/history-release.json`。Windows 便携包为未签名预览版。
- 核对解压副本与便携目录 2,057 个文件、运行进程、Git 工作树和可执行路径引用后，标记 `scratch/portable-check-0.3.5_可删除+2026-12-30`。本轮仅标记该普通校验副本，原编码工程、工作树、模型尝试和存档保留。回看入口使用 `artifacts/Xucheng-Agent-0.3.5-win-x64` 便携目录。[清理标记核对](artifacts/history-cleanup.json)

**真实模型验证状态**

- 北京时间 2026-12-30 02:47 重新核对指定供应商、地址和完整模型 ID。Magpie 列表有 38 个模型，指定 `xingchiapi/gpt-6.3-astra` 未列出，供应商 `xingchiapi-测试` 与 `api.xingchiapi.com` 配置匹配。仍通过正常 CLI、Magpie 适配器和官方 Codex 实际派发，首次及两次自动重试均返回 **HTTP 502**，错误为向 `https://api.xingchiapi.com/v1/responses` 发送请求时 `EOF`。三份原生 rollout 已创建，后台保存 3 次请求、0 次答复，目标 `b599b6c9-8658-4a85-8f75-0cff8d5e630b` 处于 `coding / blocked`，没有编辑、检查点或命令报告。原项目干净，独立验算仍有八组偏差。已停止本次后台并保留现场。真实模型的编码、历史读取和独立复核仍待指定服务恢复后验证。[真实尝试](artifacts/history-real.json) · [日志](artifacts/history-real.log) · [指定模型列表核对](artifacts/history-provider-final.json)

### 0.3.4 参考 Pirten Orchestrator 改善任务交接（2026-12-30）

从 `main` 的 `1c823d1` 接续。读取了用户给出的公开仓库 `wzj1122/pirten-orchestrator`，固定参考提交 `f279efe1f2613b4a5d207fa0de6a83812e02c9eb`。GitHub raw/API 可读，Git 下载首次遇到 TLS EOF，切换本机 Schannel 后取得公开仓库。参考资料存放在本机 `scratch/pirten-orchestrator-reference`。上游许可允许阅读与参考公开源码，本轮依据公开设计自行实现。其核心 `orchestrator/`、`supervisor/`、`pirten/`、`dsh/`、`mcp/` 和规则文件只随安装包提供，公开仓库无法完整构建验证核心行为。[项目](https://github.com/wzj1122/pirten-orchestrator/tree/f279efe1f2613b4a5d207fa0de6a83812e02c9eb) · [许可](https://github.com/wzj1122/pirten-orchestrator/blob/f279efe1f2613b4a5d207fa0de6a83812e02c9eb/LICENSE)

**对照与实施**

| 参考项目观点 | 源码事实与本轮处理 |
| --- | --- |
| 完整任务约定 | 上游 `TaskRecord` 与 `ProposedSubtask` 保留描述、范围及验收条件。本项目既有 `description` 已承载这些要求，但修订号为 0 的描述会在后续任务、汇总及复核中消失。现每项传递 ID、完整描述与修订号，重新规划也携带旧任务描述。 |
| 完成事件可追溯 | 上游的 `WorkerSettledEvent` 和 `SessionEvent` 关联任务、状态及原始事件。本项目从已保存检查点派生 `execution`，记录实际编辑与命令 ID、用途、退出码及发起记录号。完成后以 `completedStep` 截止。第一项的早期报告在第二项执行十余轮后仍可核对。 |
| 上下文可查阅 | 上游工作台按规则、权限、目录、请求与压缩分类展示实际消息。本项目“执行详情”按 `step.input` 显示当轮已收到的任务要求、用户补充、已读规则与可用命令，并提示目录、检索、差异及任务成果的省略。任务面板展开完整描述与报告。 |
| 权威计量与工具结束后交接 | 上游 CLI 适配器区分累计用量、当前输入和工具开始/结束。本项目已有原生末次用量、请求/答复计数、单次命令结束后持久记录及换段。本轮全量回归继续核对这些路径，每会话轮数和上下文仍由用户设置控制。 |
| 多账号与多 CLI 并发 | 上游公开类型和 README 描述账号槽位、冷却和并行调度，核心实现随安装包提供。本轮围绕现有单模型、顺序任务的执行链路改善资料传递。 |

上游事实依据。[任务约定](https://github.com/wzj1122/pirten-orchestrator/blob/f279efe1f2613b4a5d207fa0de6a83812e02c9eb/src/shared/types.ts#L341) · [任务保存](https://github.com/wzj1122/pirten-orchestrator/blob/f279efe1f2613b4a5d207fa0de6a83812e02c9eb/src/main/db/repositories.ts#L704) · [完成事件](https://github.com/wzj1122/pirten-orchestrator/blob/f279efe1f2613b4a5d207fa0de6a83812e02c9eb/src/shared/types.ts#L390) · [上下文展示](https://github.com/wzj1122/pirten-orchestrator/blob/f279efe1f2613b4a5d207fa0de6a83812e02c9eb/src/renderer/src/components/WorkspaceView.tsx#L132) · [CLI 计量](https://github.com/wzj1122/pirten-orchestrator/blob/f279efe1f2613b4a5d207fa0de6a83812e02c9eb/src/main/adapters/codex-adapter.ts#L148)

`execution` 返回最多最近 16 个不同编辑路径和 8 份命令记录，保留 `totalFiles`、`totalChecks`。按任务 ID 与当前修订过滤，完成项在完成记录处截止。普通角色接收作者 `result` 和 `evidence`，独立复核接收任务约定及后台实际执行记录。小预算优先精简作者说明与答复，约定本身放不下时提示所需预算。桌面展开选择保存在本机，窄屏点击报告关闭抽屉，刷新后焦点仍定位同一任务详情或报告。

**实际验证**

所有产生文件的测试和构建在项目根目录、同一 PowerShell 里先执行 `. .\scripts\project-env.ps1`。环境为 Windows、Node.js 26.13.1、npm 11.20.0、Electron 44.9.3。

- 首次专项复现 3/3 失败，显示未修订任务描述缺失、任务记录未关联及长任务证据中断。修复后相同专项 3/3 通过。`node --test --test-concurrency=1 test/plan.test.mjs test/context.test.mjs test/quality-review.test.mjs` 当次 37/37 通过。随后新增两项小预算回归 2/2 通过。完整 `npm.cmd test` 117/117 通过，0 跳过。54 个 JS 模块语法检查通过。[问题复现](artifacts/orchestrator-before.log) · [任务专项](artifacts/orchestrator-tasks.log) · [37 项专项](artifacts/orchestrator-special.log) · [小预算](artifacts/orchestrator-context.log) · [完整回归](artifacts/orchestrator-full.log)
- `node scratch/orchestrator-case.mjs` 使用本机固定模型答复、真实 CLI、Git、读写和 Node 命令。目标 `857c9c82-f52c-45bd-855f-afa4ba677bc6` 完成 18 轮、10 段、两项任务。第一项先以验收复现 `2500 !== 3000`，局部把单价改为 1500 分，工具通过。第二项由 CLI 修订至 1，8 轮实际读与检索后补零数量、大数量及超额用例。汇总与复核仍收到第一项超出最近 8 步的失败/成功报告及两项完整要求。5 份真实报告退出码依次为 1、0、0、0、0，`finish` 完成。独立验算 12 组、36 项通过，原项目干净。首版脚本末尾可选链位置错误已修正，完整重跑成功，首版记录与样例保留。[源码演练](artifacts/orchestrator-case-dev.json) · [日志](artifacts/orchestrator-case-dev.log)

**验证范围**

`npm.cmd run test:desktop` 开发版完整 Electron 回归通过，53 次本机模拟请求。其中新增正常新对话的多任务流程，先失败、局部修复、工具通过、补充回归、汇总、独立复核与 `finish`。任务面板按 ID 打开失败和成功报告，完整要求、刷新、重开、键盘焦点和 390px 抽屉跳转均通过。首版测试脚本用了桌面未提供的状态调用，改为正常 `window.agent.state(id)` 后完整重跑。另修正了任务摘要/报告焦点定位，以及任务记录省略与空规则片段的展示。[首次桌面](artifacts/orchestrator-desktop.log) · [开发版通过](artifacts/orchestrator-desktop-final.log) · [任务记录](artifacts/desktop-0.3.4/task-evidence.png) · [窄屏](artifacts/desktop-0.3.4/task-evidence-narrow.png) · [窄屏报告](artifacts/desktop-0.3.4/task-evidence-report-narrow.png)

- `npm.cmd run dist:win` 生成 Windows 0.3.4 便携版、源码包和 SHA-256 文件。解压副本逐项核对 2,057 个文件，版本为 0.3.4。`node scripts/check-desktop.mjs '<解压目录>\Xucheng Agent.exe'` 完整回归通过，53 次本机模拟请求，覆盖新任务记录、上下文、失败/成功报告、窄屏与重开。本机 `ui-design-toolkit` 记录一次交互和验证成功。[打包](artifacts/orchestrator-build.log) · [解压文件比对](artifacts/orchestrator-copy.json) · [Windows 桌面回归](artifacts/orchestrator-win-desktop.log)
- `node scratch/orchestrator-case.mjs '<解压目录>'` 在包内运行时和 CLI 再做 18 轮、10 段的编码演练。目标 `d3228c41-3092-4deb-8702-68b3ea99949d` 完成，两项任务的完整要求、修订和早期报告传递通过。五份真实报告退出码为 1、0、0、0、0，独立验算 12 组、36 项通过。`node scratch/orchestrator-view.mjs '<解压目录>'` 用解压版重开，逐条核对回复、任务及命令输出，6 张截图包含宽屏和 390px。两端回看均在关窗后重连后台，存档及五份报告逐字节一致，新增请求 0。[Windows 演练](artifacts/orchestrator-case-win.json) · [源码回看](artifacts/orchestrator-view-dev.json) · [Windows 回看](artifacts/orchestrator-view-win.json) · [任务与证据](artifacts/orchestrator-views/win-plan.png) · [当轮上下文](artifacts/orchestrator-views/win-task-context.png) · [窄屏](artifacts/orchestrator-views/win-drawer-mobile.png)
- 包内 `GoalStore` 只读加载 0.2.8 至 0.3.3 六个历史示例目录、八个目标，核对格式 3、5、6、7 的目标、任务约定、执行记录和原存档字节。`& .\scratch\check-orchestrator-start.ps1` 实际启动 [18 轮任务回看](artifacts/Open-Orchestrator-0.3.4.cmd)，确认 0.3.4 窗口、包内后台及 18 轮 10 段，关闭窗口后后台可连接，存档一致，随后停止本次后台。回看入口使用当前 `scratch/orchestrator-case` 中的本机模拟记录。[历史兼容](artifacts/orchestrator-legacy.json) · [启动验证](artifacts/orchestrator-launch.json)
- 完成校验后，逐文件比较解压副本和便携目录，核对活动进程、链接和 Git，标记 `scratch/portable-check-0.3.4_可删除+2026-12-30`。本次仅标记该副本，演练工程、工作树与记录保留。最终 `HANDOFF.md` 同步到便携目录及两个 ZIP 后，`& .\artifacts\verify-0.3.4.ps1` 可复查 2,057 个便携文件、52 个产品源码/说明文件和 79 个源码包文件、版本、许可、SHA-256。当前 Windows 便携版为未签名预览包。[标记核对](artifacts/orchestrator-cleanup.json) · [同步前校验](artifacts/orchestrator-release-before.json) · [交付校验](artifacts/orchestrator-release.json) · [摘要文件](artifacts/Xucheng-Agent-0.3.4-win-x64-SHA256SUMS.txt)


本次模型回答和复核结论由本机脚本提供，编码工具、命令、工作树、换段、修订、记录与完成前复验实际运行。2026-12-30 北京时间 01:06 核对本机 Magpie 的 `xingchiapi-测试` 与 `api.xingchiapi.com` 匹配，供应商暴露模型数为 0，指定模型 `xingchiapi/gpt-6.3-astra` 未列出。真实上游模型本轮调用 0 次，在线模型自主规划、发现反例与长期编码质量仍待指定线路恢复后实测。[供应商状态](artifacts/orchestrator-provider-final.json)

### 0.3.3 交付前复核和跨段反例修复（2026-12-29）

从 `main` 的 `56f438a` 接续。Windows、Node.js 26.13.1、npm 11.20.0、Git 2.56.0.windows.4、Electron 44.9.3。以下命令先在项目根目录、同一 PowerShell 中执行 `. .\scripts\project-env.ps1`。示例、脚本、报告都在本机。便携版与源码包的生成和验收见本节末尾。

**本轮实施**

- 编程交付或规划汇总后首先运行用户设置的验收。通过才另起只读复核会话。起始输入含目标、补充要求、约定、工作树、验收和最近的工具报告，剔除实现者的答复、总结和子任务结论。复核期间仅允许检索和读取。每次 `working` 需提出读取或检索，`done` 需给出依据、场景、预期、实际或推断、影响及有效路径。有变更时至少一个引用的变更文件在本次复核收到的差异或原文里出现。按实际发出的输入校验，支持跨段补读。
- `revise` 把反例交给新的修复会话，规划模式追加子任务。复审保留首次正常退出且退出码非零的验收 ID、输出摘要、当轮编辑和失败前新增的文件。新增后移除的文件会提示再次核对覆盖。报告可区分代码推断、失败记录和通过记录。后台拦截原样交回、将已编辑文件隐藏到忽略规则中、验收期间改变交付差异和使用过期结论。退回累计次数、连续交付失败各受重试设置约束。
- 已开始的写入或命令先记录结果。直接复核和修复中更新要求会重新处理，旧决定失效。实际发出却被新要求替代的请求有对应的会话记录。中断核对沿用已保存的报告和编辑清单。`pass` 后进入 `review`，用户仍需审查、选择应用文件及确认完成。选择单个文件也核对完整工作树差异。`finish` 复验通过且差异一致才进入 `completed`。

**自动换段和编码工具**

- `node scratch/quality-100.mjs` 通过真实源码 CLI 提交 `--quality-review`，沿用默认每段 100 轮和 244,000 token。目标 `b4a5a643-bec7-4ec2-9ac2-31fcb5c367ee`。本机模拟 Chat Completions，后台与端点按轮核对到 104 次请求、104 次答复、3 段，分别为 100、2、2 轮。检索 142,763 字节的账单文件 99 页，核对 1,980 笔。第 100 轮准备交接，示例 `build.mjs` 实际报 `ledger.mjs:1:25 FEE001`，退出 2。第 101 轮由轮数触发新会话，携带此前小计、诊断、失败报告和首行，局部修正并重新构建成功。第 102 轮验收通过。第 103 轮开始独立复核，收到构建和验收记录，定位两个使用点。第 104 轮拿到结算公式和两个程序，复核后确认完成，四次命令退出码为 2、0、0、0。413,820 分加 120 分得 413,940 分。[报告](artifacts/quality-100.json) · [日志](artifacts/quality-100.log)
- `node scratch/quality-guard.mjs` 在进程内用合成输入检验复核本身的 100 轮守护及提前触发上下文守护。复核第 101 轮收到第 100 轮要求读的文件，仍可核实第 2 轮读到的源码。删除对应证据即拒绝。另一次模拟上报 244,000 token 后换段，保留反例、失败记录、通过记录及用户补充。[守护专项](artifacts/quality-guard.json)
- `node scratch/quality-native.mjs --final` 使用真实 Codex CLI 0.180.0、目标 `565f546d-4bb0-4fa1-a817-6edf084db0d4`。测试进程的模块钩子仅将 Magpie 账户分派替换为指向本机固定 Responses SSE 的 `codexTurn`。真实后台和客户端回执与请求逐一对照，9 个不同原生轮次、5 条原生线程，每段 2、2、1、2、2 轮。5 轮复核输入均避开实现者结论，复核换段仍能接续。真实 Node 验收先通过，再因补测出现 `700 !== 900`，修复后验收通过。重启后台恢复 `review` 后，`finish` 复验通过。[原生线程报告](artifacts/quality-native-final.json) · [日志](artifacts/quality-native-final.log)

**上版真实模型代码的精度反例**

`node scratch/quality-case.mjs` 使用上版留存的真实模型首版改动和隔离工程。模型答复与修复步骤由本机脚本模拟。脚本独立运行验算器，根据首个实际偏差构造反例和回归断言，再根据重新验算结果决定是否通过。Git、命令、编译、测试、局部补丁、后台、CLI 实际运行。源码动态演练目标 `133549af-e1a2-43d6-95c1-93b2cb249215`。每段 2 轮，12 轮分 6 段。[报告](artifacts/quality-case-dynamic.json) · [日志](artifacts/quality-case-dynamic.log)

| 会话 | 实际结果 |
| --- | --- |
| 第 1、2 段，1 至 4 轮 | 离线按锁安装，用 TypeScript 5.9.3 实际复现 `TS2322`。修复构建和常规计费，原有 4 项和常规 12 组通过。 |
| 第 3 段，5 至 6 轮 | 初验已经通过。复核输入定位 `src/checkout.ts:6`、`src/quote.ts:6`。独立遍历 6,106 组精度边界，511 组出错，同仓 3 种重排中 2 种出错。首例少收 200 分，退回修复。 |
| 第 4 段，7 至 8 轮 | 交接反例，新增 `tests/precision.test.mjs`，`npm test` 实际退出 1。 |
| 第 5 段，9 至 10 轮 | 新会话收到同一份失败报告和文件摘要。对 `src/shipping.ts` 做 6 处局部替换，用 BigInt 处理整数中间结果。构建和验收通过。 |
| 第 6 段，11 至 12 轮 | 独立复审收到原反例、补测失败记录及新的通过报告，再次验算。6,106 组精度边界和 3 种重排偏差均为 0，11,571 组常规订单、46,285 项断言通过。示例运费修正为 4,000,000,000,000,400 分。完成前复验通过。 |

`node scratch/quality-view.mjs` 用开发版回看，核对 5 份交接，复审卡可按 ID 分别打开失败与通过记录。检查 16 幅截图和窄屏溢出，关闭客户端后后台仍可读，目标存档与 8 份报告逐字节一致。[回看记录](artifacts/quality-view-dev.json)

**回归与交付**

- 先复现交接压缩时超过预算、读文件重置交付次数、用户新要求与旧反例冲突、补测和运行分开时丢失新增用例路径。修复后 `npm.cmd test` 113/113 通过，0 跳过。进一步核对历史报告与当轮退出码，`node --test --test-concurrency=1 --test-name-pattern='初验漏过|先于检查点|暂停复核后|复核途中新增|验收历史兼容|中断复验拒收|暂停期间缺失' test/quality-review.test.mjs test/check-history.test.mjs` 7/7 通过。54 个 JS 模块通过 `node --check`。[压缩复现](artifacts/quality-context-before.log) · [边界复现](artifacts/quality-bounds-before.log) · [完整回归](artifacts/quality-full.log) · [报告与恢复](artifacts/quality-evidence-final.log)
- `npm.cmd run test:desktop` 真实开发版 Electron 桌面通过，44 次本机模拟请求。检查默认开关、按目录选择、复核两次、修复、反例、跨文件引用、开关窗口、分别打开失败和成功输出及窄屏显示。[开发版回归](artifacts/quality-desktop-final.log)
- `npm.cmd run dist:win` 后解压到 `scratch/portable-check-0.3.3`，逐文件核对 2,057 个文件，EXE 版本为 0.3.3。以下 `<解压目录>` 指该目录下的 `Xucheng-Agent-0.3.3-win-x64`。`node scripts/check-desktop.mjs '<解压目录>\Xucheng Agent.exe'` 完整桌面回归通过，44 次本机模拟请求，含按 ID 打开首次失败与当前通过记录、重开窗口和窄屏。通过 `ui-design-toolkit` 记录本机交互及验证结果一次。[打包记录](artifacts/quality-build.log) · [解压时逐文件比对](artifacts/quality-copy.json) · [便携版回归](artifacts/quality-win-desktop.log)
- `node scratch/quality-case.mjs '<解压目录>'` 在包内运行时和 CLI 重跑上述精度反例，目标 `5a05356d-4933-49c7-8fda-a1369e2ffbe7` 进入 `completed`。两端核对 12 次模型请求，6 段各 2 轮。8 份命令退出码依次为 0、1、0、0、1、0、0、0。复审前和完成后两次独立验算均重现上述修复结果，原仓库干净。`node scratch/quality-view.mjs '<解压目录>'` 用解压版 Electron 重开该目标，检查 12 轮、5 次交接及 8 份报告。[完整报告](artifacts/quality-case-win.json) · [执行日志](artifacts/quality-case-win.log) · [窗口回看](artifacts/quality-view-win.json) · [反例](artifacts/quality-views/win-revise.png) · [接力修复](artifacts/quality-views/win-repair.png) · [复审](artifacts/quality-views/win-pass.png) · [失败输出](artifacts/quality-views/win-red.png) · [修复通过](artifacts/quality-views/win-green.png)
- `node scratch/quality-100-view.mjs '<解压目录>'` 用解压版核对源码版产生的 104 轮和 4 份命令历史。两组回看均在关闭客户端后重连后台，存档及报告逐字节一致。另用新版包内 `GoalStore` 只读加载、查询和列举 0.2.8 至 0.3.2 的五个历史样例目录，格式 3、5、6 的七个目标和检查点保留原来的执行设置。[104 轮窗口回看](artifacts/quality-100-view.json) · [第 100 轮交接](artifacts/quality-views/win-100.png) · [独立复核](artifacts/quality-views/win-100-review.png) · [旧版读取](artifacts/quality-legacy.json)
- 本机 [104 轮回看](artifacts/Open-100-0.3.3.cmd) 与 [12 轮反例修复回看](artifacts/Open-Quality-0.3.3.cmd) 依赖当前 `artifacts` 和 `scratch` 示例目录，用于查看历史，配套模拟服务均已结束。`& .\scratch\check-quality-start.ps1 -Example 100`、`& .\scratch\check-quality-start.ps1 -Example Quality` 均实际打开对应 0.3.3 窗口，关窗后台仍可连接，存档摘要一致，验证结束后各自停止。[100 轮入口](artifacts/quality-launch-100.json) · [精度入口](artifacts/quality-launch-Quality.json)
- Windows 便携预览版未签名。便携目录和两份 ZIP 随最终 `HANDOFF.md` 同步后，`& .\artifacts\verify-0.3.3.ps1` 可核对便携版 2,057 个文件、其中工作区的 52 个文件，以及源码包 79 个文件、版本、许可和 SHA-256。解压测试时和同步文档后的校验值分别保存在两份报告中。已核对进程、活动引用、Git 和文件摘要，仅对该次解压测试副本标记 `scratch/portable-check-0.3.3_可删除+2026-12-29`。演练工作树、存档和报告用于复查。[同步前](artifacts/quality-release-before.json) · [交付校验](artifacts/quality-release.json) · [SHA-256](artifacts/Xucheng-Agent-0.3.3-win-x64-SHA256SUMS.txt)

**真实模型与待验证范围**

2026-12-29 北京时间 17:56 再次核对，Magpie 正常运行，指定的“xingchiapi-测试”与 `api.xingchiapi.com` 匹配。当前该供应商暴露模型数为 0，`xingchiapi/gpt-6.3-astra` 仍未列出。本轮真实上游模型调用 0 次。自动换段、诊断、工具和验收链路已在以上场景验证。在线模型自主发现反例、同一模型独立复核的实际漏检率、真实服务连续 100 轮和自然触发 244k 上下文仍待测试。引用检索仅提供候选位置，复杂跨语言项目待验证。[供应商核对](artifacts/quality-provider-final.json)

### 0.3.2 编程工具与跨段重构（2026-12-29）

从 `main` 的 `c466a70` 接续，Windows、Node.js 26.13.1、npm 11.20.0、Git 2.56.0.windows.4、Electron 44.9.3。以下本机命令均先在同一个 PowerShell 中执行 `. .\scripts\project-env.ps1`。示例、脚本和报告在本机相对路径，发布包仅带产品、源码和相应说明。

**命令、权限和故障复现**

- 用例先复现缺少工具入口、超预算交接、同轮命令生成文件导致检索过期、暂停工具漏计已答复轮次和已保存报告退出码可被改写等问题。新实现核对当前权限和命令参数，撤权后可按原记录查阅报告。检索在命令后执行，局部替换与分段读取保留整文件摘要，写前核对，交接因预算缩减命中条数时按实际位置翻页。工具成功后整体验收仍会独立运行，规划汇总验收失败的用例确实停在待修复状态。[边界修复前](artifacts/engineering-edges-before.log) · [上下文修复前](artifacts/engineering-context-before.log) · [上下文复测](artifacts/engineering-context.log) · [14 项工具与文件专项](artifacts/engineering-special.log)
- 缺少 `package.json` 时复现 npm 误向上执行父项目脚本，带 `--silent` 的写法也复现。后台设置默认的工作树 `--prefix`，预置安装还检查依赖路径、已跟踪文件和忽略规则。实际子进程通过了嵌套项目、缺失清单、按锁安装、跳过生命周期脚本和依赖目录保护。TypeScript 5.9.3 在中英文、彩色和普通输出下都识别到 `TS2322` 的行列。Clang、GCC、MSVC、esbuild 用输出格式样例验证解析。[父项目复现](artifacts/engineering-npm-before.log) · [选项前置复现](artifacts/engineering-npm-nested-before.log) · [复测](artifacts/engineering-npm-nested.log) · [编译器实测](artifacts/compiler-diagnostics-tool-tsc.log)

**按默认 100 轮接力编程**

运行 `node scratch/engineering-100.mjs`。本机 Chat Completions 模拟答复，CLI、后台、工作树、检索、补丁和 Node 命令真实运行。目标 `7b745ade-3864-4bc4-9ef1-12e069216d30` 使用默认 100 轮和 244,000 token。前 99 轮从 142,763 字节的源文件逐页核对 1,980 笔订单。第 100 轮提示准备交接，估算 147,828 token，示例 `node build.mjs` 实际输出 `ledger.mjs:1:25 FEE001` 并退出 2。第 101 轮因轮数上限更换会话，携带上一段 100 个答复、100 次派发的计数、合计、失败报告、源码首行和摘要。该轮局部替换后重跑成功，第 102 轮验收及 `finish` 复验均退出 0，413,820 分加 120 分得 413,940 分。首次模拟器在第 101 轮匹配旧提示文案失败，更新断言后完整补跑通过。[100 轮专项](artifacts/engineering-100.json) · [通过日志](artifacts/engineering-100.log) · [首次模拟器](artifacts/engineering-100-prompt-before.log)

**真实模型与 TypeScript**

只使用本机 Magpie 0.1.7899 的“xingchiapi-测试”、`api.xingchiapi.com`、`xingchiapi/gpt-6.3-astra`，请求通过单模型临时网关密钥。`scratch/engineering-032/project` 以 `ce719281` 为起点，共 1,063 个文件，含 1,050 个目录样本，两个实际业务入口排第 1,056 和 1,058 位。测试依赖使用锁定的本地 TypeScript 5.9.3 包（Apache-2.0），样例内有许可，版本及摘要见 [清单](scratch/engineering-032/manifest.json)。基线编译报 `TS2322`，单独修复格式化后原测试报告 1,800 分与期望 1,400 分不符。[基线](scratch/engineering-032/baseline.json)

`node scratch/engineering-live.mjs` 从开发版 Electron 首问提交目标 `91857359-2b78-448e-98b8-794674410e6b`，每段 2 轮、244,000 token。首轮后关窗，后台 PID 32088 继续完成余下 5 轮。Magpie 记录 6 个成功请求、3 个不同的原生线程，每段一次新建和一次续接，6 份回执逐条匹配，估算 0.621019 美元。工具与验收运行于同一个目标工作树。

| 会话与轮次 | 实际结果 |
| --- | --- |
| 第 1 段，1 至 2 轮 | `npm ci --ignore-scripts --no-audit --no-fund` 成功。搜索定位两个入口和测试。`npm run build` 退出 1，记录 `src/checkout.ts:5:9 TS2322`。 |
| 第 2 段，3 至 4 轮 | 首轮接到错误诊断，查阅入口、类型、约定和测试。新增 `src/shipping.ts` 和独立测试，对原有两个入口分别做两处局部替换，保留签名和注释。再次构建退出 0。 |
| 第 3 段，5 至 6 轮 | 首轮拿到四个文件名和成功构建报告，`npm test` 初验及交付时自动验收成功。随后重启开发版，桌面“确认完成”复验通过，状态为 `completed`。 |

复核了模型答复与源码、构建及验收输出。原 4 项与新增 12 组用例都通过。`node scratch/engineering-audit.mjs <工作树>` 另核对 11,571 组常规订单、46,285 项断言，示例运费 1,400 分，应付 6,400 分。`node scratch/precision-audit.mjs <工作树>` 进一步放宽中间重量范围，使输入和最终结果安全、累计重量可超出安全整数，首次 6,106 组内 511 组有偏差。同仓两件各 5,000,000,000,000,000 克再加 1 克，首版精度丢失导致少收 200 分。[真实轮次](artifacts/engineering-live.json) · [关窗后进度](artifacts/engineering-live.log) · [网关](artifacts/engineering-gateway.json) · [完成复验](artifacts/engineering-dev-finish.json) · [常规验算](artifacts/engineering-audit.json) · [扩展边界初测](artifacts/engineering-precision-before.json)

**解压版追问与当前阻塞**

从 Windows ZIP 实际解压的 `Xucheng Agent.exe` 打开已经完成的同一目标，追加一次大整数精度追问。后台保存追问，第 4 段开始后关窗，仍由原进程推进。该段 4 次请求实际返回 404、502、404、404。502 后后台自动重试，404 时停止，由测试脚本按原目标 `resume` 两次。12 月 29 日北京时间 14:53 再次查询该测试供应商，Magpie 仍选中 `gpt-6.3-astra`，服务端目录已缺少该型号，可用数为 0。当前 `blocked`，一条追问待继续。程序发起的 10 次请求和对应线程已与 Magpie 逐条核对，分段请求 2、2、2、4，实际答复 2、2、2、0，合计估算 0.621019 美元，其他路由和残留本程序临时密钥均为 0。[追问](artifacts/engineering-follow.log) · [恢复及 502](artifacts/engineering-follow-resume.log) · [再次恢复](artifacts/engineering-follow-recheck.log) · [路由核对](artifacts/engineering-gateway-held.json) · [供应商状态](artifacts/engineering-provider-final.json)

解压版重开时，前六轮检查点、四份文件内容、已有授权、两条最近报告和六份历史记录均与完成时对应。工具入口可打开当次输出和行列，失败的追问仍在第 4 段，界面可继续。真实模型首版仍有上文的精度缺陷。[核对记录](artifacts/engineering-reopen.json) · [交接](artifacts/engineering-views/win-carry.png) · [诊断](artifacts/engineering-views/win-diagnostics.png) · [待继续](artifacts/engineering-views/win-provider-unavailable.png)

在 `scratch/precision-check/run-ROLRVN/project` 另建小型对照仓库。`node scratch/precision-check.mjs <解压版目录>` 使用 0.3.2 解压版 CLI、本机固定模拟答复、真实 Git、离线 npm 和 TypeScript。基线取自首版模型生成的四个文件。4 轮分两段，先安装，第二轮新增回归用例后 `npm test` 退出 1，第三轮收到失败报告与文件摘要，通过 6 处局部替换将共享函数的中间计算改用 BigInt，构建、第四轮验收和完成前复验均退出 0。独立检查的 6,106 组精度边界、3 组同仓重排、11,571 组常规订单全部通过。本次核对的 3 种排列首版有 2 种出错。对照修复保存在独立工作树，原真实目标保留首版和追问。[首版扩展验算](artifacts/engineering-precision-review.json) · [本机对照](artifacts/engineering-local-precision.json) · [运行日志](artifacts/engineering-local-precision.log) · [对照源码](scratch/precision-check/run-ROLRVN/project/worktrees/ecbf81f1-0de9-4f89-a5db-728ccecda995/src/shipping.ts)

**回归与交付**

开发版 `npm.cmd run test:desktop` 通过。Electron、后台、Git、文件与命令实际执行，39 次模型调用由本机模拟端点提供回复。验证项目切换和草稿隔离、工具失败后接力、区分工具与验收、撤权后查看历史、CLI 与桌面并发改授权、窄窗和旧记录。实测界面覆盖命令报告、内联编译错误、局部补丁、交接与确认完成。[开发版回归](artifacts/engineering-desktop-final.log) · [首问授权](artifacts/engineering-views/dev-permissions.png) · [局部替换](artifacts/engineering-views/dev-edits.png) · [完成](artifacts/engineering-views/dev-done.png)

- 最终 `npm.cmd test` 93/93 通过，0 跳过。真实 Codex CLI 连接本机模拟 Responses 端点的线程新建、续接、缺失和错位恢复均通过。50 个 JS 模块通过 `node --check`。`node scripts/check-desktop.mjs '<解压目录>\Xucheng Agent.exe'` 完整窗口回归也通过，39 次本机模拟请求。`ui-design-toolkit` 已在本机记录一次交互和验证结果。[后台与测试](artifacts/engineering-tests-final.log) · [Windows 解压版](artifacts/engineering-win-desktop.log)
- Windows 解压版实际打开 102 轮样例，界面显示来源段 100 / 100 轮及 100 次请求，失败报告含 `ledger.mjs:1:25`。第 101 轮按第 1 行局部替换，4 个命令报告入口、窄屏和关窗重连均通过。两个本机入口均已启动核对，关窗后再次连接同一后台，目标文件字节一致，测试结束后停止了示例后台。[100 轮入口](artifacts/Open-100-0.3.2.cmd) · [真实模型入口](artifacts/Open-Shipping-0.3.2.cmd) · [第 100 至 101 轮](artifacts/engineering-views/win-100.png) · [完成前复验](artifacts/engineering-views/win-100-done.png) · [窗口记录](artifacts/engineering-100-view.log) · [启动检查](artifacts/engineering-launch-100.json) · [真实样例启动](artifacts/engineering-launch-Shipping.json)
- `npm.cmd run dist:win` 生成未签名 Windows 预览版和源码 ZIP。`.\artifacts\verify-0.3.2.ps1` 核对 2,055 个便携文件、其中 50 个应用文件，以及 75 个源码文件。测试副本全量解压逐文件 SHA-256 一致。最终运行 `-SyncHandoff` 时只同步交接文档和对应校验值，再核对归档。解压副本在核对无使用进程、独有文件和 Git 引用后标记为 `scratch/portable-check-0.3.2_可删除+2026-12-29`。本次保留真实任务、长会话、对照项目、相应 Git 工作树和本机报告。[构建](artifacts/engineering-build.log) · [解压比对](artifacts/engineering-portable-copy.json) · [最终核验](artifacts/engineering-release.json) · [校验清单](artifacts/Xucheng-Agent-0.3.2-win-x64-SHA256SUMS.txt)
- 真实服务连续 100 轮、自然跑满 244k、真实限流恢复、远程多包安装及大型生产仓库的端到端效率仍待验证。当前的 1,063 文件样例验证了清单外检索，较大单文件的读取、翻页和修改由本机模拟模型驱动。工具以当前 Windows 用户权限运行，只对可信项目授权。

### 0.3.1 轮数实测与编程交接（2026-12-29）

从 0.3.0 提交 `a848ba7` 接续。参考 `magpie-handoff` 0.8.3 对请求尝试和成功响应的区分、接近上限时准备摘要、接手前核对现场以及从首个未完成操作继续的做法。其 78 次请求和 180,000 输入 token 是特定供应商的预警值。续程保留按答复轮数和上下文进行换段的用户设置，直接使用本项目后台、磁盘存档和 Codex App Server。参考版本 [README](https://github.com/yunhanhai/magpie-handoff/blob/ad040a7bc75fc3f80379a29a9d6e4c63f882abf7/README.md) · [交接格式](https://github.com/yunhanhai/magpie-handoff/blob/ad040a7bc75fc3f80379a29a9d6e4c63f882abf7/plugins/pirten-handoff/skills/magpie-handoff/SKILL.md) · [计数与余量逻辑](https://github.com/yunhanhai/magpie-handoff/blob/ad040a7bc75fc3f80379a29a9d6e4c63f882abf7/plugins/pirten-handoff/skills/magpie-handoff/scripts/relay.py)

**本机模拟服务与真实客户端。** `npm.cmd test` 74/74 通过。`npm.cmd run test:desktop` 完整 Electron 流程通过，使用 37 次本机模拟模型请求。包括两轮边界完成即停、追问时换段、旧存档、429 按时重试、暂停重启、强杀核对、守护调整、代码搜索、失败后跨段修复、工作树变化、键盘展开交接和历史回看。[后台](artifacts/turn-full.log) · [桌面](artifacts/turn-desktop-dev.log) · [轮次专项修复前](artifacts/turn-guard-before.log) · [专项复测](artifacts/turn-guard-trial.log)

- 0.3.0 的 4 次测试请求在 Codex 端得到 4 个不同线程。改用 `thread/start` 和 `thread/resume` 后，本机模拟端点收到两组各 2 轮的真实 Codex CLI 请求。故意提供错位或缺失的回执时恢复已确认历史，一次调用仅提交一次。`test/native-turn.test.mjs` 使用已安装的 Windows Codex CLI 和隔离数据目录，在缺少 CLI 的机器上跳过此项。[原行为](artifacts/turn-codex-before.log) · [改后](artifacts/turn-codex-recover.log)
- 默认 100 轮专项使用真实 Codex CLI 0.180.0，模型响应由本机 HTTP 生成。沿用 `GoalStore`、`beginTurn`、`codexTurn`、`completeTurn`，在第 52 和第 100 轮从磁盘重读目标。第 100 轮携带准备提示，第 101 轮请求头换成新线程、输入只含本轮交接，保留先前 100 项合计 300 元。第 102 轮复用第二线程完成。模拟端点记录 102 个原生轮次、2 个不同线程。[日志](artifacts/turn-100-verified.log) · [请求头及轮次](artifacts/turn-100-native.json)
- 正常 CLI 与后台另跑 212 轮的模拟规划目标及 40 轮直接对话。第 100 轮子任务数 0，第 101 轮才完成规划。子任务执行 101、7、2 轮，主会话汇总 1 轮。模拟上报 244,000 token 后按同一子任务 ID 换段，最大本地输入估算 76,609 token。[记录](artifacts/turn-212.log)
- 搜索用例验证未跟踪文件、忽略规则、二进制、超大文件、单行原文与结果上限。复现 20 条长片段超过 384 token 后优先保留命中位置。384 预算可保留全部 20 条位置，160 预算保留前若干位置，同时保留必要文件和失败输出。[最初超限](artifacts/turn-search-before.log) · [复测](artifacts/turn-search-final.log)

**真实模型订单结算。** 只用本机 Magpie“xingchiapi-测试”，核对 `api.xingchiapi.com` 和 `xingchiapi/gpt-6.3-astra`，新建隔离示例 `scratch/turn-orders-031`。目标 `f8a23508-7d4a-441a-973e-0993ab3fd1be` 设置每段 2 轮、244,000 token。代码在示例的独立工作树，验收命令为 `node --permission --allow-fs-read=. check.mjs`。

| 直接编程 | 实际观察 |
| --- | --- |
| 第 1 段 | 按 `splitCoupon` 搜索，得到 6 处命中，定位定义、调用和测试。第 2 轮请求读取规则、代码和测试。 |
| 第 2 段 | 接收实际文件和上段进度，先在原实现复现失败，命令退出 1。三件商品各 100 分，2 分券错误分成了 3 分。第 4 轮读取报告，用 BigInt 和精确余数修复 `src/coupon.mjs`，新增独立测试。命令退出 0。 |
| 第 3 段 | 收到修改路径和实际验收。第二次请求遇到真实 HTTP 502，原生末轮与已提交结果不一致。后台重建同段上下文继续核对，模型答复第 6 轮完成，命令再次退出 0。没有再写文件。 |

初次检查脚本强制每段均只有一个原生线程，在 502 恢复处分支断言失败。逐条核对网关和检查点后补测，确认 3 段各 2 轮，派发次数为 2、2、3。6 次成功与 1 次 502，4 个原生线程，成功回执逐个匹配。唯一的两处文件写入在第 4 轮。网关估算 0.733304 美元。独立按精确余数排名复算 9,995 组订单，含 768 组大整数样例，29,985 项断言通过。桌面确认完成复验通过，退出码顺序 1、0、0、0。关窗后仍连接同一测试后台，随后已停止。[首轮及检查脚本断言](artifacts/turn-orders-dev.log) · [复核](artifacts/turn-orders-check.json) · [网关核对](artifacts/turn-gateway-first.json) · [独立验算](artifacts/turn-audit-first.json) · [复验](artifacts/turn-dev-finish.json) · [桌面交接](artifacts/turn-views/dev-edits.png)

**解压版从同一对话追问。** 重启至后台 PID 30664，在原对话追加 `refundFor`。发出追问后关闭窗口，此时仍为前 6 轮。第 4 段收到上次完成前复验 ID `cd9a4198-7aaf-4932-b629-7104d506d9bf`，文件摘要匹配。第一次请求遇到真实 502，后台退避后自动继续。第 8 轮在原工作树编辑 `src/checkout.mjs` 和 `tests/refund.test.mjs`，保持上次的实现和测试逐字节一致。第 5 段接收通过的报告，第 9 轮给出退款额 199 分。重开桌面完成复验。合计 7 份命令报告，首次复现失败后其余 6 份通过，示例原仓库干净。[启动至关窗接续](artifacts/turn-portable-follow.log) · [追问和回复](artifacts/turn-orders-followup.json) · [交接截图](artifacts/turn-views/win-follow.png) · [复验截图](artifacts/turn-views/win-done.png) · [全部报告 ID](artifacts/turn-win-finish.json)

实测 5 段共 9 轮有效答复，分布 2、2、2、2、1。网关实际 11 次，分段 2、2、3、3、1。两个 502 分别发生在第 3 段第 2 次和第 4 段第 1 次派发。包括重建在内共观察到 7 个不同的原生线程，9 份成功回执逐一与网关匹配。Magpie 计价字段合计估算 0.963444 美元，其他线路 0 次，结束后本程序临时密钥数 0。第 5 段完成后停止，剩一轮可用。底层原生线程属于续程独立数据目录，桌面在同一条目标下列出全部会话段。[路由与原生线程](artifacts/turn-gateway.json) · [各轮改动、报告、用量](artifacts/turn-orders-final.json) · [逐项检查](artifacts/turn-orders-verified.log)

**代码与回答核对。** 三件各 100 分、券额 2 分，优惠为 `[1, 1, 0]`，实付 298 分，退第一件和第三件得 199 分。模型用精确整数运算避免大额乘积精度丢失，按原顺序决定余数并列，退货复用原订单分摊并去重。独立程序用逐对比较计算分配优先级，覆盖 9,995 组订单、49,975 组退款选择和输入不变性，最终 79,960 项断言全部通过。首次的分摊检查已包含在最终检查范围内。结果仅覆盖本次订单规则与小型 JavaScript 项目。真实供应商连续 100 轮、自然跑满 244k 上下文、真实 429、大仓库工具效率和跨语言项目仍待验证。搜索、读写、运行预设命令由续程后台执行，通用终端、浏览器和 MCP 仍在工具范围之外。[独立复算](artifacts/turn-audit-refund.json) · [实测源码目录](scratch/turn-orders-031/订单结算/worktrees/f8a23508-7d4a-441a-973e-0993ab3fd1be)

**本机入口与交付。** [打开真实订单示例](artifacts/Open-Orders-0.3.1.cmd) 沿用原存档、模型和工作树，追问需要指定的 Magpie 服务。[打开 212 轮回放](artifacts/Open-Long-0.3.1.cmd) 用于阅读本机模拟记录。均已打开窗口验证，关闭后重连后台，目标存档字节一致。两个入口依赖当前 `artifacts` 和 `scratch` 位置，验证结束时已停止各自后台。[订单入口](artifacts/turn-launch-Orders.json) · [回放入口](artifacts/turn-launch-Long.json)

Windows x64 未签名便携预览包使用 Electron 44.9.3、Node 26.13.1 和 npm 11.20.0。解压后 2,053 个文件逐项匹配，源码包 70 个文件。桌面测试 37 次本机模拟请求，包含窄窗口、交接折叠与键盘操作。模拟两次 429 的间隔为 16,454 和 5,019 毫秒。解压版打开 212 轮记录约 159 毫秒，三次查找分别约 57、19 和 25 毫秒。项目的 45 个 JS 模块语法检查通过。最终用校验脚本的 `-SyncHandoff` 更新两包的交接文件并复核 SHA-256。[构建日志](artifacts/turn-build.log) · [解压校验](artifacts/turn-test-copy.json) · [解压版桌面](artifacts/turn-desktop-win.log) · [212 轮回放](artifacts/turn-212-win.log) · [第 100 轮交接](artifacts/turn-views/long-main.png) · [包校验](artifacts/turn-release-verification.json)

```powershell
. .\scripts\project-env.ps1
npm.cmd test
npm.cmd run test:desktop
# 第一次生成发布目录时执行 npm.cmd run dist:win
node .\scripts\check-desktop.mjs '.\artifacts\Xucheng-Agent-0.3.1-win-x64\Xucheng Agent.exe'
& .\artifacts\verify-0.3.1.ps1
```

已核对进程、路径引用、Git 和文件用途。给 `scratch/codex-handoff-schema`、`scratch/turn-100-native`、`scratch/turn-codex-offline` 和 `scratch/portable-check-0.3.1` 加上 `_可删除+2026-12-29` 标记。102 轮原生线程实测数据在 `scratch/turn-100-native-37288`，两个入口分别使用 `scratch/turn-orders-031` 和 `scratch/turn-long-031`，保留这些目录和对应工作树。

### 0.3.0 长会话、任务调整和本机建议（2026-12-29）

从 `e01a676` 上未提交的 0.3.0 工作区接续。上一对话的指定线路实测、项目工作树、反馈开关测试和 212 轮模拟均有本机证据。以下时间采用北京时间，日志中的 ISO 时间以相应时区为准。

**解压版重新验证真实编程。** 2026-12-29 在 `scratch/plan-stock-win-030` 重新建库存示例，目标 `79d4edd0-5c43-4a00-9b9a-6d1238320451`。只用 Magpie 0.1.7899 的“xingchiapi-测试”，核对 `api.xingchiapi.com` 和 `xingchiapi/gpt-6.3-astra`。本轮 9 次请求全部 HTTP 200，其他路线 0 次，网关估算 0.540314 美元，测试后本程序临时密钥数为 0。加上前述开发版，本版两次实测共 24 次，合计估算 1.841244 美元。[网关用量](artifacts/plan-win-magpie.json) · [过程](artifacts/plan-win-live.log) · [分段与报告](artifacts/plan-win-result.json)

- 先在原示例执行 `node --permission --allow-fs-read=. stock.test.mjs`，24 件库存预留 6 件错误得到 30，预期 18。用解压版“新对话”选择“主会话规划”，设置每段 1 轮。主会话第 1 段核对文件，第 2 段完成分工。第一项执行期间将第二项改为指定的 4 组边界断言，并在线将守护调整为 100 轮、11,000 token。[首问](artifacts/plan-030/stock-initial.png) · [改任务](artifacts/plan-030/stock-edit.png) · [调整上限](artifacts/plan-030/stock-guards.png)
- 第一项第 4 段修复 `available` 并跑命令，第 5 段收到三项断言结果。第二项第 7 段增加 `boxesToOrder` 和 4 个测试并运行，第 8 段收到 7 项结果。两项各 3 轮，通过上下文估算各换段 2 次。第 9 段的主会话收到原规划及修订后的具体要求，汇总时恢复默认守护。两次子任务检查、整体验收和完成前复验共 4 份报告均退出 0。独立验证 1,512 次通过。示例修改留在独立工作树，原仓库干净。关窗后仍可通过 CLI 连接 PID 25612，测试结束后已停止。[主会话](artifacts/plan-030/stock-main.png) · [子任务](artifacts/plan-030/stock-child.png) · [完成前复验](artifacts/plan-030/stock-done.png)

**本机查看。** [打开真实库存项目](artifacts/Open-Stock-0.3.0.cmd) 可在原工作树继续追问，发送前需保持上述 Magpie 线路可用。[打开 212 轮模拟回放](artifacts/Open-Long-0.3.0.cmd) 使用 `scratch/plan-long-030` 的两条已完成记录，模拟端点已关闭，用于查看历史。两个入口均已启动 0.3.0 实际窗口，关窗后重新连接后台，存档散列一致，并已显式停止测试后台。入口依赖本项目的 `artifacts` 和 `scratch` 相对位置。[库存启动记录](artifacts/plan-launch-Stock.json) · [回放启动记录](artifacts/plan-launch-Long.json)

**开发版真实模型。** 2026-12-28 在 `scratch/plan-stock-030` 的库存项目经 Magpie“xingchiapi-测试”验证。最初第一项已修改文件，却因无法提前运行测试停在第 9 轮。补上子任务 `working` 和 `runTest: true` 后从同一目标继续。第 10 轮执行命令，第 11 轮拿到三项结果。第二项沿用运行中修改的四个补货用例，第 13 轮修改两个文件并测试。第 15 轮主会话汇总，整体验收和完成前复验都通过。合计 11 段、15 轮、4 份报告，7 项断言和另做的 1,512 次检查通过，示例原仓库干净。Magpie 记录 15 次 HTTP 200，合计估算 1.300930 美元，测试后本程序临时密钥数为 0。保留第一次中断记录与完整目标。[最初过程](artifacts/plan-live.log) · [恢复日志](artifacts/plan-live-resume.log) · [检查点和报告](artifacts/plan-live-result.json) · [用量](artifacts/plan-magpie-usage.json)

**后台与桌面模拟回归。** Windows x64、Node 26.13.1、Electron 44.9.3。模型响应使用本机 HTTP 端点，后台、Git、命令和窗口实际执行。

| 场景 | 实际结果 |
| --- | --- |
| 交接与重试 | 复现前项长答复使必要输入估算达到 6,090 token、超过 2,400 预算导致停顿，主会话收不到两项修改说明，命令从退出 8 变为成功却被当作停滞。现在保留前项原文，必要时按摘要交接，下一轮重放实际发送的输入。修改后的要求传到汇总，重复描述下的新报告仍会落盘。专项 3/3，全量 69/69。模拟 429 后代码对话间隔 5,127 毫秒，重启和换段后沿用原工作树。[修复前](artifacts/plan-edges-before.log) · [复测](artifacts/plan-edges-after.log) · [全量](artifacts/plan-backend-final.log) |
| 100 轮与 244k 守护 | 212 轮、8 段。第 100 轮后子任务数仍为 0，第 101 轮完成规划。三个子任务分别执行 101、7、2 轮，最后汇总 1 轮。第二项第 3 轮模拟上报 244,000 token，第 4 轮沿用任务 ID 换段。最大实际输入按本地算法估算为 73,590 token。另跑普通对话 40 轮、40 段。[进程日志](artifacts/plan-long-030.log) · [主会话](artifacts/plan-030/long-main.png) · [接力](artifacts/plan-030/long-1180.png) |
| 长会话回看 | 开发版本次打开 212 轮约 140 毫秒。桌面轮询所选目标为 153,904 字节，全量历史 468,137 字节。按 Ctrl+F 查找 096 批、苏州门店和 016 号店分别约 42、14、26 毫秒。折叠后命中、跨段定位、窄窗和重开保留均通过。以上为本机单次观察。[日志](artifacts/plan-long-ui-030.log) · [局部查找](artifacts/plan-030/long-scope.png) · [守护](artifacts/plan-030/drawer-guards.png) |
| 在任务间切换 | 回放真实库存记录，原先切换范围会丢失已展开输出，从子任务跳回本段会显示全部 11 段。修复后输出仍展开，回到全部时滚动偏差 0px，跳到本项时仅显示对应段。折叠状态保留十个段号，390px 复测无横向溢出。[修复前](artifacts/plan-scope-before.log) · [复测](artifacts/plan-scope-after.log) |
| 窗口宽度和修改 | 完整桌面首测在窄窗抽屉超时。复现 24 次越过 1180px 停靠边界立即点击，10 次仍按宽屏处理。修正后同样 24 次全部打开。开发版完整桌面复测通过，共 37 次模拟请求，覆盖改当前与待执行任务、旧答复失效、查找范围、守护、重连、验收、应用和归档。[首测](artifacts/plan-desktop-dev.log) · [复现](artifacts/plan-breakpoint-before.log) · [修复后](artifacts/plan-breakpoint-after.log) · [完整复测](artifacts/plan-desktop-dev-final.log) |
| 改进建议 | `test/feedback.test.mjs` 模拟系统确认和浏览器，验证默认取消、撤销同意、拒绝附加参数、重复请求、关闭窗口、固定 URL 及标题正文。真实窗口走到预览、返回和关闭，开发版会显示本机概览。测试期间对外提交 Issue 数为 0。[开发版预览](artifacts/desktop-0.3.0/feedback-dev.png) |

**Windows x64 未签名预览包。** 解压版完整桌面回归通过，37 次本机模拟请求，模拟两次 429 间隔 16,867 和 5,024 毫秒。便携版改进建议预览隐藏本机统计。重新加载 212 轮回放约 138 毫秒，三次查找为 26、13、18 毫秒。另用原 11 段记录复测切换、报告和窄窗口。24 次缩窄并立即点击、12 次双向变宽和缩窄再按 Esc，抽屉、停靠状态及焦点均正确。[完整桌面](artifacts/plan-desktop-win.log) · [建议预览](artifacts/desktop-0.3.0/feedback-portable.png) · [长会话](artifacts/plan-long-win.log) · [查看范围](artifacts/plan-scope-win.log) · [窗口切换](artifacts/plan-breakpoint-win.log)

构建使用 Node 26.13.1、npm 11.20.0 和 Electron 44.9.3。44 个 JS 模块 `node --check` 通过。ZIP 逐项比对 2,053 个便携版文件与 69 个源码文件，并核验依赖许可、版本、排除项和 SHA-256。最后使用校验脚本的 `-SyncHandoff` 同步本记录。[构建](artifacts/plan-build-030.log) · [解压核对](artifacts/plan-test-copy.json) · [校验脚本](artifacts/verify-0.3.0.ps1) · [校验清单](artifacts/Xucheng-Agent-0.3.0-win-x64-SHA256SUMS.txt) · [结果](artifacts/plan-release-verification.json)

本机 `ui-design-toolkit` 的导航指南补充了断点切换时立即操作、延迟事件和焦点恢复。中英文抽屉检索用例修复前均无匹配，修改后命中 `navigation-state`，工具仓库 25 项回归通过。该改动仅保存在本机的技能仓库。[技能回归](artifacts/plan-ui-toolkit.log)

已检查 Git、进程、引用和文件副本。测试后给 `scratch/plan-inspect-030` 和 `scratch/portable-check-0.3.0` 追加 `_可删除+2026-12-29` 标记。两个本机示例的数据、工作树、旧版交付和报告均保留。

项目根目录下复测命令如下。

```powershell
. .\scripts\project-env.ps1
npm.cmd test
npm.cmd run test:desktop
# 首次生成 0.3.0 输出时使用 npm.cmd run dist:win
node .\scripts\check-desktop.mjs '.\artifacts\Xucheng-Agent-0.3.0-win-x64\Xucheng Agent.exe'
& .\artifacts\verify-0.3.0.ps1
```

真实模型使用小型隔离项目和调低的轮数、上下文阈值。自然耗尽 244k token、线上 429、复杂仓库、系统读屏软件及GitHub 网页登录和真实提交建议仍待验证。本机 GitHub CLI 未登录，未能从中核对仓库 Issues 开关。Git 通过系统现有凭据管理器核对远端。

### 0.2.8 接力对话阅读和报告回看（2026-12-28）

**解压版实际编程通过。** 只使用用户指定的 Magpie“xingchiapi-测试”，服务 `api.xingchiapi.com`，模型 `xingchiapi/gpt-6.3-astra`。发送前检查本机网关、供应商名、主机和单模型。Magpie 0.1.7899 记录本次 4 次请求，4 次 HTTP 200，`swapped` 和 `handed_on` 均为 false。计价字段合计 0.345696 美元，测试后该程序临时密钥数为 0。[Magpie 用量和实际服务](artifacts/reader-magpie-usage.json)

| 操作 | 实际观察 |
| --- | --- |
| 便携版从新对话提交分页修复 | 设为每会话 2 轮，命令 `node --permission --allow-fs-read=. pages.test.mjs`。原项目 21 条记录、每页 10 条得到 2 页，预期 3 页。第 1 段先读实现和测试，再将向下取整改为向上取整。首轮交付的 3 项测试、完成前复验和 65 次额外断言通过。[首问](artifacts/reader-028/pages-start.png) · [实际命令](artifacts/reader-028/pages-first.png) · [过程](artifacts/reader-live-first.log) · [检查点](artifacts/reader-live-first.json) |
| 关窗、重启后台、搜索项目并追问 | 关窗后后台 PID 保持 37556。明确停止后重启至 14316。按 Ctrl+K 输入“分页示例”及 Enter 找回目标。追问新增 `pageOffset` 和空列表、最后一页、越界页测试。第 2 段接收上段复验 ID `16a076dc-f783-4af1-8d5f-c581eb3e78fc`，在原工作树继续编辑并复验完成。项目 6 项断言和独立检查 520 次均通过。合计 2 段、4 轮、1 条追问、4 份报告。改动留在工作树，示例原仓库干净。[过程](artifacts/reader-live-second.log) · [会话、报告和检查点](artifacts/reader-live-result.json) · [第二段结果](artifacts/reader-028/pages-latest.png) |
| 跨段查找早期复验 | 查找期间新消息到达，当前项和输入焦点保留。收起首段再查找“完成前复验 · node”，首段自动展开。对话内和验收页按原始 ID 读取首段的 3 项结果。最后逐项核对对话所列 4 个验收 ID 和 CLI `checks` 列表。[命中首段](artifacts/reader-028/pages-find.png) · [跳转原报告](artifacts/reader-028/pages-previous-check.png) |

本机双击 [Open-Pages-0.2.8.cmd](artifacts/Open-Pages-0.2.8.cmd) 查看新分页示例，双击 [Open-Magpie-0.2.8.cmd](artifacts/Open-Magpie-0.2.8.cmd) 查看原购物车、运费示例。启动入口依赖本项目 `artifacts` 与 `scratch` 的相对路径。两处独立状态和 Git 工作树分别在 `scratch/reader-magpie-028/` 和 `scratch/magpie-continuity-fQX6cG/`。已核对两个入口均打开 0.2.8，分别读出 1 条和 2 条已完成对话，关窗后仍能重连到对应后台。测试结束后已显式停止测试后台。[分页入口](artifacts/reader-launcher-pages.json) · [原示例入口](artifacts/reader-launcher.json)

本机实测记录回放使用 0.2.7 两条已完成对话的副本。旧版在运费对话第 3 段追问后只显示 4 条验收。新版显示 5 条，包含第 2 段复验 `faf0cf07-8293-4779-a33c-fce3fb96d7a6`。展开后按原 ID 读到“运费门槛 3 项通过”和“应付总额 2 项通过”。查找 `Payable` 命中 5 处，760px 窗口查找 `shipping.test.mjs` 命中 10 处。核对两条原始存档的字节及辅助功能树的四个控件名称。[旧版回放](artifacts/reader-before.log) · [新版回放](artifacts/reader-ui-final.log) · [查找](artifacts/reader-028/find.png) · [历史报告](artifacts/reader-028/history.png) · [收起旧段](artifacts/reader-028/latest.png) · [窄屏侧栏](artifacts/reader-028/phone-menu.png)

从顶部展开全部时，原先第一段标题从 92px 移至 −1135px，修复后保留在 92px。展开包含相同词的命令输出时，高亮保留在原回复，序号从 1/3 更新为 2/4。两行差异之间的拼接词已排除。Esc 退出查找时保留刚选中的代码，可直接复制。[位置及匹配复现](artifacts/reader-probe-before.log) · [修复后](artifacts/reader-probe-after.log) · [选区复现](artifacts/reader-selection-before.log) · [选区复测](artifacts/reader-selection-final.log)

桌面测试前两次在补充后确认与上翻已读内容时超时。隐藏窗口专项复现 Chromium 延后派发 `close` 和 `scroll` 事件。测试驱动观测表单 `open` 属性移除后立即点“确认完成”，仅在窗口隐藏时给程序滚动补发事件。隐藏窗口 35 次补充确认、30 次上翻通过。新增的退出查找选区断言首次失败，修复后纳入桌面回归。[首次超时](artifacts/reader-desktop.log) · [上翻超时](artifacts/reader-desktop-final.log) · [表单复现](artifacts/reader-note.log) · [表单复测](artifacts/reader-note-final.log) · [滚动复测](artifacts/reader-scroll-final.log) · [选区断言](artifacts/reader-desktop-dev.log)

`npm.cmd test` 使用本机模拟模型服务，真实启动独立进程、Git 和验收命令，48/48 通过。模拟 429 后代码任务的实际间隔 5140 毫秒，暂停、重启及会话切换后沿用原工作树并完成两次真实验收。[后台日志](artifacts/reader-backend.log)

开发版和解压版完整窗口流程均通过，分别使用本机模拟服务 29 次。覆盖同名项目与草稿、搜索与状态组合、连续接力、折叠、模拟输入法组合事件、Markdown、表格与差异定位、补充后确认、中断恢复、关窗和归档。解压版另回放前述旧存档。可在项目根目录用 PowerShell 7 复测。[开发版](artifacts/reader-desktop-verified.log) · [解压版](artifacts/reader-desktop-portable.log) · [解压版回放](artifacts/reader-portable-ui.log) · [最近项目](artifacts/desktop-0.2.8/projects-recent.png) · [760px 查找错误记录](artifacts/desktop-0.2.8/session-find.png)

```powershell
. .\scripts\project-env.ps1
npm.cmd test
npm.cmd run test:desktop
# 首次创建版本目录时运行 npm.cmd run dist:win
node .\scripts\check-desktop.mjs '.\artifacts\Xucheng-Agent-0.2.8-win-x64\Xucheng Agent.exe'
& .\artifacts\verify-0.2.8.ps1
```

本机 Windows x64、Node 26.13.1、Electron 44.9.3、npm 11.20.0。36 个 JS 模块语法检查及 `git diff --check` 通过。便携包为未签名预览版。解压后逐个比对 2046 个文件，源码 ZIP 覆盖 59 个项目文件。用校验脚本的 `-SyncHandoff` 同步最后的交接记录并复核版本、许可、运行时、排除项和两份 ZIP 的 SHA-256。[构建](artifacts/reader-build.log) · [解压副本](artifacts/reader-test-copy.json) · [校验脚本](artifacts/verify-0.2.8.ps1) · [清单](artifacts/Xucheng-Agent-0.2.8-win-x64-SHA256SUMS.txt) · [校验结果](artifacts/reader-release-verification.json)

已核对进程、路径引用、Git 和副本内容，给 `scratch/read-028` 与 `scratch/portable-check-0.2.8` 加上 `_可删除+2026-12-28` 标记。分页程序的验收范围是隔离的小项目和较低的会话轮数上限。长任务自然耗尽上下文、线上真实 429、大型项目及系统读屏软件仍待实测。

### 0.2.7 真实编程、关窗续跑与会话导航（2026-12-28）

仅本次真实测试使用 Magpie 0.1.7899 与官方 Codex CLI 0.180.0。原 Chat Completions 入口在 Magpie 转换到 Responses 后上游返回 [403 client_not_allowed](artifacts/session-live.log)。改为以续程自身身份接入官方 [Codex App Server](https://developers.openai.com/codex/app-server/) 后，[连接验证](artifacts/session-codex-client.log)取得模型回答。模型外部依赖均由用户在本机安装。客户端的运行目录和配置在目标数据目录下隔离。每轮通过官方客户端提交一份由续程保存的历史和当前输入，下列会话数按续程的持久会话 ID 统计。

| 入口 | 实际结果 |
| --- | --- |
| CLI 购物车 | [首次调用](artifacts/session-live-cli.log)遇到 502 断流。补上错误分类后用 `resume` 恢复原目标。每会话 1 轮，4 轮跨 4 段。原测试得到 253，预期 750。原工作树中修好小计后重启后台，PID 35292 → 35340。追问要求增加总价和边界测试。两次自动验收、完成前复验和应用到示例原仓库后的 4 项断言通过。[检查点与验收 ID](artifacts/session-live-result.json) · [恢复记录](artifacts/session-live-resume.log) |
| 桌面运费 | “新对话”设置每会话 2 轮，运费修复请求发出后关闭桌面。后台 2304 完成 3 项验收。重启至 33648 后在原对话追加应付总额，第二段收到第一段的验收 ID 和改动。4 轮、2 段、3 份验收通过。测试驱动第一次取得旧复选框，只应用实现文件。随后通过文件视图另选测试文件，核对原仓库和工作树内容一致，集成测试 5 项通过，两处各 5 项独立断言通过。[桌面过程](artifacts/session-live-desktop.log) · [检查点与报告](artifacts/session-live-desktop.json) · [分批应用复核](artifacts/session-desktop-apply.log) |

接续验证所用的两个示例项目和持久状态在 `scratch/magpie-continuity-fQX6cG/`。其中的 `state` 由桌面保存指定的 Magpie 设置。保留原目录和独立 Git 工作树供本机复查。通过 [路由及用量](artifacts/session-magpie-usage.json) 可核对每个请求的供应商、模型、实际服务、状态和 Magpie 计价。该记录排除了密钥、账号与消息正文。测试用小型 JavaScript 仓库及明确降低的轮数上限，长会话自然耗尽、真实 429、大型项目和长期稳定性仍待实测。

[接力前的界面](artifacts/sessions-live/before.png) · [Magpie 设置](artifacts/sessions-live/settings.png) · [运费实测复验](artifacts/sessions-live/delivery-verified.png) · [独立折叠两段](artifacts/sessions-live/collapsed.png) · [窄窗口跳转](artifacts/sessions-live/compact.png)

已复现并修正首次接力出现标题使阅读行下移 46px 的问题，选区顶端从 295.375px 移到 341.375px，修复后仍为 295.375px。暂停验收、核对后继续及旧版首轮中断记录按请求 ID 与会话 ID 归位。[复现](artifacts/session-viewport-before.log) · [窗口复测](artifacts/session-viewport-final.log) · [分段修复前](artifacts/session-group-before.log) · [分段复测](artifacts/session-group-after.log) · [同名 Chat 后台错配拦截](artifacts/session-ui-initial.log)

离线复测命令如下。模型端点为本机模拟，Electron、CLI、独立后台、Git 和 Node 验收真实运行。

```powershell
. .\scripts\project-env.ps1
node --test --test-name-pattern '代码修改后追问遇到 429' test/code.test.mjs
node --test --test-name-pattern '^Magpie ' test/model.test.mjs
npm.cmd test
npm.cmd run test:desktop
# 仅在同名输出不存在时构建
npm.cmd run dist:win
node .\scripts\check-desktop.mjs '.\artifacts\Xucheng-Agent-0.2.7-win-x64\Xucheng Agent.exe'
& .\artifacts\verify-0.2.7.ps1
```

从 ZIP 解压后的客户端打开原运费目标，继续在同一输入框追问上次的边界用例和验收结果。第 3 段第 5 轮读到了上次复验 ID `faf0cf07-8293-4779-a33c-fce3fb96d7a6`。回答 49.99 元加运费后为 55.99 元，50 元时应付 50 元，正确复述两组测试的 3 / 2 项结果。核对原工作树、已应用批次、文件内容和旧检查点，自动验收和再次复验均退出 0。[接续日志](artifacts/session-live-portable.log) · [新旧会话与验收 ID](artifacts/session-portable-live.json) · [解压版第三段及复验](artifacts/sessions-live/portable-continuation.png) · [收起目录](artifacts/sessions-live/portable-folded.png)

本轮网关记录共 12 条，连接验证和两个编程项目共 10 次成功，另有前述 403 和 502。均为用户指定的服务，`swapped` 与 `handed_on` 全部为 false。Magpie 计价字段合计约 0.840432 美元，上游实际扣款以供应商账单为准。已核对测试临时密钥均已移除。使用中的本机示例入口是 [Open-Magpie-0.2.7.cmd](artifacts/Open-Magpie-0.2.7.cmd)，直接连接上述隔离的 `state` 数据目录，依赖本项目的 `artifacts` 与 `scratch` 相对位置。启动时使用本机 Magpie 和本次的单模型设置，窗口打开后可查看两条记录。[启动入口验证](artifacts/session-launcher.json)

[后台全量](artifacts/session-full-final.log) **48/48 通过**。模拟 429 要求等待 4 秒，代码任务在暂停、人工编辑和重启后实际间隔 9274 毫秒，同会话重试后收到上下文耗尽响应，再由下一会话继续。已核对工作树修改、用户追问、前次验收 ID 和输出。模拟回归显式隔离真实网关环境。[开发版](artifacts/session-desktop-final.log)和[解压版](artifacts/session-portable.log)完整窗口流程均通过，各 29 次模拟请求。新增覆盖普通入口自定轮数、单独的错误段、命令输出与草稿、键盘定位、重开及 760px 侧栏。解压版另验证两条真实记录的独立折叠、重开、390px 适配和无障碍树内的按钮名称。[检查日志](artifacts/session-ui-portable.log)

Windows x64、Node.js 26.13.1、Electron 44.9.3、Git 2.56.0.windows.4。35 个 JS 模块语法检查与 `git diff --check` 通过。[构建](artifacts/session-build.log)成功，解压副本和便携目录的 2045 个文件[逐个匹配](artifacts/session-test-copy.json)。用 [校验脚本](artifacts/verify-0.2.7.ps1) 的 `-SyncHandoff` 同步最终交接记录后，核对版本、许可、运行时、文件排除和两份 ZIP 的 [SHA-256 清单](artifacts/Xucheng-Agent-0.2.7-win-x64-SHA256SUMS.txt)。[最终比对记录](artifacts/session-release-verification.json)。代码保持工作树状态，未提交 Git 或外发。该版本是本地未签名的便携预览包。真实测试使用本机已安装的 Magpie 和 Codex，其他版本、其他模型及系统读屏软件尚未验收。

核对进程、路径、Git 引用和成果后，已为 `scratch` 下的 `magpie-continuity-eqSZDU`、`xucheng-codex-EPjcp5`、`portable-check-0.2.7` 加上 `_可删除+2026-12-28`。首个目录为初次 403 的测试现场，只有夹具初始提交，测试工作树已由 Git 解除。可打开的两个实测项目均在 `magpie-continuity-fQX6cG`，继续保留供核对。

### 0.2.6 限流等待、追问和恢复（2026-12-28）

```powershell
. .\scripts\project-env.ps1
node --test --test-name-pattern '限流等待和暂停' test/model.test.mjs
npm.cmd test
npm.cmd run test:desktop
# 仅在同名输出不存在时构建
npm.cmd run dist:win
node .\scripts\check-desktop.mjs '.\artifacts\Xucheng-Agent-0.2.6-win-x64\Xucheng Agent.exe'
& .\artifacts\verify-0.2.6.ps1
```

接手时上次 0.2.5 的构建已完成，解压验收未留下完成日志。已比对两个 ZIP 的 SHA-256、源码与便携目录和解压目录中的 2044 个文件。旧包中的交接文档早于当前工作区。Codex 会话的 HTTP 400 和更早的 429 属于开发过程中的服务错误。以下产品验证用本机模拟模型、真实 Electron 窗口、命名管道、CLI、Git 和验收命令。

[修复前的进程用例](artifacts/retry-budget-before.log)复现了明确允许额外一次重试时，第一次 429 后暂停再追问会把失败次数从 1 重置为 0。[后台全量](artifacts/retry-full.log) **44/44 通过**，包括等待时追问、暂停后再次追问、到期时按顺序传递两条消息、第二次限流后按预算停止。共请求两次。原有 3 秒等待跨重启用例实测间隔 3040 毫秒。34 个一方 JS 模块通过 `node --check`。

[旧界面](artifacts/retry-reading-before.png)上翻时只能从标题知道正在等待，实际时间与暂停按钮在视野外。[旧回归日志](artifacts/retry-desktop-before.log)。新流程从购物车的第三条答复继续，遇到 16 秒限流时上翻，核对正文选区、滚动位置及展开项，补充“按八折计算。”并切换对话。键盘暂停后关闭客户端和后台，重连同一目标，超过等待时间后仍需手动继续。第二次限流要求等待 5 秒，随后自动重试。核对三次请求的时间、目标和会话 ID、历史进度、追问顺序及回复数量。另一次带 60 秒等待头的账户配额型 429 进入“需要处理”。

[等待与阅读](artifacts/desktop-0.2.6/retry-reading.png) · [暂停重开](artifacts/desktop-0.2.6/retry-paused.png) · [窄窗口](artifacts/desktop-0.2.6/retry-narrow.png)

[0.2.5 解压版首次测试](artifacts/duplicate-portable.log)通过同名对话与冲突跳转，之后等待“补充要求阻止完成”提示超时。[针对性复现](artifacts/retry-race-before.log)在旧表单关闭事件的捕获阶段点击“确认完成”，随后表单清理使通用点击处理器丢弃了页面错误。0.2.6 按点击时是否有打开的表单来识别错误所属界面，桌面测试固定覆盖这个事件顺序。0.2.5 使用原源码包脚本[再次测试](artifacts/duplicate-portable-retest.log)时在“同名新对话验收通过”超时。

用相同的 0.2.5 源码 ZIP 及解压版重跑，[旧版完整验收](artifacts/duplicate-portable-final.log)通过，24 次模拟请求，包含[同名对话](artifacts/desktop-0.2.5-portable/duplicate-chat.png)、[冲突跳转](artifacts/desktop-0.2.5-portable/duplicate-conflict.png)、关窗续跑、归档恢复与故障核对。该版本同名对话一次等待超时的原因未能单独复现。

0.2.6 [开发版完整验收](artifacts/retry-desktop.log)通过，28 次模拟请求，实测两次限流后的请求间隔为 16826 和 5035 毫秒。随后把重试次数和时间按完整短语换行，以便在窄窗口阅读。[Windows 构建](artifacts/retry-build.log)生成便携版和源码 ZIP。[首次解压测试](artifacts/retry-portable.log)在“回到最新”后等待上翻提示超时，尚未定位该次超时的原因。同一份包和同一套脚本[完整复测](artifacts/retry-portable-final.log)通过，额外从脚本截取长对话流程，连续 30 次回到底部并马上上翻，提示均正确切换。[阅读复测](artifacts/retry-scroll-recheck.log)

解压版的 28 次模拟请求中，限流场景沿用对话 `3b1e689e-e4b0-4377-97f4-68b615df13cf`、会话 `3cdd4840-17ca-4933-a0da-734a685438f2`，后台 PID 从 15020 变为 24552。实测请求间隔 17308 和 5025 毫秒。检查了 760 × 600 和 320 × 640 CSS 像素下的暂停与等待提示，重试次数保持在同一行。开发版和解压版均验证了关闭补充表单的瞬间触发完成操作、原项目文件保护、真实命令失败后修复、归档恢复与后台强杀后的人工核对。

解压目录与便携目录的 2044 个文件[逐一匹配](artifacts/retry-test-copy.json)。交接补充完成后，用 [校验脚本](artifacts/verify-0.2.6.ps1) 的 `-SyncHandoff` 仅同步交接文档到便携目录和两个 ZIP，更新 [SHA-256 清单](artifacts/Xucheng-Agent-0.2.6-win-x64-SHA256SUMS.txt)并[复核发布文件](artifacts/retry-release-verification.json)。工作区 `git diff --check` 通过。Windows x64、Electron 44.9.3、Node 26.13.1、npm 11.20.0、Git 2.56.0.windows.4。未实测线上模型质量、费用、系统读屏软件或原生目录选择器。当前为本机未签名预览版，尚未提交 Git 或对外发布。

核对进程、引用及内容后，`scratch\` 下的 `portable-check-0.2.5`、`portable-check-0.2.6`、`retry-race-shots`、`daemon-test-fEP5mY` 和 `daemon-test-j9s8dt` 均已加后缀 `_可删除+2026-12-28`，目录仍保留。后两个是本次故障复现的隔离模拟项目，额外工作树已解除，仓库只有测试生成的初始提交。

### 0.2.5 同名代码对话、起始提交和验收记录（2026-12-23）

上轮 Codex 对话最后连续 7 次返回 HTTP 429，0.2.4 解压版验收已完成。接手时保留了项目已有的未提交修改、0.2.4 交付物和上轮新增的回归测试。本次检查了工作树和实际日志，继续未完成的同名对话场景。Codex 的服务限流与本产品的模拟模型测试分别记录。

```powershell
. .\scripts\project-env.ps1
node --test --test-name-pattern '同一项目同名对话' test/code.test.mjs
npm.cmd test
npm.cmd run test:desktop
# 仅在同名输出不存在时构建
npm.cmd run dist:win
node .\scripts\check-desktop.mjs '.\artifacts\Xucheng-Agent-0.2.5-win-x64\Xucheng Agent.exe'
& .\artifacts\verify-0.2.5.ps1
```

[修复前的 CLI 测试](artifacts/duplicate-baseline.log)中三条对话的起始提交均为 `undefined`。本次再次复现后补齐列表字段，[专项测试](artifacts/duplicate-core.log) 3/3 通过，[后台全量](artifacts/duplicate-full.log) **43/43 通过**，包括后台重启后的三条同名记录及旧存档兼容。后台全量在修改版本号之前运行，日志开头的 npm 版本标识仍为 0.2.4，包含本次后台代码和新增用例。模拟 429 要求等待 3 秒，实测间隔 3040 毫秒，暂停和重启后沿用原会话。

[旧界面复现](artifacts/duplicate-before-desktop.log)时，在批发项目重复使用预填的首条需求，三条记录显示完全相同的标题、项目和状态，见[修改前](artifacts/duplicate-before.png)。其中两条来自同一次提交。[开发版首次通过](artifacts/duplicate-desktop.log)后，又把序号放入可访问的一级标题，加入同名文件冲突跳转测试。[最终开发版完整流程](artifacts/duplicate-desktop-final.log)通过。三条对话分别有独立工作树，第二条完成后，“需要处理”中仍为 #3 和 #1。用 Enter 选中第三条可找回该条草稿，重开窗口后仍选中第三条。逐一核对提交号、工作树、验收 ID 和命令目录。第三条应用后，第二条的文件审查显示冲突，点击相关对话进入第三条，撤销后原项目内容恢复。

[同名对话](artifacts/desktop-0.2.5/duplicate-chat.png) · [760px 键盘操作](artifacts/desktop-0.2.5/duplicate-narrow.png) · [任务信息](artifacts/desktop-0.2.5/duplicate-info.png) · [同名文件冲突](artifacts/desktop-0.2.5/duplicate-conflict.png)

本次使用真实 Windows Electron 窗口、CLI、独立后台、Git 和 Node 命令，本机模拟模型端点。尚未验证线上模型质量、费用、系统读屏软件或原生目录选择器。编号只对同一原项目中标题相同的代码对话生效，标题仅因宽度截断而看起来相似时仍需核对完整标题。草稿仍只保留到当前窗口关闭。当前代码未提交，未对外发布。

### 0.2.4 原项目新增提交后的审查和新对话（2026-12-16）

```powershell
. .\scripts\project-env.ps1
node --test --test-name-pattern '原项目新增提交' test/code.test.mjs
npm.cmd test
npm.cmd run test:desktop
# 仅在同名输出不存在时构建
npm.cmd run dist:win
node .\scripts\check-desktop.mjs '.\artifacts\Xucheng-Agent-0.2.4-win-x64\Xucheng Agent.exe'
& .\artifacts\verify-0.2.4.ps1
```

[修复前的回归](artifacts/head-change-baseline.log)在隔离仓库复现了提示错误。第一条对话应用的 `calc.mjs` 已经提交，第二条对话的旧差异无法应用，返回的冲突却仍关联到第一条对话。原先已能拒绝过期写入。本次修正冲突归因，为已应用过的对话也返回新旧提交信息，重叠的中断事务仍需先处理。`test/code.test.mjs` 检查了后台重启前后的差异、原有报告、旧工作树、原项目 HEAD、暂存内容和未暂存编辑。

后台[首轮全量检查](artifacts/head-change-full.log)有一项演示暂停未赶在第二步完成前执行。[原用例单独复测](artifacts/head-change-daemon.log) 5/5 通过，未改暂停逻辑或该测试。[最终全量](artifacts/head-change-full-final.log) **42/42 通过**，约 394 秒。

[首次桌面测试](artifacts/head-change-desktop.log)在键盘操作处超时。[事件记录](artifacts/head-change-focus.log)显示模拟 Enter 只发了按下和松开，补全回车字符后才触发原生按钮点击并聚焦输入框。`scripts/check-desktop.mjs` 已修正按键模拟。[专项桌面流程](artifacts/head-change-scenario.log)和[开发版完整流程](artifacts/head-change-desktop-final.log)均通过，完整流程约 177 秒，模拟模型请求 20 次。

在桌面勾选 `cart.mjs` 后，原项目先提交取整规则。点应用后，界面保留[旧差异与两次提交号](artifacts/desktop-0.2.4/head-changed.png)，[390px 窄窗口](artifacts/desktop-0.2.4/head-changed-mobile.png)能用 Enter 打开新对话。验证未发送时没有新目标或模型请求，普通对话、同名项目与旧追问的草稿分别保留。[已有项目草稿](artifacts/desktop-0.2.4/head-draft.png)优先恢复，未设项目命令时只检查差异格式。手动发送前原项目再次提交。新工作树读到第二次提交的注释和取整逻辑，执行 `node bulk.test.mjs` 返回 0，[新差异](artifacts/desktop-0.2.4/head-new-review.png)可以单独审查。旧工作树、原项目文件和旧报告未被改写。

[Windows x64 构建](artifacts/head-change-build.log)成功。[解压版完整流程](artifacts/head-change-portable.log)通过，约 178 秒，使用 20 次模拟模型请求。原项目由 `71c364c0ef` 更新到 `479a1848e1`，新工作树基于发送时的 `1ac1431a10`。包内 CLI 与桌面共用后台。关闭桌面后 PID `36984` 完成演示，重开接续成功。强杀后台后复验记录、损坏报告和人工核对流程均通过。解压测试副本与便携目录[逐文件比对](artifacts/head-change-test-copy.json)后标为 `scratch\portable-check-0.2.4_可删除+2026-12-16`，未删除。[校验脚本](artifacts/verify-0.2.4.ps1)检查便携版 2044 个文件、源码包 57 个文件、版本、排除项、运行时与许可。实测后只同步交接文档到便携目录和两个 ZIP，更新 [SHA-256 清单](artifacts/Xucheng-Agent-0.2.4-win-x64-SHA256SUMS.txt)并[复核](artifacts/head-change-release-verification.json)。

新对话仅重用用户确认发送的需求和当前窗口的项目验收设置，不合并旧代码或迁移后续追问、模型回复与高级任务参数。普通追问保留旧工作树。测试使用真实 Electron、Git、独立后台和 Node 命令，模型使用本机模拟端点。未验证线上模型质量、计费或原生目录选择器。当前为未签名的本地预览版，未提交或外发。

### 0.2.3 同一项目多条对话的文件审查与撤销（2026-12-16）

```powershell
. .\scripts\project-env.ps1
npm.cmd test
npm.cmd run test:desktop
# 只在同名产物不存在时构建
npm.cmd run dist:win
node .\scripts\check-desktop.mjs '.\artifacts\Xucheng-Agent-0.2.3-win-x64\Xucheng Agent.exe'
& .\artifacts\verify-0.2.3.ps1
```

在复现用例中，A 应用 `calc.mjs`，用户自行恢复到基线，B 又写入与 A 完全相同的内容。[先前的撤销](artifacts/review-batch-baseline.log)误撤了 B 的改动。[旧版中断记录](artifacts/review-order-baseline.log)也能仅凭字节匹配被误认为最后一次应用。桌面另复现了[其他对话先应用后仍能重复提交](artifacts/review-desktop-baseline.log)、[工作树变化后自动放开新预览](artifacts/review-stale-baseline.log)和[快速勾选时相互争用项目审查](artifacts/review-multi-baseline.log)。这些是修复前的日志。

[后台全量回归](artifacts/review-full-final.log) **41/41 通过**，约 401 秒。`test/code.test.mjs` 经 CLI、独立后台与 Git 验证多选冲突时整次拒绝，原项目无关暂存内容不变。相同字节的后续批次成功后，即使后台重启、后续批次被撤销或用户再次写入，旧批次也不能再执行撤销。在隔离存档中模拟写入后落盘中断，待核对时拒绝其他对话操作重叠文件，独立文件仍可应用，核对通过后旧撤销停用。缺少先后记录且存在重叠的旧事务保留现场，无重叠的旧事务仍能核对并撤销。

[开发版桌面完整流程](artifacts/review-multi-desktop.log)通过，约 208 秒，模拟模型请求 18 次。`scripts/check-desktop.mjs` 用 CLI 在桌面预览和提交之间应用另一条对话的修改。桌面拒绝过期写入，显示[冲突路径及相关对话](artifacts/desktop-0.2.3/review-conflict.png)，并保留草稿。[390px 窄布局](artifacts/desktop-0.2.3/review-conflict-mobile.png)的操作仍可见。[连续勾选两项](artifacts/desktop-0.2.3/review-multiple.png)后取消冲突文件，单独应用和撤销 `cart.test.mjs`，`cart.mjs` 的修改保持不变。另验证了用户自行编辑、[工作树变化后须重新核对](artifacts/desktop-0.2.3/review-stale.png)以及文件退出差异列表后重新读取。

[Windows x64 构建](artifacts/review-build.log)成功。[从 ZIP 解压运行的便携版](artifacts/review-portable.log)完整流程通过，约 278 秒，模拟模型请求 18 次。包内 `agent.cmd status`、`doctor` 与桌面识别同一后台和包内 Node。关闭窗口后后台 PID `17664` 完成演示，重开连接同一进程。复验 `b6041a4d-fe37-402c-a614-454b8e3b0edd` 中断且报告损坏后，重连、人工核对、重新验收与完成均通过。另以[模拟桌面 IPC](artifacts/review-queue.log)验证读取失败不会阻断后续请求，过期选择被跳过，其他项目仍可读取。

[校验脚本](artifacts/verify-0.2.3.ps1)对比了便携包 2044 个文件、源码包 57 个文件，并检查包内版本、运行时、许可、排除项和 [SHA-256 清单](artifacts/Xucheng-Agent-0.2.3-win-x64-SHA256SUMS.txt)。便携实测后仅同步 `HANDOFF.md` 到便携目录与两个 ZIP，更新校验值，[最终复核结果](artifacts/review-release-verification.json)保存在本机。解压测试目录[逐文件核对](artifacts/review-test-copy.json)后标为 `scratch\portable-check-0.2.3_可删除+2026-12-16`，未删除。旧版交付保留。

撤销仍是整批操作，任一文件被后续应用就停用整批撤销，保留记录和备份，不提供部分撤销。工作树预览只显示相对起始提交的差异。保护依赖同一数据目录的后台和其持久记录，不能协调多个不同数据目录的后台或外部编辑器并发写入。升级时应停止旧后台并用新版启动。测试使用隔离的假用户目录、真实 Electron、命名管道、Git 和 Node、本机模拟模型服务。未自动操作 Windows 原生目录选择器，未验证线上模型或计费。当前为未签名的本地预览版，未提交或外发。

### 0.2.2 同名项目切换与草稿隔离（2026-12-16）

[旧版复现](artifacts/projects-baseline.log)显示，从零售项目换到批发项目后，仍能看到零售草稿和 `node cart.test.mjs`。[切换时序复现](artifacts/projects-switch-before.log)显示，选中另一个项目、等待后台读取时，点击旧页的“文件”会把新项目切到文件页。`scripts/check-desktop.mjs` 现在用两个独立的“示例项目”，两边都提交“修复购物车总价计算错误”，修改同名的 `cart.mjs`，用不同测试核对按件和按箱计价。

```powershell
. .\scripts\project-env.ps1
npm.cmd test
npm.cmd run test:desktop
# 仅在同名产物不存在时构建
npm.cmd run dist:win
node .\scripts\check-desktop.mjs '.\artifacts\Xucheng-Agent-0.2.2-win-x64\Xucheng Agent.exe'
& .\artifacts\verify-0.2.2.ps1
```

[后台回归](artifacts/projects-full.log) **39/39 通过**，约 421 秒。`test/code.test.mjs` 覆盖列表与独立目标的项目路径一致。[开发版桌面](artifacts/projects-desktop.log)通过，约 131 秒，模拟模型请求 18 次。零售与批发对话分别保留 3 份、1 份报告。检查了先写需求再选目录、已有草稿优先、错误命令取消、失败后恢复输入、切换时旧页点击和报告选择、追问内容及真实命令输出。批发应用及撤销没有改变零售原件。实际后台完成零售追问时，批发报告仍在。另在隔离命名管道中延迟返回零售报告，确认批发报告 ID、输出和草稿保留。关窗重开、复验中断、损坏报告、归档恢复与诊断流程通过。见[常规窗口](artifacts/desktop-0.2.2/projects-chat.png)和[760px 窄窗口](artifacts/desktop-0.2.2/projects-narrow.png)。

[Windows x64 构建](artifacts/projects-build.log)成功。[从 ZIP 解压运行的便携版](artifacts/projects-portable.log)通过完整桌面回归，约 155 秒，模拟模型请求 18 次。零售对话 `88f6f7d5-706a-47a2-8045-7939f6ea3f5a` 与批发对话 `80649e5c-09c0-4992-a8ae-fca661e1f770` 的实际文件、命令、报告和追问均分离。关窗后后台 PID `7592` 完成演示，重开仍连接该进程。复验 `e6a807ba-bede-4a48-af61-67c113f84263` 中断且报告损坏，重连后人工核对、再次验收并完成。包内 CLI、Node、归档恢复与故障管道测试通过。

[本机校验脚本](artifacts/verify-0.2.2.ps1)比对了 Windows 包内的 2044 个文件、源码包内的 57 个文件，并核对运行时、许可与 [SHA-256 清单](artifacts/Xucheng-Agent-0.2.2-win-x64-SHA256SUMS.txt)。见[校验结果](artifacts/projects-release-verification.json)。测试副本逐文件核对后标为 `scratch\portable-check-0.2.2_可删除+2026-12-16`，未删除。窗口实测完成后仅将 `HANDOFF.md` 同步到便携目录和两个 ZIP，更新校验值并复核。旧版交付保留。

新对话以输入的目录路径区分草稿和命令，改正错误目录后不会自动带入旧目录内容。切回原路径可找回未发送的文字。窗口重开后不恢复这些临时输入。桌面回归通过“项目与验收”表单填入路径，未自动操作 Windows 原生选目录窗口。使用本机模拟模型服务，未测试线上模型、计费或实际回答质量。未新增依赖。当前为未签名的本地预览版，未提交或对外发布。

### 0.2.1 对话阅读、内联结果与复验重连（2026-12-16）

从 `main` 原工作树接续。上次的[窗口断言失败](artifacts/chat-reading-desktop.log)把两类问题合在了一起。[拆分复现](artifacts/chat-recheck-before.log)确认复验中和重开后均漏标旧报告，重开后还丢失展开选择。原逻辑把报告能否对应模型轮次用于判断新旧。现在按正在执行的验收 ID 判断，并单独展示完成前复验。直接关窗的[首次测试](artifacts/chat-reading-dev-0.2.1.log)也证实在退出时保存展开状态不可靠，改为展开或收起时记录。`scripts/check-desktop.mjs` 等待页面解析完成后再读连接状态，修复[启动阶段偶发空节点](artifacts/chat-recheck-baseline.log)。

```powershell
. .\scripts\project-env.ps1
npm.cmd test
npm.cmd run test:desktop
# 首次构建时运行。已有同名交付包时跳过此行，直接复测下方的便携版。
npm.cmd run dist:win
node .\scripts\check-desktop.mjs '.\artifacts\Xucheng-Agent-0.2.1-win-x64\Xucheng Agent.exe'
& .\artifacts\verify-0.2.1.ps1
```

[后台进程回归](artifacts/chat-reading-full.log) **39/39 通过**，约 345 秒。[开发版真实窗口](artifacts/chat-reading-layout.log)通过，约 135 秒，模拟模型请求 15 次。对话 `e2c09059-2e6d-4564-afa8-7fe6ee5bf7f3` 在同一个独立工作树改公式和补测试，实跑两次 Node 命令，原项目未变。窗口验证了上翻时保留选区与未读位置、跨对话草稿隔离、直接关窗及从验收页关窗后的详情恢复、按轮输出、损坏报告修复后重读。复验 `542a09d3-be20-4d7b-b942-d91fa266c54e` 期间重开窗口，随后强制中止测试后台并损坏该次报告。重连后界面仍展示旧报告的“非本次”提示，人工核对后重新验收并完成。新复验报告不带旧标记。

[Windows x64 构建](artifacts/chat-reading-build.log)成功。[从 ZIP 解压后运行的桌面测试](artifacts/chat-reading-portable.log)通过，约 115 秒，模拟模型请求 15 次。对话 `81bd1f4b-ecc8-43aa-b2b4-e3b5f7fd7b60` 首问修改 `cart.mjs`，追问在同一工作树补 `cart.test.mjs`，两次 Node 验收均通过，原项目未变。关窗后后台 PID `23576` 继续执行，重开仍连接该进程。复验 `92c55f85-face-41eb-b8e6-24d5a0b03c77` 中断且报告损坏后，重连、人工核对和重新验收均通过。包内 CLI、诊断、归档及恢复也已验证。

窗口测试后仅同步 `HANDOFF.md` 到便携目录和两个 ZIP，并更新 [SHA-256 清单](artifacts/Xucheng-Agent-0.2.1-win-x64-SHA256SUMS.txt)。[本机校验脚本](artifacts/verify-0.2.1.ps1)逐文件比对 Windows 包与便携目录的 2044 个文件、源码包与工作区的 57 个文件，并核对运行时、许可文件及两个 ZIP 的校验值，详见[校验结果](artifacts/chat-reading-release-verification.json)。测试副本已核对并标为 `scratch\portable-check-0.2.1_可删除+2026-12-16`，未删除。旧版产物保留。

[长对话](artifacts/desktop-0.2.1/chat-reading.png) · [差异与输出](artifacts/desktop-0.2.1/chat-inline.png) · [760 像素](artifacts/desktop-0.2.1/chat-narrow.png) · [390 像素模拟视口](artifacts/desktop-0.2.1/chat-reading-mobile.png) · [正在复验](artifacts/desktop-0.2.1/check-verifying.png) · [中断核对](artifacts/desktop-0.2.1/check-recovery.png)

使用隔离测试目录和本机模拟模型服务，Git、Node、命名管道、后台与 Electron 窗口为真实进程。未调用线上模型，未自动操作系统原生选目录对话框。草稿、未读位置只在当前窗口保留。仍为未签名本地预览版，未提交 Git 或对外发布。

### 0.2.0 编程对话（2026-12-14）

```powershell
. .\scripts\project-env.ps1
npm.cmd test
npm.cmd run test:desktop
npm.cmd run dist:win
node .\scripts\check-desktop.mjs '.\artifacts\Xucheng-Agent-0.2.0-win-x64\Xucheng Agent.exe'
```

进程回归 **39/39 通过**（约 465 秒），开发版真实 Electron 流程通过（约 110 秒，本机模拟端点 14 次请求）。未配置密钥时保留草稿打开设置，输入法组合回车未触发提交；普通提问、按钮追问、错误项目修正重发、切换草稿、Markdown 转义和关窗重连已验证。对话 `d53c31fa-c679-4c3f-9ba9-e3bbadd7db19` 首问修正 `cart.mjs`，追问在同一工作树补 `cart.test.mjs` 零数量测试，两次真实 Node 命令通过，原项目字节未变。从第一轮命令跳转到对应报告，文件视图读到实际 Git 差异。另一次仅指定项目，实跑 `git diff --check HEAD` 退出码 0，界面标明“差异格式检查”。项目路径由窗口“项目与验收”填写，没有自动操作系统原生文件夹选择器。

[进程回归](artifacts/conversation-full.log) · [开发版桌面](artifacts/conversation-desktop.log) · [直接发送](artifacts/desktop-0.2.0/chat-compose.png) · [对话与追问](artifacts/desktop-0.2.0/chat-code.png) · [代码差异](artifacts/desktop-0.2.0/chat-diff.png) · [窄窗口](artifacts/desktop-0.2.0/chat-narrow.png)

34 个项目 JS 模块语法、版本及 `git diff --check` 通过。已检查实际窗口截图。界面[设计检测](artifacts/conversation-design-detect.json)退出码 2，1 条字体识别警告（CSS 和设计文档都声明了 Windows 字体栈）和 75 条颜色、字号、圆角建议，未按零告警记录。没有真实线上凭据；模型答复使用模拟服务，按轮更新，未实现逐字流式回复和任意终端交互。未发草稿只在当前窗口保存。只在用户明确审查应用后写回原项目，默认检查不覆盖未跟踪文件。仍为未签名本地预览版，未提交 Git 或对外发布。

### 0.1.5 中断验收的隔离与恢复（2026-12-14）

中间版本的[进程回归](artifacts/report-recovery-full.log) 38/38 通过，[打包校验](artifacts/report-recovery-release-verification.json)通过。用户在构建后指出主界面方向偏离，未单独运行 0.1.5 便携版窗口流程，后续交付以 0.2.0 为准。

继续使用 `main` 的原工作树。没有新增依赖或迁移存档。三项缺陷均在修改对应逻辑前复现：仅损坏一份报告就使 `start` 误报 `goals.json` 损坏；退出码 7 但声称通过的报告覆盖上次验收；`stop` 取消复验后丢失执行 ID。见[启动失败](artifacts/report-recovery-before.log)、[结果矛盾](artifacts/report-validation-before.log)、[取消丢失核对记录](artifacts/report-stop-before.log)。

```powershell
. .\scripts\project-env.ps1
node --test --test-concurrency=1 --test-name-pattern='中断报告损坏|中断复验拒收|后台中断时验收|暂停验收|验收历史兼容|暂停期间缺失|停止后台中断完成前复验' test/code.test.mjs test/check-history.test.mjs
npm.cmd test
npm.cmd run test:desktop
```

| 检查 | 实际观察 |
| --- | --- |
| 自动验收中断 | 在测试项目第二轮验收时强杀后台，等待真实命令和验收工作进程退出，再损坏本次报告。重启后排队演示完成，代码目标停在 `blocked`，原检查点、上次可信验收和坏文件保留。重复重启没有重写主存档，普通继续及直接完成被拒绝。核对后只增加一次模型请求，带入上次结果、报告不可用说明和核对记录，新验收通过。 |
| 报告核验与补读 | 自动验收、完成前复验、历史和恢复共用格式与结果校验。工作目录、命令、ID、验收进程、来源、输出类型、退出码与结束原因异常及超限报告未替换上次结果。旧版无 ID 和来源的报告恢复后仍待核对。已暂停目标不自动恢复；补回迟到的报告后，空白说明被拒绝，有效说明使新一轮收到实际取消报告。 |
| 停止与重启 | `stop` 中断完成前复验后，`finish` 调用返回中断说明。重启保留复验 ID、`cancelled` 结果与待核对状态，不自动重跑。核对后重新进入审查，再次复验成功才完成。 |
| 开发版桌面 | 实际 Electron 流程通过（约 84 秒）。复验 `2e28c5f9-133b-4d2d-a3a9-5ced84527e2e` 在原窗口自动显示进度，关窗重开仍在“正在推进”，`verifying` 未写入存档。强杀测试后台、损坏复验报告、从桌面重启后 PID `37668`；新旧记录区分，默认定位本次坏报告，仍可查看上次结果。核对后重新验收并确认完成。初版桌面测试脚本的变量重名已修正。 |

[恢复专项](artifacts/report-recovery-process.log) · [迟到报告](artifacts/report-recovery-late.log) · [显式停止](artifacts/report-stop-after.log) · [开发版桌面](artifacts/report-recovery-desktop.log) · [正在复验](artifacts/desktop-0.1.5/check-verifying.png) · [待核对](artifacts/desktop-0.1.5/check-recovery.png) · [760px 记录页](artifacts/desktop-0.1.5/check-recovery-narrow.png)

未验证：没有用户配置的线上模型凭据，模型响应仍是本机模拟；未覆盖磁盘耗尽、文件读取期间并发替换、旧版已写入主存档的异常结果自动修复。独立报告校验不等于对历史来源做签名鉴定。`doctor` 仍只检查主存档基础格式，不扫描验收报告。未签名、未提交 Git、未对外发布。

### 0.1.4 诊断故障与恢复（2026-12-13）

在原工作树继续，保留已有修改。先复现：缺失检查项的响应被误判为 `online`；持续发送部分 JSON 会不断刷新 socket 空闲计时，使 2 秒/12 秒诊断时限失效，最终被测试外层超时终止。修复只涉及 IPC 显式时限和诊断结果校验，没有新增依赖或存档迁移。

```powershell
. .\scripts\project-env.ps1
node --test test/diagnostics.test.mjs
npm.cmd test
npm.cmd run test:desktop
node .\artifacts\diagnostics-hardening-compat.mjs
npm.cmd run dist:win
node .\scripts\check-desktop.mjs '.\artifacts\Xucheng-Agent-0.1.4-win-x64\Xucheng Agent.exe'
```

专项 **9/9 通过**（约 28 秒），全量进程回归 **34/34 通过**（约 321 秒）。开发版真实 Electron 桌面流程通过（约 64 秒），0.1.4 Windows 便携版同一流程通过（约 68 秒）。33 个 JS 模块语法检查、`git diff --check`、文档本地链接和版本一致性检查通过。沿用 Electron 44.9.3、Node 26.13.1、npm 11.20.0。模型响应仅由本机模拟端点提供，两个完整桌面流程各收到 5 次模型请求，诊断本身没有请求模型。

[修复前复现](artifacts/diagnostics-hardening-before.log) · [专项回归](artifacts/diagnostics-hardening-process.log) · [全量回归](artifacts/diagnostics-hardening-full.log) · [开发版桌面](artifacts/diagnostics-hardening-desktop.log) · [便携版桌面](artifacts/diagnostics-hardening-portable.log) · [Windows 权限](artifacts/diagnostics-hardening-acl.log) · [实际旧后台兼容](artifacts/diagnostics-hardening-compat.json) · [构建日志](artifacts/diagnostics-hardening-build.log) · [发布包校验](artifacts/diagnostics-hardening-release-verification.json)

| 检查 | 实际观察 |
| --- | --- |
| 超时与连接释放 | 命名管道每 40ms 发送一段未结束的 JSON，显式 300ms 请求按时失败且连接关闭。CLI 无响应状态检查约 2 秒返回，后台环境检查约 12 秒返回；本机结果保留，存档未变，恢复正常响应后可重新诊断。快速解析失败也会清除长超时计时器，不阻止进程退出。 |
| 旧协议与异常格式 | 旧协议 400、缺失/空/非数组检查项、空项目、缺少必需字段和未知状态均显示 `unavailable`，保留启动环境和存档检查；报告不误记成功，也不因异常项目使整份报告失败。 |
| 实际 0.1.2 后台 | 旧包后台 PID `24464`、目标 `124cd9eb-b765-4478-b5c1-c123ef55e6c7`；新 CLI 诊断显示不支持，PID 与存档不变。显式停止并用新版启动为 PID `15672` 后诊断在线，暂停目标仍暂停，存档逐字节相同。模型请求为 0。 |
| Windows ACL | 仅对测试目录拒绝创建文件/目录，或对测试 `goals.json` 拒绝读取。先独立验证真实访问报 EPERM/EACCES，再检查 CLI 错误与退出码 1；恢复原 ACL 后通过。存档和未知文件原始字节保留，没有探针残留。首次测试的 PowerShell 模块加载失败已改用 .NET ACL 接口，未修改系统模块或用户目录权限。 |
| 开发版桌面 | 旧协议、异常结果、持续未结束结果通过真实 Electron 界面与命名管道验证，失败后恢复可再检查；草稿与存档保留。关闭桌面 PID `12508` 后后台 PID `27404` 继续，代码目标 `fac028e1-7611-4d93-942a-314b1948dd4f` 完成验收历史、归档恢复等旧流程。 |
| 便携版 | 相同故障与恢复路径全部通过，包内 `agent.cmd doctor` 和桌面识别相同后台与包内 Node。关闭桌面 PID `20232` 后后台 PID `23880` 完成目标 `95be2f2c-2a9c-4c62-b2c3-ec75673b3ad7`；代码目标 `660ad429-aeb0-4366-a9fc-edc228bcdb9b` 完成失败到修正、验收历史、归档、重开恢复与中断核对。 |

本轮没有修改 `web/`、CSS 或设计系统。已目视检查[故障诊断截图](artifacts/desktop-0.1.4/diagnostics-unavailable.png)；新桌面截图集中于 `artifacts/desktop-0.1.4/`，旧版截图保留。未使用独立子代理复核。

交付在 `artifacts\Xucheng-Agent-0.1.4-win-x64\`，Windows ZIP、源码 ZIP 和 SHA-256 文件同在 `artifacts`；最终交接文档已同步进两个 ZIP 与便携目录，运行代码与已测试版本一致。可用 `artifacts/verify-0.1.4.ps1` 重新核对 ZIP、便携目录和工作区文件。任务测试目录已由测试清理流程移除，原有清理标记和 M1 现场保留，本轮没有新增清理标记。

未验证：磁盘耗尽、杀毒拦截、大量存档和所有既有文件的替换权限。诊断时限约束后台 IPC，不是整个文件系统或系统阻塞的全局截止时间。没有线上模型凭据，未调用真实模型服务。Electron 分发仍沿用 M4 来源，官方重新下载未验证。未签名、未提交 Git、未对外发布。

### 0.1.3 本机运行诊断（2026-12-13）

原工作树继续开发，已有未提交内容保留。本轮没有新增外部依赖或存档迁移。诊断在后台离线时也可运行；在线时额外查询后台环境，避免把当前终端或桌面保存的设置误认为运行中后台已经使用的设置。

```powershell
. .\scripts\project-env.ps1
node .\src\cli.mjs doctor
node --test test/diagnostics.test.mjs
npm.cmd test
npm.cmd run test:desktop
npm.cmd run dist:win
node .\scripts\check-desktop.mjs '.\artifacts\Xucheng-Agent-0.1.3-win-x64\Xucheng Agent.exe'
```

诊断专项 **4/4 通过**，全量进程回归 **29/29 通过**（约 232 秒）。开发版实际 Electron 桌面流程通过（约 55 秒），便携版相同流程通过（约 45 秒），后者额外检查 `agent.cmd doctor` 与 390px 诊断布局。33 个 JS 模块语法检查、`git diff --check` 通过；对修改目标 `web/app.js` 的机械检测返回 `[]`。运行时继续锁定 Electron 44.9.3、Node 26.13.1、npm 11.20.0。

[诊断专项](artifacts/diagnostics-process-test.log) · [全量回归](artifacts/diagnostics-full-test.log) · [开发版桌面](artifacts/diagnostics-desktop-test.log) · [便携版桌面](artifacts/diagnostics-portable-test.log) · [构建日志](artifacts/diagnostics-build.log) · [本机诊断](artifacts/diagnostics-local.json) · [界面检测](artifacts/diagnostics-design-detect.json)

| 检查 | 实际观察 |
| --- | --- |
| 离线诊断 | 未启动后台仍返回运行时和配置结果；直接 CLI 对尚不存在的数据目录只提示，不创建目录。已有目录的探针写入、刷新、重命名、读取通过后清理，未生成目标存档。 |
| 存档与数据保护 | 损坏 JSON、`goals.json.tmp` 被目录占用、数据路径被普通文件占用均给出错误；原始字节、占用路径内的用户文件保持原样。报告不输出损坏 JSON 中的测试私有内容。 |
| 环境区分 | 后台启动为 `active-model`，新 CLI 环境为 `next-model`；报告分别显示两者，暂停目标的存档逐字节不变，后台 PID 不变。模型模拟端点请求计数为 0。 |
| 配置与缺失依赖 | 缺失 Node/Git、带凭据或查询参数的非法地址分别提示；第三方地址不借用 `DEEPSEEK_API_KEY`，报告不输出测试密钥。 |
| 桌面 | 离线、在线、未保存草稿、关闭表单后的迟到响应、损坏存档及修复重试均通过。关闭客户端 PID `24344` 后后台 PID `28224` 继续推进；完整历史、归档恢复等旧流程仍通过。 |
| 便携版 | 包内 `agent.cmd doctor` 与桌面报告同一后台 PID `16172`，Node 路径为包内 `resources/runtime/node.exe`，诊断没有发送模型请求或暴露测试密钥。关闭客户端 PID `22452` 后后台继续；代码目标 `11941aeb-ca58-4a83-ad97-4dba53a91c49` 完成验收历史、归档、重开、恢复与中断核对。 |

已目视检查实际诊断区域截图：[离线](artifacts/diagnostics-offline.png) · [在线](artifacts/diagnostics-online.png) · [780px 窄窗口](artifacts/diagnostics-narrow.png) · [390px 附加适配](artifacts/diagnostics-mobile.png) · [损坏存档](artifacts/diagnostics-corrupt.png)。截图是对话框内滚动到诊断区域后的视口。原生窗口最小宽度 760px，390px 为附加检查。诊断复用设置对话框与已有控件，本轮未改 CSS、配色、字体或设计系统。未进行独立子代理复核。

交付在 `artifacts\Xucheng-Agent-0.1.3-win-x64\`，Windows ZIP、源码 ZIP 和 SHA-256 文件同在 `artifacts`。测试现场已通过测试清理流程移除，本轮没有新增可删除标记；既有标记目录和 M1 复查现场保留。

限制：模型项仅做本机配置检查，不验证联网、鉴权、余额或项目依赖。npm 项核对 Node 同目录文件与版本；没有执行项目命令。存档检查复用加载器的基础格式校验，不检查每个目标的全部数据一致性；临时探针不等于既有目标文件均可替换。未实测磁盘耗尽、Windows ACL 拒绝、第三方杀毒拦截或大量存档。Electron 仍使用 M4 记录的同版本分发来源，官方下载安装流程未重新验证。未调用真实线上模型，未签名、未提交 Git、未对外发布。

### 0.1.2 代码验收历史（2026-12-13）

本次继续使用原工作树，保留已有未提交内容。历史查询扫描 `code-runtime/<目标ID>/checks` 中的报告，列表只回传摘要，选中后再读取单份全文；不增加重复的持久清单，不升级存档格式。新报告记录 ID 与验收来源，旧版报告显示为“旧版记录”。

```powershell
. .\scripts\project-env.ps1
npm.cmd test
npm.cmd run test:desktop
npm.cmd run dist:win
node .\scripts\check-desktop.mjs '.\artifacts\Xucheng-Agent-0.1.2-win-x64\Xucheng Agent.exe'
# 查询实际目标的历史：
$goalId = Read-Host '代码目标 ID'
$checks = node .\src\cli.mjs checks $goalId | ConvertFrom-Json
node .\src\cli.mjs check $goalId $checks.checks[0].id
```

**核心进程测试 25/25 通过**（约 257 秒），开发版实际 Electron 桌面流程通过（约 55 秒），Windows 便携版相同流程通过（约 45 秒）。31 个 JS 模块语法检查和 `git diff --check` 通过；`impeccable detect --json web/app.js` 返回 `[]`。包内运行时为 Electron 44.9.3、Node.js 26.13.1、npm 11.20.0；未新增依赖。

[全量测试](artifacts/history-full-test.log) · [历史接口专项](artifacts/history-api-test.log) · [开发版桌面流程](artifacts/history-desktop-test.log) · [便携版桌面流程](artifacts/history-portable-test.log) · [构建日志](artifacts/history-build.log) · [界面检测](artifacts/history-design-detect.json)

| 检查 | 实际结果 |
| --- | --- |
| 失败、修复与完成复验 | 真实验收命令退出码 3 → 0；同一目标的历史保留失败与通过输出，完成前复验单独记录。核心用例在后台重启后逐项比较历史摘要和全文，保持一致。 |
| 兼容与异常隔离 | 删除新字段模拟旧报告，仍可读取；拒绝无效 ID、路径越界、跨目标读取、工作目录不符及非代码目标。损坏 JSON 单独标为不可读，其他报告正常，后台重启后也可查询。 |
| 中断与归档 | 强杀后台后，验收工作进程写下 cancelled 报告，重启后的历史可查。归档后的查询保留全部报告，没有重新创建 worktree。 |
| 桌面交互 | 目标 `1fb9b6c4-44e6-43f9-85ac-407db011f661` 共 4 次验收；键盘切换失败记录、刷新保留选择、关窗重开、后台重启、归档后读取、损坏报告修复后刷新均通过。关闭桌面 PID `11204` 后后台 PID `35912` 继续推进。 |
| 便携版 | 目标 `5a174e3a-ffc9-4884-abad-fdb887988dc1` 同样保留 4 次验收，失败退出码 3 → 0，归档后重开与后台重启均可查。关闭桌面 PID `40008` 后后台 PID `9944` 继续推进，重开仍连接该后台。验收使用包内 Node，包内 CLI 与桌面连接同一后台。 |

首次桌面测试发现新成功记录未自动取代先前失败记录，已改为默认跟随最新；用户主动选择历史后保持选择。修正后完整桌面流程通过。截图：[空状态](artifacts/history-empty.png) · [失败](artifacts/history-failed.png) · [通过](artifacts/history-passed.png) · [完成前复验](artifacts/history-finish.png) · [损坏报告](artifacts/history-error.png) · [归档后查阅](artifacts/history-archived.png) · [780px](artifacts/history-narrow.png) · [390px 附加适配](artifacts/history-mobile.png)。本轮未修改 CSS、字体、配色和设计系统。独立界面复核工具两次返回任务内容为空，未取得独立结论；由主代理补做截图与交互复核。

交付位于 `artifacts\Xucheng-Agent-0.1.2-win-x64\`，Windows ZIP、源码 ZIP 和 SHA-256 文件同在 `artifacts`。测试使用独立临时目录并已清理，本轮没有新增可删除标记；上一轮的 `scratch\daemon-test-wnwQUv_可删除+2026-12-12` 保留原样。

限制：依赖本机 `code-runtime` 报告仍在，不能恢复已删除报告；大量报告的扫描性能尚未做压力验收。验收输出沿用 14000 字符上限，历史不补回此前被截断的内容。模型响应仅使用本机模拟端点，真实线上服务、成本与质量尚未验证。便携版未签名，Electron 运行文件仍沿用 M4 记录的同版本来源，新的官方下载安装流程未复测。当前代码未提交，未对外发布。

### 0.1.1 归档与恢复（2026-12-12）

本次在 `D:\Projects\xucheng-agent` 的原工作树接续开发，保留已有未提交内容。环境仍为 Windows x64、Node.js 26.13.1、Git 2.56.0.windows.4、Electron 44.9.3。只使用本机模拟模型响应；归档、Git、后台、CLI、桌面和验收命令均真实运行。

```powershell
. .\scripts\project-env.ps1
npm.cmd test
npm.cmd run test:desktop
npm.cmd run dist:win
node .\scripts\check-desktop.mjs '.\artifacts\Xucheng-Agent-0.1.1-win-x64\Xucheng Agent.exe'
```

全量回归 **24/24 通过**（新增归档 4 项），约 317 秒。之后为归档中断的“需要处理”列表新增状态字段，针对性恢复用例及列表兼容用例通过；便携版最终桌面流程再次通过。开发版和便携版均验证关窗继续、归档后重开查看验收记录、恢复原工作树，便携版额外验证归档中断的筛选和核对入口。29 个 JS 模块语法检查和 `git diff --check` 通过。

[全量日志](artifacts/archive-full-test.log) · [归档专项](artifacts/archive-process-test.log) · [中断列表回归](artifacts/archive-attention-test.log) · [列表兼容](artifacts/archive-list-compat-test.log) · [开发版桌面](artifacts/archive-desktop-test.log) · [最终便携版](artifacts/archive-portable-test.log)

| 检查 | 实际证据 |
| --- | --- |
| 完整往返 | 目标 `69a08b8c-a2ed-4c95-85e7-4fbaf6848279` 归档后 Git 工作树引用消失；重启后恢复本地提交 `a976d2705c1a4d9a66ee46862de3ffefc944b446`、暂存区、CRLF 原始字节、未跟踪二进制、忽略文件、空目录及文件换目录状态。原项目已有暂存与未暂存编辑不变，恢复后还能撤销此前应用批次。 |
| 边界保护 | 拒绝旧预览、junction、嵌套 `.git`、assume-unchanged、intent-to-add、锁定工作树及回退 HEAD 后仍仅存在于 reflog 的提交。备份损坏时恢复不创建工作树；目标路径被用户占用时保留其文件。 |
| 中断恢复 | 注入归档移除后确认保存失败、恢复完成后确认保存失败；重启不重放操作，核对匹配才确认。恢复后用户新编辑会阻止确认。备份过程中出现新文件时保留工作树和备份，核对后取消未完成归档。 |
| 真实桌面 | 开发版目标 `751187e4-26f4-4578-8946-319b32518dce`、最终便携版目标 `39ee14c4-ac10-43a2-b0ad-086f33b4bbfb` 均通过归档、关闭窗口、重开查看验收记录及恢复。便携版归档中断后在“需要处理”显示“归档待核对”，点击核对后目标退出该筛选且工作树保留。 |
| 生命周期与运行时 | 最终便携版关闭桌面 PID `4820` 后后台 PID `14484` 继续完成演示；重开连接同一后台。代码验收使用包内 Node，`agent.cmd` 与桌面连接同一后台。 |

首次桌面归档测试的恢复等待超时来自测试把列表摘要当作完整目标、得到空工作树路径，已改为读取 `status`；修正后开发版及便携版均通过。独立 UI 复核提出归档中断未纳入“需要处理”筛选，修正并由真实窗口回归后确认解决。截图：[归档预览](artifacts/archive-preview-desktop.png) · [已归档](artifacts/archive-desktop.png) · [窄窗口](artifacts/archive-narrow.png) · [待核对入口](artifacts/archive-attention-desktop.png)。机械检查仅提示既有侧栏颜色与字体声明差异，本轮未更改 CSS 或视觉体系。

本地交付在 `artifacts\Xucheng-Agent-0.1.1-win-x64\`，ZIP、源码 ZIP 与 SHA-256 同在 `artifacts`。归档文件和测试现场未纳入发布包。没有新增外部依赖，也没有标记或删除用户既有目录。

限制：仅归档已完成的普通 detached 代码工作树；不处理链接、子模块等明确拒绝的状态。归档保存所有普通忽略文件，可能含私有内容，保存在本机数据目录。它不压缩/自动删除副本，不承诺节省磁盘；验收与撤销报告保留原位置，恢复依赖完整数据目录和原仓库。部分文件移除/恢复中断时保留现场，需按备份人工核对，不自动覆盖未知内容。尚未做大规模仓库、磁盘掉电、并发外部写入及跨机器迁移验收；校验不等于外部文件锁。真实线上模型、签名安装包及正式发布仍待后续。

### M4 桌面与发布验收（2026-12-12）

Windows x64、PowerShell 7.7.0、Node.js 26.13.1、Git 2.56.0.windows.4。后台全量 **20/20 通过**，开发版和 Windows 便携版各 **1 项完整桌面流程通过**；流程中的模型服务是本机 Chat Completions 模拟端点，其余窗口、IPC、后台、文件和验收命令均真实运行。语法检查覆盖 27 个 JS 模块，`git diff --check` 通过。

```powershell
. .\scripts\project-env.ps1
npm.cmd ci --no-audit --no-fund
npm.cmd run setup:desktop
npm.cmd test
npm.cmd run test:desktop
npm.cmd run dist:win
node .\scripts\check-desktop.mjs '.\artifacts\Xucheng-Agent-0.1.0-win-x64\Xucheng Agent.exe'
```

[后台全量日志](artifacts/m4-core-test.log) · [开发版桌面日志](artifacts/m4-desktop-test.log) · [便携版桌面日志](artifacts/m4-portable-test.log) · [构建日志](artifacts/m4-build.log)

| 验收项 | 实际结果 |
| --- | --- |
| 关闭与重开客户端 | 开发版关闭桌面 PID `38592`，后台 PID `28504` 继续完成目标 `f0d69b87-ca50-4be1-a6d9-6a63b5741d94`；重开连接同一 PID。便携版关闭 PID `33576` 后，后台 PID `372` 完成目标 `bc4d0298-e764-4a2e-b678-80c805407e13`，重开同样连接原后台。 |
| 包内运行时与 CLI | 便携版清除开发 Node 路径提示后启动，真实验收输出中的 `process.execPath` 与包内 `resources/runtime/node.exe` 匹配。`agent.cmd status` 与桌面返回同一后台 PID。 |
| 从界面交付代码 | 创建目标、读取真实验收输出、选择文件、预览、应用、撤销、补充要求、继续和完成均由实际界面操作。用户后续编辑阻止撤销，内容保留；新要求阻止按旧验收完成，下一轮收到说明。 |
| 结果未知的请求 | 模型请求悬挂时从界面暂停，填写核对说明后继续；新会话收到 `reconciled` 记录并完成。模型端点共收到 4 次请求。 |
| 设置与隔离 | 加密文件中不包含明文测试密钥；重开设置不返回密钥。运行中的后台阻止配置替换。页面无 `require` / `process`，仅暴露指定 IPC 操作。 |
| 键盘及并发输入 | Space 勾选文件、异步加载差异后焦点仍在同一文件；刷新保留目标导航焦点。提交后立即关闭旧表单并打开新草稿，旧响应不会关闭或清空新草稿。 |
| 视觉与尺寸 | 检查真实 1360px 窗口及 780px/390px 渲染，未出现文档横向溢出。原生窗口最小宽度 760px，390px 是附加适配检查。独立复核三项修正已全部确认解决。 |

截图：[文件审查](artifacts/m4-review.png) · [真实验收](artifacts/m4-checks.png) · [中断核对](artifacts/m4-recovery.png) · [设置](artifacts/m4-settings.png) · [键盘焦点](artifacts/m4-focus.png) · [窄窗口](artifacts/m4-narrow.png)。

本轮先复现并修复：`dialog` 关闭事件延迟到新表单打开后清空新表单；旧提交返回关闭后来打开的草稿；文件列表及目标列表刷新丢失键盘焦点。机械设计检查只发现对话框彩色阴影，已替换中性阴影；深色侧栏焦点改为 `#f2bd72`，独立复核测得对背景 7.34:1、对选中面 4.94:1。相关回归加入 `scripts/check-desktop.mjs`。

Electron 包本身安装成功，但上游运行文件下载在本机未完成；本次复用相邻原型中相同版本 44.9.3 的分发文件，版本和两处 EXE 的 SHA-256 一致（`61f45e6f522c666c6156222680712870b38f3a4acbd2e847b987f53ddb613544`）。GitHub 探测遇到证书吊销服务离线错误。未关闭 TLS 校验；新机器从官方地址的完整下载过程仍待验证。`setup:desktop` 保留上游安装器的摘要校验与项目内缓存路径。

M4 当时交付为本地未签名预览版，源码采用 MIT，第三方许可随包保留；后续 0.1.1 手动归档见上文。线上 API 质量、成本和可靠性尚未实测；系统沙箱、自动清理、可调并发、大型仓库和复杂 Git 场景仍有 M3 所列限制。Windows 安装器、自动升级、正式品牌、外部发布及 Hermes 对照尚未验收。

### M3 全量回归（2026-12-12）

本次接续先核对未提交代码和原聊天中断位置，基线全量 17 项通过。最终环境为 Windows x64、PowerShell 7.7.0、Node.js 26.13.1、Git 2.56.0.windows.4；仍使用本机 HTTP 模拟模型 `fixture-chat`。CLI、独立后台、Git、验收命令、文件锁与进程中断均实际执行，补丁写入后的状态保存故障使用异常注入。

```powershell
. .\scripts\project-env.ps1
New-Item -ItemType Directory -Force artifacts | Out-Null
npm.cmd test 2>&1 | Tee-Object -FilePath .\artifacts\m3-process-test.log
# 只复测代码任务时：node --test test/code.test.mjs
```

最终 **20 项通过、0 项失败**，约 202 秒：M3 7 项、M1 5 项、M2 8 项。另运行 `node src/cli.mjs --help` 及 `src/`、`test/` 中 20 个模块的 `node --check`，均通过；`git diff --check` 通过。[全量输出](artifacts/m3-process-test.log) · [代码回归](test/code.test.mjs)

| 验收项 | 实际结果 |
| --- | --- |
| 目标隔离、失败修复与换会话 | 目标 `df1a9dfd-35d4-44e0-b5bb-5af85e06d5f9` 在独立 worktree 中先写 `41`，真实命令退出 `3`；收到失败输出后改成 `42`，验收退出 `0`。一轮上限使该目标经过 4 个会话。另一个目标工作树隔离，原仓库已有暂存与未暂存内容不变。 |
| 审查、应用与用户编辑保护 | 过期预览被拒绝，原仓库选中文件已有修改时不应用。正常应用新增文件后，用户编辑及暂存操作均阻止撤销；恢复现场后只撤销所选批次，其他暂存内容保留。 |
| 无效修改及超时 | 拒绝过期文件摘要、`../` 越界和 junction 路径写入。挂起的验收命令到时被终止，保存 `reason=timeout` 和失败结果，确认 PID 已退出。 |
| 后台强杀 | 强杀后台 PID `16084`，验收子进程 PID `9500` 随后退出。重启保留同一目标和工作树，状态 `blocked`，普通 `resume` 被拒绝；工作进程写下 `cancelled` 报告，重启后可读到。 |
| 暂停与继续 | 暂停后验收 PID `24012` 和工作进程 PID `2044` 均退出；工作进程活着时持久状态的恢复检查拒绝继续。等待后台保存取消报告后，CLI 带核对说明继续，新会话收到取消记录并沿用原工作树，通过验收和 `finish`。 |
| 应用与撤销的中断恢复 | `core.autocrlf=true` 下应用新增文件得到 CRLF，故障注入阻断随后确认保存；未知编辑会阻止 `reconcile`，恢复预期文件后成功确认。已有 LF 文件修改/删除后撤销，原始字节与暂存内容完全恢复；再次故障注入阻断撤销确认，重启核对成功。损坏的原始备份会在写入前阻止撤销。 |
| 完成前重新核对 | `review` 后新增说明会阻止 `finish`，必须先 `resume`，模型收到新说明。验收后的文件变更也被拒绝。未改变 Git 差异、但由忽略文件触发的真实验收失败仍被重新执行捕获，记录退出 `8` 并进入 `blocked`；恢复后可继续完成。 |
| 既有 M1/M2 行为 | 客户端退出后后台推进、强杀恢复、暂停跨重启、排队及文件锁通过。服务要求等待 3 秒，实际间隔 3036 毫秒，暂停和后台重启后仍沿用原会话；会话切换、失败预算、用户补充及旧存档兼容均通过。 |

新增回归在修复前分别复现原文件换行损失和新增要求被跳过，见 [修复前记录](artifacts/m3-regression-before.log)；修复后三项针对性回归通过，见 [修复后记录](artifacts/m3-regression-after.log)。首次暂停用例把“子进程已退出”误当作“后台已结束处理”，断言收到的是退出保护提示；已改为等待取消报告保存，并让取消路径跳过差异生成，针对性复测及最终全量均通过。[暂停及撤销复测](artifacts/m3-pause-test.log)

当前限制与未验证项：

- 未调用真实线上模型，API 可用性、线上质量与长任务成本未实测；M3 验收命令是真实执行，模型响应是模拟数据。
- 当前代码操作面向普通 UTF-8 文本；大型仓库、二进制编辑、自定义 Git clean/smudge 过滤器、子模块和复杂属性组合未做兼容验收。工作树从 HEAD 建立，依赖安装与原项目未提交内容需按任务准备。
- 应用前后的独立核对不能代替外部编辑器的文件锁；不要在应用/撤销过程中同时修改选中文件。部分写入中断时保留记录供人工核对，不自动重放。旧应用批次没有原始备份时保留反向补丁路径，但必须通过恢复后摘要检查才确认撤销。
- `finish` 验证目标工作树，不代表原项目合并后的集成测试通过。M3 当时尚无归档入口，后续 0.1.1 已增加手动归档和恢复，报告与撤销备份保留。本次测试临时仓库已按 Git worktree 接口解除并清理，没有标记待删除目录。
- M3 当时的待办包括桌面客户端、Windows 包及整体许可；这些已在上方 M4 中完成本地预览交付。当前仍同时运行 1 个目标，可调并发和 Hermes 同条件比较尚未完成。

### M2 全量回归（2026-12-12）

本机 Windows x64、Node.js 26.13.1、内置 Undici 8.12.4，Git 2.56.0.windows.4。项目用 `.node-version` 固定复测用 Node 版本。模型端点是本机 HTTP 模拟服务，模型 ID 为 `fixture-chat`。客户端、后台、网络请求、Git 读写和进程中断均在真实进程中运行。已核对官方 Chat Completions 接口文档，尚未使用真实密钥验证线上模型。[官方接口文档](https://api-docs.deepseek.com/api/create-chat-completion)

```powershell
. .\scripts\project-env.ps1
New-Item -ItemType Directory -Force artifacts | Out-Null
npm.cmd test 2>&1 | Tee-Object -FilePath .\artifacts\m2-process-test.log
```

12 项通过，0 项失败，包含原有 4 项 M1 进程回归。[本机完整输出](artifacts/m2-process-test.log) · [模型回归用例](test/model.test.mjs)

| 验收项 | 实际结果 |
| --- | --- |
| 限流、暂停和重启 | 端点要求等待 3 秒。PID `12564` 遇到 429，暂停并重启为 PID `35328`，实测两次请求间隔 3033 毫秒。重试沿用会话 `779c67ff-5582-4f0b-a5e3-a7040c497a0f` 和既有首轮答复。另一个用例让已暂停目标越过截止时间且其他目标继续执行，请求数到手工恢复前始终为 1。 |
| 双重换会话 | 目标 `6a740884-5fc8-4d9d-8321-dc81adc9bfac` 在一轮上限后从会话 1 转到 2，服务报告上下文耗尽后转到 3。新会话收到原目标、验收条件、最新补充、已有进度、错误和下一步。后台查到两个变更路径，测试用真实 Git 差异独立重算摘要，并核对暂存内容及既有文件。 |
| 预算与完成条件 | 对 503，零次额外重试发 1 次请求，额外一次发 2 次，持续模式在第 3 次成功。401 和账户配额型 429 在持续模式下各发 1 次即停止。模型返回无效格式会消耗轮数和重试预算。自报完成但正文缺指定文本时，下一轮收到实际失败记录，修正后才标记完成。 |
| 进度停滞 | 相同 `working`、工作区和用户补充连续出现时按失败退避。增加回归前，测试端点收到了多余的第 4 次请求。修正后在额外重试一次的设置下共发 3 次请求，只保留 1 条进展检查点，最终进入 `blocked`。 |
| 结果不明与中途补充 | 请求发出后强制终止后台，重启保留同一 `inFlight`，普通继续被拒绝。写入核对说明后才发起新会话。暂停时迟到的响应未覆盖状态或检查点。另测请求途中加入新要求后，后台再次核对并取得新正文。 |

首次集成测试有一次等待工作区交接超时，单项复测通过。该用例已改为由模拟端点显式等待测试写入补充，再返回换会话错误。上表记录的是改后全量回归。

### M1 首次进程验收（2026-12-12）

首次验收在 Windows x64（系统版本 10.0.26300）和 Node.js v26.13.1 上运行 `npm.cmd test`，当时只包含 M1 的四项用例。测试从 CLI 启动独立后台，每次 CLI 调用另起进程，数据保存在 `scratch\` 下的独立目录。以下命令可单独复测 M1。

```powershell
. .\scripts\project-env.ps1
New-Item -ItemType Directory -Force artifacts | Out-Null
node --test test/daemon.test.mjs 2>&1 | Tee-Object -FilePath .\artifacts\m1-process-test.log
```

本次结果为 4 项通过、0 项失败。完整进程测试在 [test/daemon.test.mjs](test/daemon.test.mjs)，本机运行输出在 [artifacts/m1-process-test.log](artifacts/m1-process-test.log)。证据中的步骤时间使用 UTC。

| 场景 | 本项目实际观察 |
| --- | --- |
| 所有客户端退出再重连 | 提交进程在 `16:31:58.848Z` 退出，目标 `e67867ed-b729-4ea7-afce-967b8746254b` 的两步分别在 `16:31:59.840Z` 和 `16:32:00.854Z` 由后台 PID `23300` 写入。在此期间测试只读取磁盘。新 CLI 通过同一 ID 取出结果，测试独立重算了摘要并确认匹配。正常停止并重启后记录一致。 |
| 运行中强制终止 | 目标 `112a4340-0764-4d1f-8b7e-45b8c58cb490` 落下第一个检查点后，测试强制终止 PID `16368` 并确认进程已退出。新后台 PID `30652` 完成第二步。首个检查点的 PID、时间和结果逐项一致，最终正好有两条记录。 |
| 暂停跨重启 | 同批目标 `98b010f0-eefd-4933-98e0-f994084850d9` 在第一步后暂停。后台重启且另一目标完成后，它的状态仍为 `paused`，整条记录与暂停时相同。手动 `resume` 后才完成第二步。 |
| 并发启动、排队和失败 | 三个同时启动的 CLI 返回相同后台 PID。验证了排队目标的暂停和继续，以及释放执行位后的自动推进。无效参数、未知目标和已完成目标的继续请求均返回非零退出码。模拟写盘失败后目标列表仍为空。损坏的 JSON 使后台启动失败并保留原文件，还原存档后可再次启动。 |

另用两个独立 PowerShell 进程验证了关闭整个提交终端的情形。第一个终端提交时检查点为空，退出后 PID `35516` 完成两步。第二个终端查到同一目标 `e6796865-98a9-4612-bfc8-d8d409d1051a` 并显式停止了后台。保留的复查现场在 `scratch\m1-terminal-a05fea3227c643128f9029280d3c0df8\goals.json`。

项目环境脚本将临时目录、npm 缓存和默认数据目录分别指向 `scratch\tmp`、`scratch\npm-cache` 和 `data\`。M1 的进程与磁盘测试使用两步演示执行器，M2 的模拟服务覆盖跨会话与限流，M3 已运行真实代码验收命令。线上模型质量、机器并发能力和与 Hermes 的同条件对比仍待后续验证。

## 下一步可直接执行

0.3.21 接手时先在项目根目录运行 `. ./scripts/project-env.ps1`，再核对 Git 和两个公开 main。可执行 `& ./artifacts/verify-0.3.21.ps1` 和 `node scratch/write-052-release.mjs --all-local` 核验本版。用 `node scratch/052-live.mjs --inspect` 离线核对指定目标。下一步对照 Hermes 与 DeepSeek Harness，在重复请求已缩减的文件时提供可用的补读范围，并验证重启或文件变化后按当前版本继续。[本机入口](artifacts/Open-Coding-0.3.21.cmd)

0.3.20 接手先核对 Git 状态和两个公开 main，在项目根目录打开终端，运行 `. ./scripts/project-env.ps1`。用 `& ./artifacts/verify-0.3.20.ps1` 核对两个压缩包，`node scratch/write-051-release.mjs --cases-only` 校验本机案例。重放可用 `node scratch/051-native/native.mjs -recheck1`、`node scratch/051-plan/plan.mjs 0.3.20 -recheck1`、`node scratch/051-withdrawn-check.mjs 0.3.20 -recheck1`。重复运行请用新后缀保留原件。用 `node scratch/051-live.mjs --inspect` 离线核对 047 轮原目标。指定服务确认支持当前接入方式且私有网关空闲后，用 `node scratch/051-live.mjs --continue-checked` 接续真实任务，核对真实跨段工具调用、测试覆盖与费用。日常入口为 [Open-Coding-0.3.20.cmd](artifacts/Open-Coding-0.3.20.cmd)。

0.3.19 接手先核对 Git 状态和两个公开 main。在同一 PowerShell 运行 `. ./scripts/project-env.ps1`，再用 `& ./artifacts/verify-0.3.19.ps1` 核对两个 ZIP，用 `node scratch/write-050-release.mjs --cases-only` 检查本机证据。可用 `node scratch/050-native/native.mjs 0.3.19 -recheck2`、`node scratch/050-plan/plan.mjs 0.3.19 -recheck2`、`node scratch/050-recovery-recheck1.mjs 0.3.19 -recheck2` 在新目录复演，重复运行应更换后缀。用 `node scratch/050-live.mjs --inspect` 离线核对 047 轮原目标。待服务方确认支持当前官方客户端的接入方式，在私有网关空闲时用 `node scratch/050-live.mjs --continue-checked` 继续原任务，比较实际交接、工具执行、独立验算和费用。日常入口与验收目标分别使用独立数据目录。

0.3.18 接手先核对工作树和两个公开 main，在同一 PowerShell 运行 `. ./scripts/project-env.ps1`。用 `& ./artifacts/verify-0.3.18.ps1` 核对两个压缩包。本机可用 `node scratch/049-plan.mjs 0.3.18 -recheck1`、`node scratch/049-native/native.mjs -recheck1`、`node scratch/049-desktop-recheck1.mjs 0.3.18 -recheck2` 重放长规划、原生换段和桌面回看，重复演练更换后缀。用 `node scratch/049-live.mjs --inspect` 离线核对 047 轮原目标。指定上游确认支持当前接入方式后，在私有网关空闲时用 `node scratch/049-live.mjs --continue-checked` 验证实际续跑、工具调用、换线程、独立验算及计费。日常编程入口与验收目标分开存放。

0.3.17 接手先加载 `. ./scripts/project-env.ps1` 并核对 Git 状态。可用 `& ./artifacts/verify-0.3.17.ps1` 校验 ZIP，以 `node scratch/048-chat.mjs`、`node scratch/048-native/native-recheck1.mjs 0.3.17 -recheck2` 和 `node scratch/048-stall.mjs -recheck1` 在新目录重放本机案例，复演时使用未占用的报告后缀。`node scratch/048-live.mjs --inspect` 用新版包离线核对 047 轮真实目标。指定服务确认支持当前接入方式后，在私有网关空闲时，用 `node scratch/048-live.mjs --continue-checked` 接续原中型任务并记录真实结果。日常编程入口与验收目标各自使用独立数据目录。

0.3.16 接手先核对工作树、版本和两个公开 main，加载 `. ./scripts/project-env.ps1`。用 `& ./artifacts/verify-0.3.16.ps1` 复查压缩包，`node scratch/047-chat.mjs` 和 `node scratch/047-fixture/native.mjs -repeat1` 可在新目录复演本机固定回复，原生案例每次使用新后缀。指定服务确认支持当前官方客户端的接入方式后，可在私有网关空闲时用 `node scratch/047-live.mjs scratch/047-coding-BS12tx --continue-checked` 接续本轮 403 目标。先核对原冻结记录、工作树和命令报告，再比较真实模型的修改及复核与独立验算。保留 `scratch/provider-046-private` 下日常入口所用的实例及所有原始验收材料。

0.3.15接手时先核对Git状态、产品版本和两个公开main，并加载项目环境。`node scratch/write-046-release.mjs --cases-only`只读核对六个已完成控制目标、旧报告副本和真实编码原件，`& ./artifacts/verify-0.3.15.ps1`核对两份正式ZIP与SHA。`artifacts/Start-Real-Coding-0.3.15.ps1`的Start／Status／Checks／Stop用于本机完成案例回看，正常编程从正式桌面或`agent.cmd`进入。指定真实模型在D盘私有Magpie的direct、codexAsSent=true、passErrors=true和MAGPIE_NO_ACCOUNTS=1条件下已成功，原GUI的6次502／EOF原因仍待定位。后续先核对两套配置的实际差异，再用正常入口对新的中型编码任务验证需求追问、持续换段、独立复核及成本，保留本轮原目标与报告。重新执行桌面私有助手时使用新结果后缀，保留已有首次和补验记录。

0.3.14后续归档验收接手时核对当前Git状态和两个公开main，先加载项目环境。`scratch/audit-045-archive.mjs`默认使用正式0.3.14包，`--app`及`--runtime`可选择源码，`--suffix source`保留独立结果。`scratch/audit-045-long.mjs`重做每段3轮的长规划、实际工具失败修复、归档恢复及第二周期来源读取。保留旧包、报告、原目标和归档副本。工作树HEAD与goal.base一致的目标可继续编码，本地提交的归档／恢复保留成果，继续编码沿用现有HEAD守护。后续可根据新的真实任务核对目标变更和归档中的中断现场，真实线路有新可用性证据后接续原真实目标。

0.3.14接手时核对Git状态、版本、本地HEAD与两个公开main，先加载项目环境。`scratch/audit-044-origins.mjs`和`audit-044-receiver-check.mjs`用`--app`、`--runtime`、`--expect-origins`重做直接和首接手工具／自动验收中断；`scratch/audit-044-plan.mjs`用`--expect-origin`重做两种复核设置下3周期规划；正式包通过其resources/app与runtime/node选择。保留所有before、新来源快照、原工作树和报告，旧unknown资料继续保持。后续依据实际编码任务再检查来源记录和历史报告在归档／恢复及大型任务中的兼容边界。真实线路继续使用指定完整模型，最近实际请求为404／model_not_found，待新的可用性证据后接续原目标。

0.3.13接手时核对Git状态、版本、本地HEAD与两个公开main，先加载项目环境。`scratch/audit-043-worker.mjs`用`XUCHENG_WORKER_APP`、`XUCHENG_WORKER_NODE`和`XUCHENG_WORKER_EXPECT=allowed`选择源码或正式包，重做报告有效／损坏及真实命令运行场景。`scratch/audit-043-history-after.mjs`重做两种复核设置下的五次继续及旧报告结果核对。保留所有before、snapshot初次脚本和原存档。后续核对普通finish报告在模型目录和正文的来源，当前该字段缺省，依据原存档可证明的执行事实补齐并验证跨段、规划、复核及首轮中断恢复。真实线路继续使用指定完整模型，最近实际请求仍为404／model_not_found。

0.3.12接手时核对Git状态、版本、本地HEAD与两个公开main，先加载项目环境。`node scratch/audit-042-finish-after.mjs`重新生成源码3场景，位置参数传正式`artifacts/Xucheng-Agent-0.3.12-win-x64`重做包内CLI、Node和后台演练。`node scratch/finish-view.mjs`回看原3个目标的复验变化、原报告和后续稳定完成，`artifacts/Open-Finish-0.3.12.cmd`打开已完成receipt案例。`& ./artifacts/verify-0.3.12.ps1`核对最终两个ZIP、便携目录与SHA。保留初次fixture、before／after、原工作树及存档。后续可核对更长任务中旧finish失败报告跨多次继续执行后的持久回看，以及收尾快照异常时原报告恢复，依据正常入口复现再实施。真实线路仍限`xingchiapi/gpt-6.3-astra`，当前元数据与0.3.10相同，最近实际请求为404／model_not_found，待新可用性证据后继续原真实目标。

0.3.11接手时核对Git状态、版本、本地HEAD与两个公开main，先加载项目环境。交接演练脚本位于`scratch/audit-041-handoff/verify-recent-edits.mjs`、`verify-reconciled-edits.mjs`和`verify-long-segment.mjs`，设置`XUCHENG_HANDOFF_BUILD`为正式包可重做包版4场景。`node scratch/audit-041-quality-after.mjs artifacts/Xucheng-Agent-0.3.11-win-x64`重做6个暂存忽略与基线恢复场景。`node scratch/continuation-view.mjs`回看10个原持久目标，`artifacts/Open-Continuation-0.3.11.cmd`打开最近编辑交接案例，`& ./artifacts/verify-0.3.11.ps1`核对最终包。保留本轮案例、工作树和报告。后续优先用正常CLI复现完成前finish报告在验收中差异变化时的摘要绑定和历史说明，现仅有源码观察记录，尚未用运行结果验证。真实服务最新证据仍为0.3.10指定完整模型的404／model_not_found，待线路有新的可用性证据后接续原目标。

0.3.10接手时核对Git状态、版本、本地HEAD和两个公开仓库的main，先加载项目环境。`node scratch/delivery-case.mjs`及`node scratch/delivery-materials.mjs`只读导出源码已保存现场，附加正式`artifacts/Xucheng-Agent-0.3.10-win-x64`可重做包版编码演练。`node scratch/delivery-view.mjs`回看两个持久目录，`artifacts/Open-Delivery-0.3.10.cmd`打开4个已完成交付目标。`& ./artifacts/verify-0.3.10.ps1`复查两个ZIP、便携目录、源码和SHA。真实模型仍限`xingchiapi/gpt-6.3-astra`，最新as-sent／errors=pass正常编码目标`c09b3439-1868-43aa-865d-07eab41ebf17`受上游404／model_not_found阻塞。指定线路恢复后从其原目标继续，核对首次失败、局部修复、工具报告、自动交接、独立复核和独立验算，保留原工程与记录。

0.3.9接手时核对Git状态、版本、两个公开仓库main与本节实际验收。先加载项目环境。`node scratch/reads-case.mjs` 和 `node scratch/reads-metering.mjs` 只读核对已保存源码案例，附加正式 `artifacts/Xucheng-Agent-0.3.9-win-x64` 可分别重做工具中断读取／17文件与Chat空答复／原生计量的包版演练。`node scratch/reads-view.mjs` 从正式包回看当前持久记录，`artifacts/Open-Reads-0.3.9.cmd` 打开已完成读取和文件演练。`& .\artifacts\verify-0.3.9.ps1` 复查包内容与SHA。真实线路仍限 `xingchiapi/gpt-6.3-astra`，原Magpie0.1.7900／指定供应商元数据与0.3.8相同，最近真实编码目标 `29f2dc0b-9d7c-44be-9799-bfafce2a63b4` 的model_not_found阻塞待新可用性证据后接续。

0.3.8 接手时核对当前 Git 状态、版本、公开仓库 main 与本节实际验收。先加载项目环境。`node scratch/confirmation-files.mjs` 读取源码已保存的文件核对案例，附加 `artifacts/Xucheng-Agent-0.3.8-win-x64` 可重做包版；`node scratch/confirmation-native.mjs 'artifacts/Xucheng-Agent-0.3.8-win-x64'` 重做官方 Codex 加本机固定响应的10场景。两脚本生成新的隔离案例，原记录继续保留。`node scratch/confirmation-view.mjs` 使用正式包回看当前文件与原生计轮案例，`artifacts/Open-Confirmation-0.3.8.cmd` 打开已完成的文件核对案例。`& .\artifacts\verify-0.3.8.ps1` 可复查最终源码、便携文件和SHA。真实编码目标 `29f2dc0b-9d7c-44be-9799-bfafce2a63b4` 使用指定完整ID，在新版Magpie0.1.7900上仍受供应商model_not_found阻塞。指定路由可用后可通过正常代码入口继续已有目标，核对请求、原生轮次、工具报告、自动交接与独立验算。

0.3.7 接手时核对 `git status -sb`、版本、当前提交、GitHub 与 Gitee 的 `main` 和本节实际验证。`node scratch/recovery-case.mjs` 重做两次工具暂停、重启核对及在途修订的持续编码演练，包版附加正式便携目录。`node scratch/recovery-view.mjs` 回看保存记录，包版传入 `artifacts/Xucheng-Agent-0.3.7-win-x64`，`artifacts/Open-Recovery-0.3.7.cmd` 打开 16 次答复的 Windows 案例。完整文件及 SHA 可用 `& .\artifacts\verify-0.3.7.ps1` 复查。真实模型测试使用上文的项目内 Portable、独立地址与 direct，完整 ID 仍为 `xingchiapi/gpt-6.3-astra`。`node scratch/recovery-real-037.mjs` 可直接通过正常编码入口验证编码、目录／报告读取、跨段、独立复核及独立验算，`node scratch/provider-037-portable.mjs` 用于独立诊断网关和 Codex 请求。当前真实编码目标为 `09dd2cc3-cc6a-4e4f-9d46-751363145348`，明确阻塞是指定供应商的 `model_not_found`，现场与工作树在真实编码报告中。模型目录记录当时状态，实际派发沿用已授权完整 ID。

0.3.3 的真实复核工程可按指定完整模型 ID 继续派发，同时记录模型目录与网关范围。在 `scratch/` 另建隔离工程，沿用 `scratch/engineering-032` 的起点、锁文件、验算器。通过新版桌面新建编程对话，选择项目、`npm test`、按锁安装、构建、每段 2 轮并启用独立复核。先观察模型能否自主发现大整数边界和受影响调用方，逐条核对 Magpie 请求及原生线程回执。检查退回后是否补测、局部修复、复审并复验。将结果与独立验算器对照。原有对话使用原设置，保留样例和记录。

接手时核对 `git status -sb`、`git log -2 --oneline` 和远端 `main`。真实模型测试仅限上文指定的 Magpie 测试服务。先核对 `xingchiapi-测试`、`api.xingchiapi.com` 和 `xingchiapi/gpt-6.3-astra` 是否已恢复。恢复后打开 [原对话](artifacts/Open-Shipping-0.3.2.cmd) 点“继续执行”即可接续已有的精度追问。亦可在项目环境下对原样例运行 `node scratch/engineering-follow.mjs '.\artifacts\Xucheng-Agent-0.3.2-win-x64\Xucheng Agent.exe' --resume`。核对先失败、再局部修复、构建与验收，运行 `node scratch/engineering-audit.mjs <工作树>` 和 `node scratch/precision-audit.mjs <工作树>`，再做桌面复验。保留已有对话、测试现场、归档副本和验收报告。

后续每次交接记录“本次实现及所在文件、运行过的命令与结果、未通过或未验证项、下一项可以动手的工作”。如有中断，以当前 Git 工作树、测试产物和持久状态重建事实。
