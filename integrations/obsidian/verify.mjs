import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { transform } from 'esbuild';
const root=path.dirname(fileURLToPath(import.meta.url));
const html=await readFile(path.join(root,'showcase.html'),'utf8');
const data=JSON.parse(await readFile(path.join(root,'showcase/notes.json'),'utf8'));
const manifest=JSON.parse(await readFile(path.join(root,'LatentK Notebook/manifest.json'),'utf8'));
assert.equal(manifest.version,JSON.parse(await readFile(path.join(root,'manifest.json'),'utf8')).version);
for(const file of ['LatentK Notebook/theme.css','src/showcase.css',...['classic','green','mono','plain-paper'].map(p=>`snippets/latentk-${p}.css`)]) {
  const parsed=await transform(await readFile(path.join(root,file),'utf8'),{loader:'css',logLevel:'silent'});
  assert.equal(parsed.warnings.length,0,file);
}
const fixture=new JSDOM(html,{url:'http://localhost/showcase.html',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:new VirtualConsole()});
const {window}=fixture;
const doc=window.document;
window.ResizeObserver=class { observe() {} disconnect() {} };
window.matchMedia=()=>({matches:true});
window.HTMLElement.prototype.scrollIntoView=function() {};
window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new window.Event('close'));};
let copied='';
Object.defineProperty(window.navigator,'clipboard',{value:{writeText:async text=>{copied=text;}}});
window.eval(await readFile(path.join(root,'showcase/showcase.js'),'utf8'));
assert.equal(doc.querySelector('#note-title').textContent,'从观察到结论');
assert.equal(doc.querySelector('#source-text').value,data[0].source,'Original source must remain intact');
assert.ok(doc.querySelector('#note-body [data-callout="fold"] [data-callout="note"]'),'Nested callout remains in fold');
assert.match(doc.querySelector('#note-body').textContent,/内容在这里折起来/);
doc.querySelector('.workspace-sidebar [data-note="1"]').click();
assert.equal(doc.querySelector('#note-title').textContent,'组件怎样配合');
const photo=doc.querySelector('#note-body [data-callout="fold"] [data-callout="photos"] img');
assert.ok(photo,'Fold must retain the photo');
assert.match(photo.closest('.callout-content').textContent,/结构示意，不代表真实测试/,'Photo caption must not disappear');
assert.match(doc.querySelector('#note-body').textContent,/这段说明也属于折页/,'Non-image content must remain');
doc.querySelector('[data-mode="source"]').click();
assert.equal(doc.querySelector('#reading-pane').hidden,true);
assert.equal(doc.querySelector('#source-pane').hidden,false);
assert.equal(doc.querySelector('#source-text').value,data[1].source);
doc.querySelector('#copy-source').click();
await Promise.resolve();
assert.equal(copied,data[1].source);
doc.querySelector('#search-trigger').click();
doc.querySelector('#search-input').value='公式仍然是公式';
doc.querySelector('#search-input').dispatchEvent(new window.Event('input'));
assert.equal(doc.querySelectorAll('#search-results button').length,1);
doc.querySelector('#search-results button').click();
assert.equal(doc.querySelector('#note-title').textContent,'公式与链接');
assert.equal(doc.querySelector('#search-dialog').open,false);
doc.querySelector('#scheme-toggle').click();
assert.ok(doc.body.classList.contains('theme-dark'));
doc.querySelector('[data-palette="green"]').click();
assert.equal(doc.querySelector('#palette-style').getAttribute('href'),'snippets/latentk-green.css');
doc.querySelector('[data-mode="reading"]').click();
doc.querySelector('.workspace-sidebar [data-note="0"]').click();
assert.ok(doc.querySelector('#note-body .footnote-link'));
assert.ok(doc.querySelector('#note-body .footnote-backref'));
for(const note of data) {
  const tree=new JSDOM(note.html).window.document;
  for(const element of tree.querySelectorAll('[src]')) {
    const asset=decodeURIComponent(element.getAttribute('src'));
    if(!/^(data:|https?:)/.test(asset)) await stat(path.join(root,asset));
  }
  for(const link of tree.querySelectorAll('a[href^="#"]')) {
    const target=link.getAttribute('href').slice(1);
    if(!target.startsWith('note-') && target!=='unresolved') assert.ok(tree.getElementById(target),`Dangling anchor: ${target}`);
  }
}
for(const element of doc.querySelectorAll('link[href],script[src],a[download]')) {
  const asset=element.getAttribute('href') || element.getAttribute('src');
  if(asset.endsWith('.zip')) {assert.equal(asset,`LatentK-Notebook-${manifest.version}.zip`);continue;}
  if(!/^(https?:|#)/.test(asset)) await stat(path.join(root,decodeURIComponent(asset)));
}
const css=await readFile(path.join(root,'showcase/katex.min.css'),'utf8');
for(const match of css.matchAll(/url\((?:"|')?([^)'"\s]+)(?:"|')?\)/g)) await stat(path.join(root,'showcase',match[1]));
fixture.window.close();
console.log('PASS: CSS parse; shared-source fidelity; nested folds/photos/captions; source copy; note navigation; search; appearance; footnote links; offline assets.');
console.log('These are static and in-memory DOM checks, not browser visual or native-app acceptance tests.');
