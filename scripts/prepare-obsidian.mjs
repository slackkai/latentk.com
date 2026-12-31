import { cp, mkdir, readdir, readFile, stat, unlink, writeFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const siteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const obsRoot = path.join(siteRoot, 'integrations/obsidian');
const projectDir = path.join(siteRoot, 'src/content/projects/latentk-notebook');
if (!(await stat(path.join(projectDir, 'index.md')).catch(() => null)) || !(await stat(path.join(obsRoot, 'manifest.json')).catch(() => null))) {
  process.exit(0);
}
const manifest = JSON.parse(await readFile(path.join(obsRoot, 'manifest.json'), 'utf8'));
const zipName = `LatentK-Notebook-${manifest.version}.zip`;
const attachRoot = path.join(projectDir, 'attachments');
const targetZip = path.join(attachRoot, zipName);
const workbenchDir = path.join(attachRoot, 'workbench');

async function mtimeMs(file) {
  try { return (await stat(file)).mtimeMs; } catch { return 0; }
}

async function listFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const out = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await listFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

const sourceFiles = [
  path.join(siteRoot, 'src/styles/tokens.css'),
  path.join(obsRoot, 'manifest.json'),
  path.join(obsRoot, 'src/theme.css'),
  path.join(obsRoot, 'src/showcase.css'),
  path.join(obsRoot, 'src/showcase.js'),
  path.join(obsRoot, 'showcase.html'),
  path.join(obsRoot, 'README.md'),
  path.join(obsRoot, 'ADAPTATION.md'),
  path.join(obsRoot, 'VALIDATION.md'),
  path.join(obsRoot, 'build.mjs'),
  path.join(obsRoot, 'build-showcase.mjs'),
  path.join(obsRoot, 'verify.mjs'),
  path.join(obsRoot, 'package.mjs'),
  path.join(siteRoot, 'scripts/prepare-obsidian.mjs'),
  ...await listFiles(path.join(obsRoot, 'examples')),
];
const newestSource = Math.max(...await Promise.all(sourceFiles.map(mtimeMs)));
const builtReady = Math.min(
  await mtimeMs(targetZip),
  await mtimeMs(path.join(workbenchDir, 'index.html')),
  await mtimeMs(path.join(workbenchDir, 'theme-web.css')),
);

if (builtReady >= newestSource) {
  process.exit(0);
}

for (const script of ['build.mjs', 'build-showcase.mjs', 'verify.mjs', 'package.mjs']) {
  execFileSync(process.execPath, [path.join(obsRoot, script)], { cwd: siteRoot, stdio: 'inherit' });
}

await mkdir(attachRoot, { recursive: true });
for (const existing of await readdir(attachRoot)) {
  if (/^LatentK-Notebook-.*\.zip$/i.test(existing) && existing !== zipName) {
    await unlink(path.join(attachRoot, existing)).catch(() => {});
  }
}
await cp(path.join(obsRoot, zipName), targetZip);

await rm(workbenchDir, { recursive: true, force: true });
await mkdir(workbenchDir, { recursive: true });

// Strip embedded base64 @font-face subsets for the online iframe and borrow the parent page's WenKai font instead.
const fullTheme = await readFile(path.join(obsRoot, 'LatentK Notebook/theme.css'), 'utf8');
const webTheme = fullTheme.replace(/@font-face\s*\{[^}]*\}\s*/g, '');
await writeFile(path.join(workbenchDir, 'theme-web.css'), webTheme);

const showcaseCss = await readFile(path.join(obsRoot, 'src/showcase.css'), 'utf8');
const embedOverrides = `
body.is-embed { padding: 12px; background: transparent; }
body.is-embed .workbench-top .appearance-controls { display: flex; gap: 6px; margin-left: 6px; }
body.is-embed .workbench-top .appearance-button,
body.is-embed .workbench-top .palette-picker > summary { width: 28px; height: 28px; font-size: 15px; box-shadow: none; }
body.is-embed .markdown-preview-view,
body.is-embed .source-pane,
body.is-embed .canvas-wrapper { height: 560px; }
`;
await writeFile(path.join(workbenchDir, 'showcase.css'), `${showcaseCss}\n${embedOverrides}`);

