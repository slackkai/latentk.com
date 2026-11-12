import notes from '../showcase/notes.json';

const $ = (selector) => document.querySelector(selector);
let selected = 0;
let mode = 'reading';
let dark = false;
let palette = 'blue';
const hostRoot = document.documentElement;
if (hostRoot.getAttribute('data-theme')) dark = hostRoot.getAttribute('data-theme') === 'dark';
if (['blue','classic','green','mono'].includes(hostRoot.getAttribute('data-palette'))) palette = hostRoot.getAttribute('data-palette');
try {
  if (!hostRoot.getAttribute('data-theme') && !hostRoot.getAttribute('data-palette')) {
    const stored = JSON.parse(localStorage.getItem('latentk-notebook-showcase') || '{}');
    dark = stored.dark === true;
    if (['blue','classic','green','mono'].includes(stored.palette)) palette = stored.palette;
  }
} catch {}
function appearance() {
  document.body.classList.toggle('theme-dark', dark);
  document.body.classList.toggle('theme-light', !dark);
  $('#scheme-toggle').setAttribute('aria-label', dark ? '切换浅色' : '切换深色');
  $('#scheme-toggle').title = dark ? '切换浅色' : '切换深色';
  $('#scheme-toggle').textContent = dark ? '☀' : '☾';
  $('#palette-style').disabled = palette === 'blue';
  if (palette !== 'blue') $('#palette-style').href = `snippets/latentk-${palette}.css`;
  document.querySelectorAll('[data-palette]').forEach(b => b.setAttribute('aria-pressed', b.dataset.palette === palette));
  try { localStorage.setItem('latentk-notebook-showcase', JSON.stringify({dark,palette})); } catch {}
}
$('#scheme-toggle').addEventListener('click', () => {dark=!dark;appearance();});
document.querySelectorAll('[data-palette]').forEach(button => button.addEventListener('click', () => {palette=button.dataset.palette;appearance();$('#palette-picker').open=false;}));
appearance();
if (typeof MutationObserver !== 'undefined') {
  new MutationObserver(() => {
    const nextDark = hostRoot.getAttribute('data-theme') === 'dark';
    const nextPalette = hostRoot.getAttribute('data-palette');
    let changed = false;
    if (hostRoot.hasAttribute('data-theme') && nextDark !== dark) { dark = nextDark; changed = true; }
    if (['blue','classic','green','mono'].includes(nextPalette) && nextPalette !== palette) { palette = nextPalette; changed = true; }
    if (changed) appearance();
  }).observe(hostRoot, { attributes: true, attributeFilter: ['data-theme', 'data-palette'] });
}

function setMode(next) {
  mode=next;
  $('#reading-pane').hidden=mode!=='reading' || selected===3;
  $('#source-pane').hidden=mode!=='source' || selected===3;
  $('#canvas-pane').hidden=selected!==3;
  document.querySelectorAll('[data-mode]').forEach(b => {b.setAttribute('aria-pressed',b.dataset.mode===mode);b.disabled=selected===3;});
  $('#view-caption').textContent=selected===3 ? '画布示意 · 拖动卡片，或聚焦把手后用方向键移动' : mode==='reading' ? '网页阅读预览 · 点击折页与链接' : '原始 Markdown · 可选择、复制；实时预览请打开示例库';
}
function selectNote(index, focus=false) {
  selected=index;
  document.querySelectorAll('[data-note]').forEach(button=>{button.classList.toggle('is-active',Number(button.dataset.note)===index);button.setAttribute('aria-current',Number(button.dataset.note)===index?'page':'false');});
  const note=notes[index];
  $('#tab-name').textContent=note?.title || '想法的画布';
  $('#breadcrumb').textContent=`示例笔记库 / ${note?.title || '想法的画布'}`;
  if(note) {
    $('#note-title').textContent=note.title;
    $('#note-status').textContent=note.status;
    $('#note-tags').replaceChildren(...note.tags.map(tag=>{const span=document.createElement('span');span.className='tag';span.textContent='#'+tag;return span;}));
    $('#note-body').innerHTML=note.html;
    $('#note-body').querySelectorAll('details.callout').forEach(fold=>{const sync=()=>fold.classList.toggle('is-collapsed',!fold.open);sync();fold.addEventListener('toggle',sync);});
    $('#source-text').value=note.source;
    $('#outline-list').replaceChildren(...note.headings.map(heading=>{const link=document.createElement('a');link.href='#'+heading.id;link.textContent=heading.label;link.className='outline-link';link.style.paddingLeft=(heading.depth-2)*12+'px';link.addEventListener('click',e=>{e.preventDefault();setMode('reading');document.getElementById(heading.id)?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});});return link;}));
    $('#reading-pane').scrollTop=0;
  } else $('#outline-list').replaceChildren();
  setMode(mode);
  if(index===3) requestAnimationFrame(layoutCanvas);
  if(focus) $('#workbench').scrollIntoView({block:'start'});
}
document.querySelectorAll('[data-note]').forEach(button=>button.addEventListener('click',()=>selectNote(Number(button.dataset.note))));
document.querySelectorAll('[data-mode]').forEach(button=>button.addEventListener('click',()=>setMode(button.dataset.mode)));
$('#panels-toggle').addEventListener('click',()=>{const hidden=$('#workbench').classList.toggle('panels-hidden');$('#panels-toggle').setAttribute('aria-pressed',hidden);requestAnimationFrame(layoutCanvas);});
$('#note-body').addEventListener('click',async event=>{
  const link=event.target.closest('a');
  if(link?.getAttribute('href')?.startsWith('#note-')) {event.preventDefault();selectNote(Number(link.getAttribute('href').slice(6)));return;}
  if(link?.getAttribute('href')==='#unresolved') {event.preventDefault();$('#demo-feedback').textContent='这是未创建的示例链接。主题不会替你创建笔记。';return;}
  const copy=event.target.closest('.copy-code-button');
  if(copy) await copyText(copy,copy.closest('pre').querySelector('code').textContent);
});
canvasLinkSetup();
function canvasLinkSetup() {
  document.querySelectorAll('.canvas-note-link').forEach(link=>link.addEventListener('click',event=>{event.preventDefault();selectNote(0);}));
}
$('#copy-source').addEventListener('click',()=>copyText($('#copy-source'),notes[selected].source));
$('#copy-install-path')?.addEventListener('click',()=>copyText($('#copy-install-path'),'.obsidian/themes/LatentK Notebook/'));
async function copyText(button,text) {
  const original=button.textContent;
  try {await navigator.clipboard.writeText(text);button.textContent='已复制';}
  catch {button.textContent='复制失败，请手动选择';}
  setTimeout(()=>button.textContent=original,1800);
}

