import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const css=await readFile(path.join(root,'LatentK Notebook/theme.css'),'utf8');
const source=await readFile(path.join(root,'src/theme.css'),'utf8');
assert.match(source,/--background-modifier-message:\s*var\(--lk-paper-2\)/);
assert.match(source,/\.notice,\s*\.tooltip\s*\{[^}]*color:\s*var\(--lk-pencil\)/);
function block(text,mode) {
  const content=text.match(new RegExp(`body\\.theme-${mode}\\s*\\{([^}]+)\\}`))?.[1];
  assert.ok(content,mode+' palette missing');
  return Object.fromEntries([...content.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(m=>[m[1],m[2].trim()]));
}
function rgb(hex) {assert.match(hex,/^#[0-9a-f]{6}$/i);return hex.slice(1).match(/../g).map(v=>parseInt(v,16));}
function luminance(values) {return values.map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[0.2126,0.7152,0.0722][i],0);}
function ratio(a,b) {const x=luminance(a),y=luminance(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);}
const rows=[];
for(const palette of ['blue','classic','green','mono']) {
  const snippet=palette==='blue'?null:await readFile(path.join(root,'snippets',`latentk-${palette}.css`),'utf8');
  for(const mode of ['light','dark']) {
    const variables={...block(css,mode),...(snippet?block(snippet,mode):{})};
    const bg=rgb(variables['--lk-paper-2']),ink=rgb(variables['--lk-pencil']),paper=rgb(variables['--lk-paper']);
    const values={normal:ink,success:rgb(variables['--color-green']),error:rgb(variables['--color-red']),warning:rgb(variables['--color-orange']),link:rgb(variables['--lk-pen']),shortcut:ink.map((v,i)=>v*0.75+paper[i]*0.25)};
    const checks=Object.fromEntries(Object.entries(values).map(([type,fg])=>{const contrast=ratio(fg,bg);assert.ok(contrast>=4.5,`${palette}/${mode}/${type} contrast ${contrast}`);return [type,Number(contrast.toFixed(2))];}));
    const errorPaper=bg.map((v,i)=>v*0.86+rgb(variables['--color-red'])[i]*0.14);
    for(const [type,fg] of Object.entries({errorTooltip:ink,errorTooltipLink:values.link,errorTooltipShortcut:values.shortcut})) {
      const contrast=ratio(fg,errorPaper);
      assert.ok(contrast>=4.5,`${palette}/${mode}/${type} contrast ${contrast}`);
      checks[type]=Number(contrast.toFixed(2));
    }
    rows.push({palette,mode,background:variables['--lk-paper-2'],errorBackground:errorPaper.map(v=>Math.round(v)),...checks});
  }
}
await writeFile(path.join(root,'previews/notice-contrast.json'),JSON.stringify({version:JSON.parse(await readFile(path.join(root,'manifest.json'),'utf8')).version,scope:'Notice and tooltip foreground/background tokens; not a full visual audit',rows},null,2));
console.log(`PASS: ${rows.length*9} notice/tooltip color pairs, including filename errors; minimum ${Math.min(...rows.flatMap(r=>['normal','success','error','warning','link','shortcut','errorTooltip','errorTooltipLink','errorTooltipShortcut'].map(k=>r[k])))}:1.`);
