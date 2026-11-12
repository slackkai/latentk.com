# 从 LatentK 到 Obsidian：设计与行为的对应

核验日期：2026-10-07。网站来源：

- [笔记本语法演示](https://latentk.com/projects/syntax-showcase/)
- [同一本笔记里，组件怎样配合](https://latentk.com/projects/syntax-combinations/)
- [原生 Markdown 的手绘重绘](https://latentk.com/projects/syntax-showcase/markdown/)

同时读取了这些页面对应的仓库 Markdown、`tokens.css`、`global.css`、`markdown.css` 和配色控件。真实应用基线为本机 Obsidian 1.14.4；样式变量和选择器另与该版本的 app.css 核对，应用代码不随主题分发。

## 采用的规则

网站不是一组孤立的卡片。它让正文、补充、状态与来源各有位置；嵌套越深，装饰越少；图片、图注和其他正文不因容器折叠而丢失；链接与触发器各做自己的事。这些规则比逐个照搬页面组件更适合 Obsidian。

| 网站中的形式 | Obsidian 中的实现 | 适配理由 |
| --- | --- | --- |
| 文楷、四套纸张与墨色 | 相同离线字体与配色令牌；浅深色跟随应用 | 字体设置仍由用户控制；代码用等宽字体 |
| 全站点阵背景 | 笔记阅读/编辑表面和原生 Canvas 点阵 | 文件列表、菜单和设置页保留平整底色，降低密集操作的视觉负担 |
| 大幅手绘按钮和硬阴影 | 紧凑控件、小阴影、清晰 hover/focus 和活动标签 | 不旋转应用工具栏、文本行或编辑光标 |
| `:::postit` | 原生 note / info / tip / warning / question callout | 标题、图标、折叠、嵌套和 Markdown 编辑沿用 Obsidian |
| 页边批注 | `[!margin]`；默认留在当前内容流 | 可选 `latentk-margins` 只在足够宽的阅读栏将独立批注放到页边；分栏、嵌套和实时预览仍在流内 |
| 文章脚注进页边 | 原生脚注链接、文末脚注与返回链接 | CSS 主题不能可靠搬动虚拟渲染节点，也不替换应用的导航和悬停预览 |
| `:::fold` | `[!fold]-` / `[!fold]+` | 使用原生 callout 的折叠状态，不增加第二套事件机制 |
| 相片与图注 | `[!photos]` 包住原生图片嵌入与普通说明 | 保留 `![[图片|尺寸]]` 和应用图片行为；不强制倾斜可编辑内容或注入灯箱 |
| 步骤与时间线 | `[!steps]` / `[!timeline]` 包住普通有序列表 | 顺序仍在 Markdown 中；编辑器与列表缩进不被伪计数器覆盖 |
| 书签和印章 | `[!bookmark]` / `[!stamp]`；同时保留原生标签、属性 | 给来源与状态一种纸面形式，不声称主题具备自动抓取网页或计算状态的能力 |
| 荧光笔、红笔删改 | 原生 `==高亮==`、`~~删除~~`、波浪线链接 | 圈词、涂掉答案等需要额外语法或脚本的能力不伪装为主题能力 |
| 两栏与散落相片 | 原生分栏工作区和 Canvas；正文默认单栏 | 任意分栏、DOM 移动会与光标、选择、移动端和虚拟渲染冲突 |
| 代码语言胶带 / 复制 | 胶带化原生 copy-code-button，预留首行空间 | 复制状态与反馈属于应用；不注入替代按钮，也不捏造语言标签 |
| 嵌入页面配色同步 | 原生笔记/图片/PDF/Canvas 嵌入的外围样式 | CSS 无法跨域修改 iframe；PDF 页面的原始颜色不被主题涂改 |

博客的首页导航、阅读进度、CMS、评论、发布与文章索引属于网站职责。Obsidian 的标签页、属性、文件列表、搜索、反向链接、悬停预览、原生折叠与 Canvas 由应用负责。主题只为这些已有入口与状态提供一致的视觉语言。

## 前端展示页的范围

展示页使用同一份发布主题 CSS、相同配色片段和同一组示例 Markdown。笔记切换、原生 HTML 折页、任务勾选、复制、搜索示例和画布示意为真实网页交互。源码视图只显示可复制的原始 Markdown；它不是 CodeMirror，也不宣称重建了 Obsidian 的实时预览引擎。应用内验收证据单独记录。

## 官方行为依据

- [阅读、实时预览与源码模式](https://obsidian.md/help/edit-and-read)
- [callout 的折叠与嵌套](https://obsidian.md/help/callouts)
- [图片、笔记、PDF 与 Canvas 嵌入](https://obsidian.md/help/embeds)
- [主题安装结构](https://github.com/obsidianmd/obsidian-developer-docs/blob/main/en/Themes/App%20themes/Build%20a%20theme.md)