await cp(path.join(obsRoot, 'snippets'), path.join(workbenchDir, 'snippets'), { recursive: true });
await cp(path.join(obsRoot, 'examples/assets'), path.join(workbenchDir, 'examples/assets'), { recursive: true });
await cp(path.join(obsRoot, 'showcase/katex.min.css'), path.join(workbenchDir, 'katex.min.css'));
await cp(path.join(obsRoot, 'showcase/fonts'), path.join(workbenchDir, 'fonts'), { recursive: true });
await cp(path.join(obsRoot, 'showcase/KATEX-LICENSE.txt'), path.join(workbenchDir, 'KATEX-LICENSE.txt'));

const borrowSnippet = `function borrowFonts() {
  let parentDoc;
  try { parentDoc = window.parent !== window ? window.parent.document : null; } catch { return; }
  if (!parentDoc) return;
  const rules = [];
  const absolute = (text, base) => text.replace(/url\\((['"]?)([^'")]+)\\1\\)/g, (match, _quote, url) =>
    /^(data:|https?:|blob:)/.test(url) ? match : \`url("\${new URL(url, base).href}")\`);
  const collect = (list, base) => {
    for (const rule of list) {
      if (rule.type === 5) rules.push(absolute(rule.cssText, base));
      else if (rule.type === 3 && rule.styleSheet) { try { collect(rule.styleSheet.cssRules, rule.styleSheet.href ?? base); } catch {} }
      else if (rule.cssRules) collect(rule.cssRules, base);
    }
  };
  for (const sheet of parentDoc.styleSheets) {
    try { collect(sheet.cssRules, sheet.href ?? parentDoc.baseURI); } catch {}
  }
  if (!rules.length) return;
  const style = document.createElement('style');
  style.dataset.borrowed = 'fonts';
  style.textContent = rules.join('\\n');
  document.head.append(style);
}
borrowFonts();
`;
const showcaseJs = await readFile(path.join(obsRoot, 'showcase/showcase.js'), 'utf8');
await writeFile(path.join(workbenchDir, 'showcase.js'), borrowSnippet + showcaseJs);

const embedHtml = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>LatentK Notebook · 示例笔记库预览</title>
  <link rel="stylesheet" href="katex.min.css">
  <link rel="stylesheet" href="theme-web.css">
  <link rel="stylesheet" href="showcase.css">
  <link id="palette-style" rel="stylesheet" href="snippets/latentk-classic.css" disabled>
  <script defer src="showcase.js"></script>
