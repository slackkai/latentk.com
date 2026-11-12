# 渐进式命令行教程

主线面向读完 `insight/linux-cli` 的 Bash 初学者。`progressive-git` 是平行路线，不要求先读完整个命令行系列。七篇命令行文章使用 `series` 合集导航（`渐进式命令行`，第 1–7 篇），并通过正文链接相接，不新增导航栏或首页学习路径。

## 本轮内容

- `insight/shell-arguments`：复制带空格文件、通配匹配、变量引用、向 find 传递模式。四个参数观察练习。
- `insight/shell-streams`：正常输出与错误分流、退出状态、管道失败、条件执行。四个通道观察练习。
- `insight/shell-log-pipeline`：筛选、取列、排序计数、保存摘要。四个管道观察练习及可下载原始日志。
- `insight/shell-jobs`：前台等待、暂停与恢复、结束自己的后台作业。三个练习，模拟时钟与进程编号不接触宿主进程。
- `insight/shell-environment`：PATH 查找、导出与临时赋值、子 shell 与 source。三个练习与两份可下载示例程序。
- `insight/shell-scripts`：参数、入口检查、空结果与摘要重跑。三个练习与四份可下载 Bash 脚本。

练习共享 `shell-arguments/attachments/lab` 的模型、场景、逐步任务与界面；字体与正文跳转借用现有 `linux-cli/attachments/lab/frame.js`。修改或取消发布这些依赖前，要一起检查三篇的附件链接。所有资源使用相对地址，支持 GitHub Pages base path。

通用视觉直接引用 `progressive-git/attachments/lab/lab.css`，标题栏、按钮、任务、编辑器、终端和文件卡片使用同样的类名与结构。Git 与命令行任务框都通过 `progressive-git/attachments/lab/task-view.js` 渲染。命令行样式文件只放 `.cli-*` 模型布局，不再单独定义通用组件；调整通用样式时应同时验收两类教程。

每个练习有 2–4 步任务，完成后可跳到正文下一节。管道总览只显示命令、行数和状态，点选任意一段查看输入／输出对照；文件默认折叠，可直接编辑。改变文件不会伪造新的执行结果，管道观察保留上次执行时读到的文本，必须重跑才能更新。引号练习展示输入与参数的对应；通道练习分别展示标准输出与标准错误的目标。新的内容变化会短暂高亮，减少重复全文与多重滚动区域。

后三篇共用 `shell-jobs/attachments/lab` 的有界模型与界面，也直接引用 Git 的样式和任务组件。进程篇面向 Unix 交互式 Bash，模拟时间只由按钮推进；环境篇明确区分当前 shell、上次子程序快照和新窗口来源；脚本模型只运行给定版本，下载源码与 `programs.js` 的字符串逐字核对，并用真实 Bash 比较行为。最长一节有五步，不强行套用第一批的任务数量。

## 内容与练习的核对

`npm test` 自动发现 `attachments/lab/checks.test.js`：验证每个问题的初始失败、可执行解法、输入变化后的重算、引号与通道语义，以及下载日志与场景数据一致。

存在真实 Bash 时，还会在临时目录中比较模拟器与 Bash 的输出、退出状态和结果文件。Windows 默认探测 Git for Windows 的 Bash，其他系统探测 `/bin/bash`；未检测到时这些对照测试会明确跳过。模型只支持正文用到的有限语法，不承诺完整 Bash；不支持的功能应报出模型范围，不能通过模糊容错让错误命令看似成功。

发布前还需 `npm run check`、`npm run build`、`npm run verify`，以及浏览器中的命令执行、提示、重来、输入变化、窄屏与主题检查。构建成功不能替代真实交互验收。

## 后续支线

六篇主线正文与练习已创建。SSH 是有服务器需求时进入的支线，尚未创建公开文章；不把未制作的篇目放入正文链接。
