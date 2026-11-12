import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeKatex from 'rehype-katex';
import rehypeStringify from 'rehype-stringify';
import { build } from 'esbuild';

const root = path.dirname(fileURLToPath(import.meta.url));
const files = ['01 - 从观察到结论', '02 - 组件怎样配合', '03 - 公式与链接'];
const titles = ['从观察到结论', '组件怎样配合', '公式与链接'];
const iconPaths = {
  note:'M4 4h16v16H4z M8 9h8 M8 13h6', margin:'M4 20l4-1L20 7l-3-3L5 16z',
  tip:'M9 18h6 M10 21h4 M8 14a7 7 0 1 1 8 0v2H8z', warning:'M12 3L2 21h20z M12 9v5 M12 17v1',
  fold:'M6 7l6 6 6-6 M6 13l6 6 6-6', photos:'M3 3h18v18H3z M3 17l6-7 5 5 3-3 4 5',
  steps:'M9 5h12 M9 12h12 M9 19h12 M3 5h1 M3 12h1 M3 19h1',
  timeline:'M2 12h6 M16 12h6 M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8', bookmark:'M5 3h14v18l-7-4-7 4z',
  stamp:'M7 14h10l2 5H5z M9 14V9a3 3 0 1 1 6 0v5',
  question:'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18 M9 9a3 3 0 0 1 6 0c0 2-3 2-3 5 M12 17v1'
};
const el = (tagName,properties={},children=[]) => ({type:'element',tagName,properties,children});
const txt = value => ({type:'text',value});
const textOf = n => n.type === 'text' ? n.value : (n.children || []).map(textOf).join('');
const icon = type => el('span',{className:['callout-icon'],ariaHidden:'true'},[el('svg',{className:['svg-icon'],viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:'1.7',strokeLinecap:'round',strokeLinejoin:'round'},[el('path',{d:iconPaths[type] || iconPaths.note})])]);
const notes = [];
for (let i = 0; i < files.length; i++) {
  const source = await readFile(path.join(root,'examples',files[i]+'.md'),'utf8');
  const tags = source.match(/^tags:\s*\[(.*?)\]/m)?.[1].split(',').map(x=>x.trim()) || [];
  const status = source.match(/^状态:\s*(.+)$/m)?.[1] || '';
  let markdown = source.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  markdown = markdown.replace(/!\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_,name) => {
    if(name.startsWith('assets/')) return `![机械臂的草图](examples/${name})`;
    const id=files.findIndex(x=>name.startsWith(x));
    return `> [!note] 引用的笔记\n> [${name}](#note-${Math.max(0,id)})\n> 一页笔记不需要装下全部背景。通过链接，回到记录自己的位置。`;
  }).replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_,name,label) => {
    const id=files.indexOf(name);
    return `[${label || name}](#${id>=0 ? 'note-'+id : 'unresolved'})`;
  });
  const headings=[];
  const customize = () => tree => {
    let headingIndex=0;
    function walk(node) {
      if(!node.children) return;
      for(let index=0; index<node.children.length; index++) {
        let child=node.children[index];
        if(child.type==='text' && /==[^=]+==/.test(child.value)) {
          const parts=[]; let previous=0;
          for(const m of child.value.matchAll(/==([^=]+)==/g)) {parts.push(txt(child.value.slice(previous,m.index)),el('mark',{},[txt(m[1])]));previous=m.index+m[0].length;}
          parts.push(txt(child.value.slice(previous)));node.children.splice(index,1,...parts);index+=parts.length-1;continue;
        }
        if(child.tagName==='blockquote') {
          const p=child.children.find(c=>c.tagName==='p'); const first=p?.children?.[0];
          const match=first?.type==='text' && first.value.match(/^\[!([\w-]+)\]([+-])?\s*([^\n]*)(?:\n|$)/);
          if(match) {
            const type=match[1].toLowerCase(); const folding=Boolean(match[2]);
            const title=match[3] || type;
            const remaining=first.value.slice(match[0].length);
            first.value=remaining;
            const content=child.children.filter(c=>c!==p);
            if(remaining || p.children.length>1) content.unshift(p);
            const titleChildren=[icon(type),el('span',{className:['callout-title-inner']},[txt(title)])];
            if(folding) titleChildren.push(el('span',{className:['callout-fold'],ariaHidden:'true'},[txt('⌄')]));
            child=el(folding?'details':'div',{className:['callout',...(folding?['is-collapsible']:[])],dataCallout:type,...(folding&&match[2]==='+'?{open:true}:{})},[
              el(folding?'summary':'div',{className:['callout-title']},titleChildren),el('div',{className:['callout-content']},content)
            ]);
            node.children[index]=child;
          }
        }
        if(child.type==='element' && /^h[2-6]$/.test(child.tagName)) {child.properties.id=`section-${i}-${headingIndex++}`;headings.push({id:child.properties.id,label:textOf(child),depth:Number(child.tagName[1])});}
        if(child.tagName==='a' && child.properties.href==='#unresolved') {child.properties.className=['internal-link','is-unresolved'];child.properties.title='未创建的示例笔记';}
        if(child.tagName==='a' && child.properties.dataFootnoteRef !== undefined) child.properties.className=['footnote-link'];
        if(child.tagName==='a' && child.properties.dataFootnoteBackref !== undefined) child.properties.className=['footnote-backref'];
        if(child.tagName==='section' && child.properties.dataFootnotes !== undefined) child.properties.className=['footnotes'];
        if(child.tagName==='input' && child.properties.type==='checkbox') {delete child.properties.disabled;child.properties.ariaLabel=textOf(node).trim() || '示例任务';}
        if(child.tagName==='pre') {
          const code=child.children.find(c=>c.tagName==='code');
          const lang=code?.properties?.className?.find(c=>c.startsWith('language-'))?.replace('language-','') || 'text';
          child.children.push(el('button',{className:['copy-code-button'],type:'button',ariaLabel:'复制代码'},[txt(lang+' · Copy')]));
        }
        walk(child);
      }
    }
    walk(tree);
  };
  const html=String(await unified().use(remarkParse).use(remarkGfm).use(remarkMath).use(remarkRehype,{footnoteLabel:'脚注'}).use(rehypeKatex).use(customize).use(rehypeStringify).process(markdown));
  notes.push({file:files[i]+'.md',title:titles[i],source,html,headings,tags,status});
}
await mkdir(path.join(root,'showcase'),{recursive:true});
await writeFile(path.join(root,'showcase/notes.json'),JSON.stringify(notes));
await copyFile(path.join(root,'../../node_modules/katex/dist/katex.min.css'),path.join(root,'showcase/katex.min.css'));
await copyFile(path.join(root,'../../node_modules/katex/LICENSE'),path.join(root,'showcase/KATEX-LICENSE.txt'));
await mkdir(path.join(root,'showcase/fonts'),{recursive:true});
// Only the KaTeX font files referenced by the shipped stylesheet are copied.
const katexCss=await readFile(path.join(root,'showcase/katex.min.css'),'utf8');
for(const name of new Set([...katexCss.matchAll(/url\((?:"|')?fonts\/([^)'"\s]+)(?:"|')?\)/g)].map(m=>m[1]))) {
  await copyFile(path.join(root,'../../node_modules/katex/dist/fonts',name),path.join(root,'showcase/fonts',name));
}
await build({entryPoints:[path.join(root,'src/showcase.js')],outfile:path.join(root,'showcase/showcase.js'),bundle:true,format:'iife',platform:'browser',target:'es2022',logLevel:'warning'});
console.log(`Built showcase: ${notes.length} notes from the installable example vault.`);
