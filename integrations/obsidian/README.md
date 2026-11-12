# LatentK Notebook · 1.2.0

把 LatentK 网站的文楷、靛蓝 × 赭石、点阵纸、不规则描边和便利贴带进 Obsidian。完整主题包含离线字体，浅色和深色随 Obsidian 的基础配色切换，不依赖插件或联网。

## 安装

1. 解压 `LatentK-Notebook-1.2.0.zip`。
2. 把整个 **LatentK Notebook** 文件夹复制到你的笔记库的 `.obsidian/themes/` 中。最后应存在 `.obsidian/themes/LatentK Notebook/theme.css` 和同级的 `manifest.json`，不要多套一层文件夹。
3. 在 Obsidian **设置 → 外观 → 主题** 中选择 **LatentK Notebook**。如果没有出现，重新打开笔记库。
4. 将 `examples/` 中三篇 Markdown、Canvas 文件和 `assets/` 复制进单独的测试笔记库，核对阅读、实时预览、源码、图片和嵌入。保留示例文件之间的同级关系。

文件夹名称与 manifest 的 name 必须一致，安装方式参考 [Obsidian 官方主题教程](https://github.com/obsidianmd/obsidian-developer-docs/blob/main/en/Themes/App%20themes/Build%20a%20theme.md)。这是本地主题包，尚未提交到社区主题目录。

## 外观和可选设置

- **默认**：网站当前的靛蓝 × 赭石，纸色与深色背景来自 `src/styles/tokens.css`。
- **字号**：沿用 Obsidian 外观设置，建议中文长文用 18–19 px；正文行高 1.9，开启“缩减栏宽”时最大宽度为 44 rem。
- **字体**：内嵌网站使用的 LXGW WenKai Screen 子集。如果你已在 Obsidian 中设置了自己的文本或界面字体，该设置优先；清空自定义字体可恢复主题文楷。代码使用系统等宽字体。
- **换配色**：把 `snippets/latentk-classic.css`、`latentk-green.css` 或 `latentk-mono.css` 复制到 `.obsidian/snippets/`，在外观的 CSS 代码片段中启用其中一个。分别对应网站的纸黄 × 红笔、墨绿 × 橙、炭黑 × 紫红。关闭即可恢复默认；配色片段只同时启用一个。
- **关闭点阵**：同样安装并启用 `latentk-plain-paper.css`。
- **强调色**：原生外观设置中的自定义强调色用于实色控件；链接和语义文字保持纸面上可读的墨色。错误、成功按钮的文字独立配对，避免自定义强调色影响删除提示。

标题、链接、引用、代码、表格、任务列表、标签、属性、文件列表、标签页、搜索、菜单和图谱使用 Obsidian 样式变量。原生 `[!note]`、`[!tip]`、`[!warning]`、`[!question]` 等 callout 显示为便利贴，保留折叠控件和嵌套。编辑区不旋转文本或改变光标坐标，纸张纹理只用在笔记区域。

网站的 `:::postit`、`:mark[]`、`:pen[]` 等扩展语法由 Astro 处理，Obsidian 不会自动解析；请使用原生 callout 和 `==高亮==`。这套主题没有增加 Markdown 语法或脚本。PDF 打印样式使用白纸和深色文字。

## 从网站到笔记库

主题参考了网站的《笔记本语法演示》《同一本笔记里，组件怎样配合》和原生 Markdown 演示。内层 callout 自动减少胶带、阴影和边框；原生复制按钮采用胶带外观；点阵用于笔记表面和 Canvas，文件列表、菜单和设置页保持平整。

以下类型使用 Obsidian 原生 callout 解析器，不需要插件：

| 类型 | 用途 |
| --- | --- |
| `[!margin]` | 就近补充条件，嵌套时留在父卡片内 |
| `[!fold]-` / `[!fold]+` | 默认收起 / 展开的折页 |
| `[!photos]` | 包住 `![[图片|尺寸]]` 和普通图注 |
| `[!steps]` / `[!timeline]` | 包住普通有序列表 |
| `[!bookmark]` / `[!stamp]` | 来源与链接 / 状态标记 |

需要独立批注进入页边时，可在笔记 frontmatter 添加 `cssclasses: [latentk-margins]`。页边样式依据当前阅读栏宽度生效，且需要开启缩减栏宽；窄分栏、嵌套卡片、实时预览和悬停预览仍留在内容流中。原生脚注保留文末定义、跳转和返回机制。具体的视觉和行为对应见 [ADAPTATION.md](ADAPTATION.md)。

## 预览与验收边界

解压后直接打开 **showcase.html**。可以切换笔记与配色、展开嵌套折页、勾选任务、复制代码、搜索示例，以及用指针或方向键移动画布示意卡片。主题、字体、公式和示例资源都已离线打包。

源码框显示可选择、复制的原始 Markdown；展示页没有重建 CodeMirror 或 Obsidian 的实时预览引擎。HTTP 环境下可使用剪贴板 API；浏览器若限制本地文件复制，请手动选择源码。实际应用、浏览器视觉和静态逻辑检查分开记录于 [VALIDATION.md](VALIDATION.md)。manifest 最低版本 1.6.0 是变量与功能基线，不代表所有版本已实测。

在仓库根目录运行 `node integrations/obsidian/serve-preview.mjs`，打开输出的本地地址，可通过 HTTP 查看页面。

## 修改与重建

样式源文件是 `src/theme.css`，`build.mjs` 从网站样式令牌和已经安装的字体包生成自包含的 `LatentK Notebook/theme.css`。在仓库根目录运行：

```powershell
node integrations/obsidian/build.mjs
node integrations/obsidian/build-showcase.mjs
node integrations/obsidian/verify.mjs
node integrations/obsidian/check-contrast.mjs
node integrations/obsidian/check-ui-contrast.mjs
node integrations/obsidian/package.mjs
```

生成时检查 CSS 语法与主题内部变量引用；展示页使用 `src/showcase.css`、`src/showcase.js` 和同一组 `examples/` Markdown。打包脚本逐文件核对 ZIP 字节。不会修改网站源码、配置或原有笔记库。主题代码沿用仓库 MIT 许可；字体按 SIL OFL 1.1 分发，许可与来源随主题附带。KaTeX 许可随展示页附带。

`check-ui-contrast.mjs` 在内存中读取本机 Obsidian 1.14.4 的原生 CSS，与主题和配色片段一起检查代表性控件的级联结果；可通过第一个参数指定其他 ASAR 路径。它模拟悬停、焦点、禁用和移动端类，不启动界面、不截图，不等同于真实移动端或社区插件验收。

实现依据：[Obsidian 阅读与编辑](https://obsidian.md/help/edit-and-read)、[原生 callout](https://obsidian.md/help/callouts)、[嵌入](https://obsidian.md/help/embeds)、[字体变量](https://raw.githubusercontent.com/obsidianmd/obsidian-developer-docs/main/en/Reference/CSS%20variables/Foundations/Typography.md)。核验日期：2026-10-07。
