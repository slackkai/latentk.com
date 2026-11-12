// Offline cascade regression using the installed app's CSS, never screenshots.
// Proprietary Obsidian CSS is read from ASAR in memory and is not redistributed.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import * as tree from 'css-tree';
import { resolve } from '@asamuzakjp/css-color';
import { JSDOM } from 'jsdom';
const root = path.dirname(fileURLToPath(import.meta.url));
async function defaultAsar() {
  const dir = path.join(process.env.APPDATA || '', 'obsidian');
  const candidates = (await fs.readdir(dir)).filter(f => /^obsidian-.*\.asar$/.test(f)).sort();
  if (!candidates.length) throw new Error(`No obsidian-*.asar found in ${dir}`);
  return path.join(dir, candidates.at(-1));
}
const archive = process.argv[2] || await defaultAsar();
const bytes = await fs.readFile(archive);
const header = JSON.parse(bytes.subarray(16, 16 + bytes.readUInt32LE(12)).toString());
const entry = header.files['app.css'];
const start = 8 + bytes.readUInt32LE(4) + Number(entry.offset);
const native = bytes.subarray(start, start + entry.size).toString();
const theme = await fs.readFile(path.join(root, 'LatentK Notebook/theme.css'), 'utf8');
function compare(a,b) { for(let i=0;i<a.length;i++) if(a[i]!==b[i]) return a[i]-b[i]; return 0; }
function specificity(node) {
  if(node.type==='IdSelector') return [1,0,0];
  if(['ClassSelector','AttributeSelector'].includes(node.type)) return [0,1,0];
  if(node.type==='TypeSelector') return [0,0,node.name==='*'?0:1];
  if(node.type==='PseudoElementSelector') return [0,0,1];
  if(node.type==='PseudoClassSelector') {
    if(node.name==='where') return [0,0,0];
    if(!['is','not','has'].includes(node.name)) return [0,1,0];
  }
  const children = node.children ? [...node.children].map(specificity) : [];
  if(node.type==='SelectorList') return children.sort(compare).at(-1)||[0,0,0];
  return children.reduce((a,b)=>a.map((v,i)=>v+b[i]),[0,0,0]);
}
function rules(text) {
  const output=[];
  postcss.parse(text).walkRules(rule=>{
    for(let p=rule.parent;p;p=p.parent) {
      if(p.type==='atrule' && (p.name.includes('keyframes') || p.name==='font-face' || (p.name==='media' && /print|prefers-reduced-motion|forced-colors/.test(p.params)))) return;
    }
    const declarations=rule.nodes.filter(n=>n.type==='decl' && (/^--/.test(n.prop)||['color','background','background-color','opacity'].includes(n.prop)));
    if(!declarations.length) return;
    let ast; try { ast=tree.parse(rule.selector,{context:'selectorList'}); } catch { return; }
    for(const selector of ast.children) {
      const original=tree.generate(selector);
      const pseudo=/::?after\b/.test(original)?'after':/::-webkit-slider-thumb\b/.test(original)?'slider':null;
      const withoutPseudo=pseudo?original.replace(/::?after\b|::-webkit-slider-thumb\b/,''):original;
      if(/::|:(before|after|first-letter|first-line)\b/.test(withoutPseudo)) continue;
      const match=withoutPseudo.replace(/:(hover|active|focus-visible|focus)(?![\w-])/g,'[data-test-$1]');
      output.push({match,pseudo,spec:specificity(selector),declarations});
    }
  });
  return output;
}
const shared=rules(native+ '\n'+theme);
const button=(label,cls,state='')=>`<button data-check="${label}" class="${cls}" ${state}>${label}</button>`;
const buttons=['','mod-cta','mod-warning'].flatMap(cls=>['','data-test-hover','data-test-focus-visible','disabled','disabled data-test-hover','aria-disabled="true"'].map((s,i)=>button(`${cls||'normal'}-${i}`,cls,s))).join('');
const fixture=`<div class="modal"><div class="modal-button-container">${buttons}</div><input data-check="input" type="text" value="Text"><input data-check="disabled-input" type="text" disabled value="Text"></div>
<div class="notice" data-check="notice">Notice <span data-check="notice-success" style="color:var(--text-success)">Success</span><span data-check="notice-error" style="color:var(--text-error)">Error</span><a data-check="notice-link">Link</a></div>
<div class="tooltip" data-check="tooltip">Tip<span class="tooltip-modifier" data-check="shortcut">Ctrl</span></div><div class="tooltip mod-error" data-check="filename-error">Warning<a data-check="filename-link">Link</a></div>
<div class="message mod-success" data-check="success-message">Success<a data-check="success-message-link">Link</a></div><div class="message mod-error" data-check="error-message">Error<a data-check="error-message-link">Link</a></div><div class="message mod-info" data-check="info-message">Info</div>
<div class="menu"><div class="menu-item" data-check="menu">Menu</div><div class="menu-item is-disabled" data-check="disabled-menu">Unavailable</div></div>
<div class="modal-sidebar"><div class="modal-sidebar-list-item is-active" data-check="active-settings">Selected</div></div>
<div class="tag-pane-tag is-active" data-check="active-tag">Tag</div><div class="recent-vaults-list-item" data-test-hover data-check="vault-hover">Vault</div>
<div class="cm-hmd-frontmatter"><span class="error-marker" data-check="yaml-error">Error</span></div>
<div class="cm-tooltip cm-tooltip-docstring" data-check="completion">Documentation</div>
<div class="notice-cta" data-check="notice-action">Action</div><div class="notice-cta" data-test-hover data-check="notice-action-hover">Action</div>
<span class="flair" data-check="badge">Badge</span><span class="flair mod-pop" data-check="accent-badge">Badge</span>
<div class="file-tree"><span class="tree-item-flair" data-check="file-badge">Synced</span><div class="mod-new"><span class="tree-item-flair" data-check="new-file-badge">New</span></div></div>
<div class="tree-item-self is-being-dragged" data-check="dragged-file">File</div><div class="nav-file-title is-active" data-check="selected-file">File</div>
<span data-check="paper-error" style="color:var(--text-error)">Error</span><span data-check="paper-warning" style="color:var(--text-warning)">Warning</span><span data-check="paper-success" style="color:var(--text-success)">Success</span><span data-check="paper-faint" style="color:var(--text-faint)">Metadata</span>
<div class="clickable-icon" data-check="icon" data-min="3">Icon</div><div class="clickable-icon" data-test-hover data-check="icon-hover" data-min="3">Icon</div>
<input type="checkbox" checked data-check-pseudo="checkbox-marker"><input type="checkbox" checked data-test-hover data-check-pseudo="checkbox-hover-marker"><input type="radio" checked data-check-pseudo="radio-marker"><div class="checkbox-container" data-check-pseudo="toggle-thumb"></div><div class="checkbox-container is-enabled" data-check-pseudo="enabled-toggle-thumb"></div><input type="range" data-pseudo="slider" data-check-pseudo="slider-thumb"><input type="range" data-test-hover data-pseudo="slider" data-check-pseudo="slider-hover-thumb">`;
function rgb(value) {
  const hex=resolve(value,{format:'hexAlpha'});
  if(!hex || !/^#[0-9a-f]{6,8}$/i.test(hex)) throw new Error(`Unresolved color: ${value} => ${hex}`);
  const channels=hex.slice(1).match(/../g).map(x=>parseInt(x,16));
  return [...channels.slice(0,3),channels.length===4?channels[3]/255:1];
}
const composite=(fg,bg)=>[...fg.slice(0,3).map((v,i)=>v*fg[3]+bg[i]*(1-fg[3])),1];
const luminance=c=>c.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
const results=[];
for(const palette of ['blue','classic','green','mono']) {
  const all=palette==='blue'?shared:[...shared,...rules(await fs.readFile(path.join(root,`snippets/latentk-${palette}.css`),'utf8'))];
  for(const mode of ['light','dark']) for(const mobile of [false,true]) for(const accent of ['default','custom-dark','custom-light']) {
    const dom=new JSDOM(`<body class="theme-${mode} ${mobile?'is-mobile':''}">${fixture}</body>`);
    const body=dom.window.document.body;
    if(accent!=='default') body.setAttribute('style',`--accent-h:220;--accent-s:70%;--accent-l:${accent==='custom-dark'?'32%':'82%'};${accent==='custom-light'?'--text-on-accent:var(--text-on-accent-inverted);':''}`);
    const cache=new Map();
    function compute(el,pseudo=null) {
      if(cache.get(el)?.has(pseudo)) return cache.get(el).get(pseudo);
      const parent=pseudo?compute(el):el.parentElement?compute(el.parentElement):null;
      const winners=new Map();
      function set(prop,value,priority) { if(!winners.has(prop)||compare(priority,winners.get(prop).priority)>=0) winners.set(prop,{value,priority}); }
      all.forEach((rule,order)=>{
        if(rule.pseudo!==pseudo) return;
        let matches=false; try { matches=el.matches(rule.match); } catch { return; }
        if(matches) for(const d of rule.declarations) set(d.prop==='background'?'background-color':d.prop,d.value,[d.important?1:0,0,...rule.spec,order]);
      });
      const inline=postcss.parse(`x{${pseudo?'':el.getAttribute('style')||''}}`).first;
      inline.nodes.forEach((d,i)=>set(d.prop,d.value,[d.important?1:0,1,0,0,0,i]));
      const resolved=new Map();
      function expand(value,seen=new Set()) {
        return value.replace(/var\((--[\w-]+)(?:,\s*([^()]*))?\)/g,(_,name,fallback)=>variable(name,seen)||fallback||'');
      }
      function variable(name,seen=new Set()) {
        if(resolved.has(name)) return resolved.get(name);
        if(seen.has(name)) throw new Error(`Variable cycle ${name}`);
        const value=winners.has(name)?expand(winners.get(name).value,new Set([...seen,name])):parent?.variable(name);
        resolved.set(name,value); return value;
      }
      function property(name,fallback) {const raw=winners.get(name)?.value;return raw?expand(raw):fallback;}
      const color=property('color',parent?.color||'#000000');
      const rawBackground=property('background-color','transparent');
      // A gradient cannot be represented as one uniform pair; fixtures must use solids.
      if(/gradient|url\(/.test(rawBackground)) throw new Error(`Nonuniform fixture background: ${rawBackground}`);
      const background=composite(rgb(rawBackground),parent?.background||[255,255,255,1]);
      const opacity=Number(property('opacity','1'))*(parent?.opacity||1);
      const computed={variable,color,background,opacity};
      if(!cache.has(el)) cache.set(el,new Map());
      cache.get(el).set(pseudo,computed);return computed;
    }
    for(const el of body.querySelectorAll('[data-check-pseudo]')) {
      const c=compute(el,el.dataset.pseudo||'after'),surface=compute(el).background;
      const ink=[...c.background.slice(0,3),c.opacity];
      const ratio=contrast(composite(ink,surface),surface);
      results.push({palette,mode,mobile,accent,control:el.dataset.checkPseudo,foreground:c.background.slice(0,3).map(Math.round),background:surface.slice(0,3).map(Math.round),contrast:Number(ratio.toFixed(2)),minimum:3,pass:ratio>=3});
    }
    for(const el of body.querySelectorAll('[data-check]')) {
      const c=compute(el), fg=rgb(c.color);fg[3]*=c.opacity;
      const ratio=contrast(composite(fg,c.background),c.background);
      const minimum=Number(el.dataset.min||4.5);
      results.push({palette,mode,mobile,accent,control:el.dataset.check,foreground:c.color,background:c.background.slice(0,3).map(Math.round),contrast:Number(ratio.toFixed(2)),minimum,pass:ratio>=minimum});
    }
    dom.window.close();
  }
}
const failures=results.filter(r=>!r.pass);
await fs.writeFile(path.join(root,'previews/ui-contrast.json'),JSON.stringify({version:JSON.parse(await fs.readFile(path.join(root,'manifest.json'),'utf8')).version,nativeArchive:path.basename(archive),scope:'Offline native-CSS cascade fixtures; no GUI or plugin/visual acceptance',checks:results.length,failures:failures.length,results},null,2));
console.log(`${failures.length?'FAIL':'PASS'}: ${results.length} native cascade checks (text 4.5:1, icons 3:1); ${failures.length} failures; minimum ${Math.min(...results.map(r=>r.contrast))}:1.`);
for(const r of failures.slice(0,24)) console.log(`${r.palette}/${r.mode}/${r.mobile?'mobile':'desktop'}/${r.accent}/${r.control}: ${r.contrast}:1`);
if(failures.length) process.exitCode=1;