</head>
<body class="theme-light is-embed">
  <div id="workbench" class="workbench">
    <div class="workbench-top">
      <div class="window-dots" aria-hidden="true"><i></i><i></i><i></i></div>
      <span>LatentK · 示例笔记库</span>
      <button id="search-trigger" type="button" aria-label="搜索示例笔记"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="M15 15l6 6"/></svg><span>搜索示例</span><kbd>Ctrl K</kbd></button>
      <div class="appearance-controls">
        <details id="palette-picker" class="palette-picker"><summary aria-label="选择配色" title="选择配色"><span class="palette-dot"></span><span class="palette-dot"></span><span class="palette-dot"></span></summary><div class="palette-menu"><button type="button" data-palette="blue" aria-pressed="true"><i class="swatch blue"></i>靛蓝 × 赭石</button><button type="button" data-palette="classic" aria-pressed="false"><i class="swatch classic"></i>纸黄 × 红笔</button><button type="button" data-palette="green" aria-pressed="false"><i class="swatch green"></i>墨绿 × 橙</button><button type="button" data-palette="mono" aria-pressed="false"><i class="swatch mono"></i>炭黑 × 紫红</button></div></details>
        <button id="scheme-toggle" type="button" class="appearance-button" aria-label="切换深色" title="切换深色">☾</button>
      </div>
    </div>
    <div class="workspace-grid">
      <aside class="workspace-sidebar"><div class="sidebar-caption">笔记</div><button type="button" class="nav-file-title" data-note="0"><span aria-hidden="true">▤</span>从观察到结论</button><button type="button" class="nav-file-title" data-note="1"><span aria-hidden="true">▤</span>组件怎样配合</button><button type="button" class="nav-file-title" data-note="2"><span aria-hidden="true">▤</span>公式与链接</button><div class="sidebar-caption">连接</div><button type="button" class="nav-file-title" data-note="3"><span aria-hidden="true">⊞</span>想法的画布</button><div class="sidebar-bottom"><span class="brand-mark mini" aria-hidden="true">K</span>一条记录，也能长成网络。</div></aside>
      <div class="note-workspace"><div class="workspace-tab-header-container"><div class="workspace-tab-header is-active"><div class="workspace-tab-header-inner"><span id="tab-name" class="workspace-tab-header-inner-title"></span><span aria-hidden="true">×</span></div></div></div><div class="view-header"><span id="breadcrumb"></span><div class="view-modes" role="group" aria-label="预览模式"><button type="button" data-mode="reading" aria-pressed="true">阅读</button><button type="button" data-mode="source" aria-pressed="false">源码</button></div><button id="panels-toggle" type="button" class="clickable-icon" aria-label="收起侧栏" aria-pressed="false" title="收起侧栏"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 4v16"/></svg></button></div>
        <div id="reading-pane" class="markdown-preview-view markdown-rendered is-readable-line-width"><div class="markdown-preview-sizer"><div id="note-title" class="inline-title"></div><div class="metadata-container"><span>状态 <b id="note-status"></b></span><span id="note-tags"></span></div><div id="note-body"></div></div></div>
        <div id="source-pane" class="source-pane" hidden><div class="source-toolbar"><span>Markdown</span><button id="copy-source" type="button">复制源码</button></div><textarea id="source-text" readonly aria-label="示例笔记的 Markdown 源码" spellcheck="false"></textarea></div>
        <div id="canvas-pane" class="canvas-wrapper" hidden><svg class="canvas-edges" aria-hidden="true"><defs><marker id="edge-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0L6 3 0 6"/></marker></defs><path class="canvas-edge" marker-end="url(#edge-arrow)"/><path class="canvas-edge" marker-end="url(#edge-arrow)"/></svg><div class="canvas-node" data-color="1"><div class="canvas-node-container"><button type="button" class="canvas-handle" aria-label="移动问题卡片，方向键微调">一个问题 <span aria-hidden="true">⠿</span></button><div class="canvas-node-content">同样的输入，为什么得到不同的响应？<span class="canvas-card-tag">问题</span></div></div></div><div class="canvas-node" data-color="6"><div class="canvas-node-container"><button type="button" class="canvas-handle" aria-label="移动记录卡片，方向键微调">从观察到结论 <span aria-hidden="true">⠿</span></button><div class="canvas-node-content">把事实和解释分开。记录环境、版本与条件。<a href="#workbench" class="canvas-note-link">打开这条记录 ↗</a></div></div></div><div class="canvas-node" data-color="4"><div class="canvas-node-container"><button type="button" class="canvas-handle" aria-label="移动检查卡片，方向键微调">下一次检查 <span aria-hidden="true">⠿</span></button><div class="canvas-node-content"><label><input type="checkbox">保持输入一致</label><label><input type="checkbox">补齐环境与版本</label><label><input type="checkbox">比较两组结果</label></div></div></div></div>
      </div>
      <aside class="outline-panel"><div class="sidebar-caption">大纲</div><div id="outline-list"></div><div class="backlink-card"><span>关联笔记</span><button type="button" data-note="1">组件怎样配合 ↗</button></div></aside>
    </div>
    <div class="workbench-status"><span id="view-caption"></span><span>LatentK Notebook · v${manifest.version}</span></div>
  </div>
  <p id="demo-feedback" role="status" aria-live="polite"></p>
  <dialog id="search-dialog"><div class="search-dialog-header"><h2>搜索示例笔记</h2><button id="search-close" type="button" aria-label="关闭搜索">×</button></div><label class="search-label" for="search-input">标题或正文</label><input id="search-input" type="search" placeholder="试试：条件、公式、折页" autocomplete="off"><div id="search-results"></div><p id="search-count" role="status"></p></dialog>
</body>
</html>
`;
await writeFile(path.join(workbenchDir, 'index.html'), embedHtml);
console.log(`Prepared Obsidian project assets: ${zipName} and embedded workbench.`);