const dialog=$('#search-dialog');
let searchTrigger=null;
function showSearch(trigger) {searchTrigger=trigger;dialog.showModal();$('#search-input').value='';searchResults();$('#search-input').focus();}
$('#search-trigger').addEventListener('click',e=>showSearch(e.currentTarget));
$('#search-close').addEventListener('click',()=>dialog.close());
dialog.addEventListener('close',()=>searchTrigger?.focus());
$('#search-input').addEventListener('input',searchResults);
function searchResults() {
  const query=$('#search-input').value.trim().toLowerCase();
  const matches=notes.map((note,index)=>({...note,index})).filter(note=>(note.title+'\n'+note.source).toLowerCase().includes(query));
  $('#search-results').replaceChildren(...matches.map(note=>{const b=document.createElement('button');b.type='button';b.className='search-result';b.textContent=note.title;b.addEventListener('click',()=>{selectNote(note.index,true);dialog.close();});return b;}));
  $('#search-count').textContent=matches.length ? `${matches.length} 条示例` : '没有匹配的示例';
}
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(!dialog.open)showSearch($('#search-trigger'));}if(e.key==='Escape')$('#palette-picker').open=false;});

const canvas=$('#canvas-pane');
const cards=[...canvas.querySelectorAll('.canvas-node')];
const positions=new Map();
function layoutCanvas() {
  if(canvas.hidden) return;
  const width=canvas.clientWidth;
  cards.forEach((card,i)=>{
    const stacked=width<620;
    const x=stacked?Math.max(12,(width-card.offsetWidth)/2):[.035,.37,.7][i]*width;
    const y=stacked?[35,250,475][i]:[70,185,85][i];
    move(card,x,y);
  });
  drawEdges();
}
function move(card,x,y) {
  x=Math.max(8,Math.min(x,canvas.clientWidth-card.offsetWidth-8));
  y=Math.max(8,Math.min(y,canvas.clientHeight-card.offsetHeight-8));
  positions.set(card,{x,y});card.style.left=x+'px';card.style.top=y+'px';
}
function drawEdges() {
  const base=canvas.getBoundingClientRect();
  const edges=canvas.querySelectorAll('.canvas-edge');
  edges.forEach((edge,i)=>{
    const a=cards[i].getBoundingClientRect(), b=cards[i+1].getBoundingClientRect();
    const stacked=canvas.clientWidth<620;
    const sx=(stacked?a.x+a.width/2:a.right)-base.x, sy=(stacked?a.bottom:a.y+a.height/2)-base.y;
    const tx=(stacked?b.x+b.width/2:b.x)-base.x, ty=(stacked?b.y:b.y+b.height/2)-base.y;
    const d=stacked?`M${sx} ${sy} C${sx} ${sy+45} ${tx} ${ty-45} ${tx} ${ty}`:`M${sx} ${sy} C${sx+45} ${sy} ${tx-45} ${ty} ${tx} ${ty}`;
    edge.setAttribute('d',d);
  });
}
cards.forEach(card=>{
  const handle=card.querySelector('.canvas-handle');
  let drag=null;
  handle.addEventListener('pointerdown',e=>{if(e.button!==0)return;const p=positions.get(card);drag={x:e.clientX,y:e.clientY,start:p};handle.setPointerCapture(e.pointerId);card.classList.add('is-selected');});
  handle.addEventListener('pointermove',e=>{if(!drag)return;move(card,drag.start.x+e.clientX-drag.x,drag.start.y+e.clientY-drag.y);drawEdges();});
  const end=()=>{drag=null;card.classList.remove('is-selected');};handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);
  handle.addEventListener('keydown',e=>{const delta={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-10],ArrowDown:[0,10]}[e.key];if(!delta)return;e.preventDefault();const p=positions.get(card);move(card,p.x+delta[0],p.y+delta[1]);drawEdges();});
});
new ResizeObserver(()=>{if(!canvas.hidden)layoutCanvas();}).observe(canvas);
selectNote(0);
