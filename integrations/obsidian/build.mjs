import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { transform } from 'esbuild';

const root = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(root, '../..');
const output = path.join(root, 'LatentK Notebook');
const manifest = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
const tokens = (await readFile(path.join(site, 'src/styles/tokens.css'), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
const source = await readFile(path.join(root, 'src/theme.css'), 'utf8');
const declarations = (selector) => {
  const block = [...tokens.matchAll(/([^{}]+)\{([^{}]+)\}/g)].find((m) => m[1].trim() === selector);
  if (!block) throw new Error(`Site palette not found: ${selector}`);
  const values = [...block[2].matchAll(/--([\w-]+):\s*([^;]+);/g)];
  const hex = values.find(m=>m[1]==='pen')[2];
  const [r,g,b] = hex.match(/[a-f0-9]{2}/gi).map(s=>parseInt(s,16)/255);
  const max=Math.max(r,g,b), min=Math.min(r,g,b), diff=max-min, light=(max+min)/2;
  const hue=diff===0?0:((max===r?(g-b)/diff+(g<b?6:0):max===g?(b-r)/diff+2:(r-g)/diff+4)*60);
  const saturation=diff===0?0:diff/(1-Math.abs(2*light-1));
  return values
    .filter((m) => /^(paper(?:-2)?|erased|pencil(?:-\d+)?|marker|pen|postit(?:-[23])?|tape)$/.test(m[1]))
    .map((m) => `  --lk-${m[1]}: ${m[2]};`).join('\n') + `\n  --accent-h: ${hue.toFixed(3)};\n  --accent-s: ${(saturation*100).toFixed(3)}%;\n  --accent-l: ${(light*100).toFixed(3)}%;`;
};
const extendedLight = `
  --color-red: #aa363f; --color-orange: #9c5915; --color-yellow: #8c6b10;
  --color-green: #2b7549; --color-cyan: #247789; --color-blue: #3b4f9e;
  --color-purple: #74549d; --color-pink: #a83b68;
  --color-red-rgb: 170,54,63; --color-orange-rgb: 156,89,21; --color-yellow-rgb: 140,107,16;
  --color-green-rgb: 43,117,73; --color-cyan-rgb: 36,119,137; --color-blue-rgb: 59,79,158;
  --color-purple-rgb: 116,84,157; --color-pink-rgb: 168,59,104;`;
const extendedDark = `
  --color-red: #ef8d96; --color-orange: #f0ae68; --color-yellow: #ddc775;
  --color-green: #7fbf9a; --color-cyan: #80c2d0; --color-blue: #8ea2e8;
  --color-purple: #bea0df; --color-pink: #e691b5;
  --color-red-rgb: 239,141,150; --color-orange-rgb: 240,174,104; --color-yellow-rgb: 221,199,117;
  --color-green-rgb: 127,191,154; --color-cyan-rgb: 128,194,208; --color-blue-rgb: 142,162,232;
  --color-purple-rgb: 190,160,223; --color-pink-rgb: 230,145,181;`;
const palette = `body.theme-light {\n${declarations(':root')}\n${extendedLight}\n  color-scheme: light;\n}\nbody.theme-dark {\n${declarations("html[data-theme='dark']")}\n${extendedDark}\n  --lk-tape: rgba(255, 236, 150, 0.35);\n  color-scheme: dark;\n}\n`;

// Embed the exact installed website font, retaining its unicode subsets.
// Data URLs make the theme work offline and independent of vault paths.
const fontDir = path.join(site, 'node_modules/lxgw-wenkai-screen-webfont');
let fonts = await readFile(path.join(fontDir, 'lxgwwenkaiscreen.css'), 'utf8');
const urls = [...new Set([...fonts.matchAll(/url\('([^']+)'\)/g)].map((m) => m[1]))];
for (const url of urls) {
  const fontPath = path.resolve(fontDir, url);
  if (!fontPath.startsWith(fontDir + path.sep)) throw new Error('Unexpected font path');
  fonts = fonts.replaceAll(`url('${url}')`, `url('data:font/woff2;base64,${(await readFile(fontPath)).toString('base64')}')`);
}
const banner = `/* ${manifest.name} ${manifest.version} | MIT\n * Built from src/styles/tokens.css and LXGW WenKai Screen.\n * Font: SIL OFL 1.1, see FONT-LICENSE.txt and FONT-NOTICE.txt.\n */\n`;
const css = banner + fonts + '\n' + palette + '\n' + source;
const parsed = await transform(css, { loader: 'css', logLevel: 'silent' });
if (parsed.warnings.length) throw new Error(JSON.stringify(parsed.warnings));
const defined = new Set([...css.matchAll(/(--lk-[\w-]+)\s*:/g)].map((m) => m[1]));
for (const match of css.matchAll(/var\((--lk-[\w-]+)/g)) {
  if (!defined.has(match[1])) throw new Error(`Undefined theme variable: ${match[1]}`);
}
await mkdir(output, { recursive: true });
await writeFile(path.join(output, 'theme.css'), css);
await copyFile(path.join(root, 'manifest.json'), path.join(output, 'manifest.json'));
await copyFile(path.join(site, 'LICENSE'), path.join(output, 'LICENSE'));
await copyFile(path.join(fontDir, 'OFL.txt'), path.join(output, 'FONT-LICENSE.txt'));
await copyFile(path.join(fontDir, 'LICENSE'), path.join(output, 'WEBFONT-LICENSE.txt'));
await writeFile(path.join(output, 'FONT-NOTICE.txt'), 'LXGW WenKai Screen\nSource: https://github.com/lxgw/LxgwWenKai-Screen\nPackaged from lxgw-wenkai-screen-webfont 1.7.0\nWebfont package: https://github.com/chawyehsu/lxgw-wenkai-webfont\nRedistributed without modifying the font files, under SIL OFL 1.1.\n');
await mkdir(path.join(root, 'snippets'), { recursive: true });
for (const name of ['classic', 'green', 'mono']) {
  const snippet = `/* Optional LatentK palette: ${name}. Enable ONE palette snippet at a time. */\n@media screen {\nbody.theme-light {\n${declarations(`html[data-palette='${name}']`)}\n}\nbody.theme-dark {\n${declarations(`html[data-theme='dark'][data-palette='${name}']`)}\n}\n}\n`;
  await writeFile(path.join(root, 'snippets', `latentk-${name}.css`), snippet);
}
await writeFile(path.join(root, 'snippets/latentk-plain-paper.css'), '/* Optional: turn off the dotted paper. */\nbody.theme-light, body.theme-dark { --lk-dots: none; }\n');
console.log(`Built ${manifest.name} ${manifest.version}: ${(Buffer.byteLength(css) / 1024 / 1024).toFixed(2)} MiB, ${urls.length} offline font subsets; CSS parsed without warnings.`);
