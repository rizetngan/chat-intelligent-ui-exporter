import {safeText} from './local-html-engine.mjs';
const leaf='p,h1,h2,h3,h4,h5,h6,li,td,th,figcaption,blockquote';
const sensitive='script,style,iframe,object,embed,form,button,input,select,textarea,summary,canvas,video,audio,template,[onclick],[oninput],[data-open-proj],[data-qa-uid]';
const mediaFrame='figure,.ce-inline-figure';
const sizes=[12,14,16,18,20,24,28,32,36,48], words={bold:'粗体',italic:'斜体',underline:'下划线',size:'字号',color:'文字颜色',highlight:'高亮',clear:'清除格式',link:'添加或编辑链接',unlink:'取消链接'};
const blocks={p:'正文',h1:'一级标题',h2:'二级标题',h3:'三级标题',blockquote:'引用',ul:'项目符号',ol:'编号列表'};
const number=(n,a,b)=>Math.max(a,Math.min(b,parseInt(n,10)||a));
export function parseTsv(value){
 const raw=String(value).replace(/\r\n?/g,'\n');if(raw.length>180000)throw Error('复制区域较大，请分批粘贴。');
 const data=[[]];let field='',quoted=false;
 for(let i=0;i<raw.length;i++){
   const c=raw[i];
   if(quoted){if(c==='"'){if(raw[i+1]==='"'){field+='"';i++;}else quoted=false;}else field+=c;continue;}
   if(c==='"'&&!field){quoted=true;continue;}
   if(c==='\t'||c==='\n'){
     data.at(-1).push(field);field='';
     if(c==='\n'&&i===raw.length-1)return data;
     if(c==='\n')data.push([]);
     if(data.length>31||data.at(-1).length>12)throw Error('粘贴区域超过 30 行 × 12 列。');
   }else field+=c;
 }
 data.at(-1).push(field);return data;
}
export function tableMarkup(rows,cols,head=true){
 rows=number(rows,1,30);cols=number(cols,1,12);
 const styles='border:1px solid #aebeb3;padding:6px 9px;min-width:3rem;text-align:left';
 const line=(tag,n)=>'<tr>'+('<'+tag+' style="'+styles+'"><br></'+tag+'>').repeat(n)+'</tr>';
 return '<table style="border-collapse:collapse;max-width:100%;width:100%">'+(head?'<thead>'+line('th',cols)+'</thead>':'')+'<tbody>'+line('td',cols).repeat(rows)+'</tbody></table>';
}
export function safeLink(value){
 const v=String(value).trim();if(!v||/[\u0000-\u0020\u007f]/.test(v))throw Error('请输入完整的 HTTPS、HTTP、mailto、tel 或页内链接。');
 if(/^#[^#]/.test(v)||/^(https?:\/\/|mailto:|tel:)/i.test(v)){
   try{new URL(v,'https://local.example/');return v;}catch{}
 }
 throw Error('只支持 HTTPS、HTTP、mailto、tel 和页内链接。');
}
export function markupOf(el){
 const c=el.cloneNode(true);
 for(const n of [c,...c.querySelectorAll('[data-ce-moving-block],[contenteditable],[data-lh-node]')]){
  n.removeAttribute('data-ce-moving-block');n.removeAttribute('contenteditable');n.removeAttribute('data-lh-node');
 }
 return c.outerHTML;
}
export function restoreMarkup(doc,layout,ref,markup){
 const old=ref.el;if(!old)return;
 const range=doc.createRange();range.selectNode(old);
 const el=range.createContextualFragment(markup).firstElementChild;if(!el)return;
 if(old.localName===el.localName){
   for(const a of [...old.attributes])if(!el.hasAttribute(a.name))old.removeAttribute(a.name);
   for(const a of el.attributes)if(old.getAttribute(a.name)!==a.value)old.setAttribute(a.name,a.value);
   if(old.innerHTML!==el.innerHTML)old.replaceChildren(...el.childNodes);
 }else{
   old.replaceWith(el);layout.rebind(ref,el);
 }
}
function asText(doc,el){
 const w=doc.createTreeWalker(el,doc.defaultView.NodeFilter.SHOW_TEXT);
 const spans=[];let n,at=0;
 while(n=w.nextNode()){
   if(!n.length||n.parentElement.closest(sensitive))continue;
   spans.push({n,from:at,to:at+n.length});at+=n.length;
 }
 return {text:spans.map(x=>x.n.data).join(''),spans};
}
function rangeAt(doc,list,a,b){
 const first=list.find(x=>x.to>a),last=list.find(x=>x.to>=b);
 if(!first||!last)return null;
 const r=doc.createRange();r.setStart(first.n,a-first.from);r.setEnd(last.n,b-last.from);return r;
}
function flattenTable(t){
 if(!t||t.querySelector('table, [rowspan], [colspan], colgroup')||t.querySelector(sensitive)||t.tBodies.length!==1||t.tHead?.rows.length>1||t.tFoot)return null;
 const body=t.tBodies[0],rows=[...t.rows],cols=rows[0]?.cells.length??0;
 return cols&&rows.every(r=>r.cells.length===cols)?{table:t,body,rows,cols}:null;
}
function cellStyle(el,near){const style=near?.getAttribute('style')||'border:1px solid #aebeb3;padding:6px 9px;min-width:3rem;text-align:left';el.setAttribute('style',style);el.append(el.ownerDocument.createElement('br'));return el;}
function convert(el,tag,layout,ref){
 const doc=el.ownerDocument, next=doc.createElement(tag);
 for(const a of el.attributes)if(a.name!=='contenteditable')next.setAttribute(a.name,a.value);
 if(['ol','ul'].includes(tag)&&!el.matches('ul,ol')){
   const li=doc.createElement('li');li.append(...el.childNodes);next.append(li);
 }else if(!['ol','ul'].includes(tag)&&el.matches('ul,ol')){
   if(el.children.length!==1)throw Error('多项列表可改为编号或项目符号；如需改段落，请先拆成单项。');
   next.append(...el.firstElementChild.childNodes);
 }else next.append(...el.childNodes);
 el.replaceWith(next);layout.rebind(ref,next);return next;
}
function rangePieces(doc,r,locate,isTextRow){
 const root=r.commonAncestorContainer,walker=doc.createTreeWalker(root,doc.defaultView.NodeFilter.SHOW_TEXT);
 const output=[], add=n=>{
   if(!n.length||!r.intersectsNode(n)||n.parentElement.closest(sensitive))return;
   const a=n===r.startContainer?r.startOffset:0, b=n===r.endContainer?r.endOffset:n.length;
   let p=n.parentElement.closest(leaf);
   if(!p)for(let el=n.parentElement;el&&el!==doc.body;el=el.parentElement)if(isTextRow(el)){p=el;break;}
   const ref=p&&locate(p);if(ref&&a<b)output.push({ref,n,a,b,p});
 };
 if(root.nodeType===3)add(root);else {let n;while(n=walker.nextNode())add(n);}
 return output;
}
function replaceText(doc,r,text){
 const n=doc.createTextNode(text);r.deleteContents();r.insertNode(n);
}
export function makeDocumentTools(doc,{layout,commit,flush,note,insert,managed,isLayout,signal}){
 const findManaged=el=>managed(el);
 const locate=el=>{
   if(!el?.matches?.(leaf+',img,.ce-image-caption')&&!layout.isTextRow(el))return null;
   const owner=findManaged(el);if(owner)return owner;
   const fig=el.closest(mediaFrame);if(fig&&!fig.querySelector(sensitive)&&layout.reference(fig))return layout.reference(fig);
   const t=el.closest('table');
   if(t&&flattenTable(t))return layout.reference(t);
   return !el.querySelector(sensitive)?layout.reference(el):null;
 };
 const formatRange=(range,kind,value)=>{
   if(!range||range.collapsed||!flush())return false;
   const items=rangePieces(doc,range,locate,layout.isTextRow);
   if(!items.length)return note('请选中能安全写回的正文。');
   if(kind==='link')value=safeLink(value);
   const refs=[...new Set(items.map(o=>o.ref))];
   if(kind==='link'||kind==='unlink'){
    const links=[...new Set(items.map(o=>o.n.parentElement.closest('a')).filter(Boolean))];
    if(kind==='unlink'&&!links.length){note('选中的文字没有链接。');return;}
    if(kind==='link'&&links.length>1)throw Error('请一次只编辑一个链接。');
    if(kind==='link'&&!links.length&&new Set(items.map(o=>o.p)).size!==1)throw Error('请为每个段落分别添加链接。');
    // Keep a single anchor over an inline mixed selection without nesting anchors.
    if(kind==='link'&&links.length===0){
      const first=items[0],last=items.at(-1),r=doc.createRange();
      r.setStart(first.n,first.a);r.setEnd(last.n,last.b);
      const block=first.p;
      if([...block.querySelectorAll('a')].some(a=>r.intersectsNode(a)))throw Error('选区横跨现有链接，请先取消该链接。');
      return commit(refs,()=>{const a=doc.createElement('a');a.setAttribute('href',value);a.append(r.extractContents());r.insertNode(a);},'已添加链接。');
    }
    return commit(refs,()=>{for(const a of links){if(kind==='unlink')a.replaceWith(...a.childNodes);else a.setAttribute('href',value);}},kind==='link'?'已更新链接。':'已取消链接。');
   }
   return commit(refs,()=>{
    for(const {n,a,b,p} of items.reverse()){
      const middle=a?n.splitText(a):n;if(b-a<middle.length)middle.splitText(b-a);
      if(kind==='clear'){
        // Split enclosing inline styling around just this selected text, preserving its siblings.
        while(middle.parentElement!==p&&middle.parentElement?.matches('span,strong,b,em,i,u,mark,font,s,del,sup,sub')){
          const parent=middle.parentElement;
          const right=parent.cloneNode(false);right.removeAttribute('id');
          while(middle.nextSibling)right.append(middle.nextSibling);
          parent.after(middle);
          if(right.hasChildNodes())middle.after(right);
          if(!parent.hasChildNodes())parent.remove();
        }
        continue;
      }
      const wrapper=doc.createElement('span');const style=wrapper.style;
      if(kind==='bold')style.fontWeight='700';
      if(kind==='italic')style.fontStyle='italic';
      if(kind==='underline')style.textDecoration='underline';
      if(kind==='size'&&sizes.includes(+value))style.fontSize=value+'px';
      if(kind==='color'&&/^#[0-9a-f]{6}$/i.test(value))style.color=value;
      if(kind==='highlight')style.backgroundColor=/^#[0-9a-f]{6}$/i.test(value)?value:'#fff0a3';
      if(!wrapper.getAttribute('style'))continue;
      middle.replaceWith(wrapper);wrapper.append(middle);
    }
   },'已应用文字格式。');
 };
 function block(el,tag){
   if(!Object.hasOwn(blocks,tag)||!flush())return;
   let n=layout.isTextRow(el)?el:el.closest('p,h1,h2,h3,h4,h5,h6,blockquote,ul,ol,li');
   if(n?.localName==='li')n=n.closest('ol,ul');
   if(!n||n.closest('table')||n.querySelector(sensitive))throw Error('请选择普通正文段落或列表。');
   const ref=layout.reference(n);if(!ref)return;
   if(n===ref.el&&n.localName!==tag)return commit([ref],()=>convert(n,tag,layout,ref),'已更新段落样式。');
 }
 function docInfo(el){
   if(!el?.closest)return null;
   const cell=el.closest('td,th'),table=flattenTable(el.closest('table'));
   if(table&&layout.reference(table.table))return {table,cell};
   const img=el.closest('img')||el.closest(mediaFrame)?.querySelector('img');
   if(img){const f=img.closest(mediaFrame);if(layout.reference(f??img.closest('picture')??img))return {img,figure:f};}
   const p=layout.isTextRow(el)?el:el.closest('p,h1,h2,h3,h4,h5,h6,blockquote,li,ul,ol');
   return p&&layout.reference(p)&&!p.querySelector(sensitive)?{block:p}:null;
 }
 function updateTable(t,cell,op,value){
   if(!flush())return;
   const cfg=flattenTable(t),ref=cfg&&layout.reference(t);if(!ref)throw Error('仅支持普通表格，合并单元格或交互表格保持原样。');
   const col=cell?.cellIndex??0,row=cell?.parentElement?.rowIndex??(t.tHead?1:0);
   const {rows,cols,body}=cfg;
   if(op==='delete-col'&&cols===1)throw Error('至少保留一列。');
   if(op.startsWith('insert-col')&&cols>=12)throw Error('最多支持 12 列。');
   if(op==='delete-row'&&(cell?.parentElement?.parentElement!==body||body.rows.length<=1))throw Error('表格正文至少保留一行。');
   if(op.startsWith('insert-row')&&body.rows.length>=30)throw Error('最多支持 30 行。');
   return commit([ref],()=>{
     if(op.startsWith('insert-col'))for(const r of rows){const n=doc.createElement(r.parentElement===t.tHead?'th':'td');r.insertBefore(cellStyle(n,r.cells[col]),r.cells[col+(op.endsWith('before')?0:1)]??null);}
     else if(op==='delete-col')for(const r of rows)r.deleteCell(col);
     else if(op.startsWith('insert-row')){
       const header=cell?.parentElement?.parentElement===t.tHead;const r=doc.createElement('tr'),other=rows[row]?.parentElement===body?rows[row]:header?body.firstElementChild:body.lastElementChild;
       for(let i=0;i<cols;i++)r.append(cellStyle(doc.createElement('td'),other?.cells[i]));
       if(other){if(header||op.endsWith('before'))other.before(r);else other.after(r);}else body.append(r);
     }else if(op==='delete-row')rows[row].remove();
     else if(op==='header'){
       if(t.tHead){const r=t.tHead.rows[0];if(r){for(const c of [...r.cells]){const d=doc.createElement('td');for(const a of c.attributes)d.setAttribute(a.name,a.value);d.append(...c.childNodes);c.replaceWith(d);}body.prepend(r);}t.deleteTHead();}
       else {const r=body.rows[0];if(!r||body.rows.length<2)throw Error('请先添加一行正文，再将首行设为表头。');for(const c of [...r.cells]){const h=doc.createElement('th');for(const a of c.attributes)h.setAttribute(a.name,a.value);h.append(...c.childNodes);c.replaceWith(h);}t.createTHead().append(r);}
     }else if(op==='paste'){
       const matrix=parseTsv(value);
       const wide=Math.max(...matrix.map(r=>r.length)),need=col+wide,start=row;
       if(need>12||start+matrix.length>(t.tHead?31:30))throw Error('粘贴会超过 30 行 × 12 列，请缩小复制范围。');
       while(t.rows.length<start+matrix.length){const r=body.insertRow();for(let i=0;i<cols;i++)cellStyle(r.insertCell());}
       for(const r of t.rows)while(r.cells.length<need)r.append(cellStyle(doc.createElement(r.parentElement===t.tHead?'th':'td'),r.cells[r.cells.length-1]));
       for(const [y,series] of matrix.entries())for(const [x,v] of series.entries()){
         const dest=t.rows[start+y].cells[col+x];dest.replaceChildren();
         v.split('\n').forEach((line,i)=>{if(i)dest.append(doc.createElement('br'));if(line)dest.append(line);});if(!dest.childNodes.length)dest.append(doc.createElement('br'));
       }
     }
   },op==='paste'?'已粘贴表格数据。':'已更新表格。');
 }
 function picture(el,op,value){
   if(!flush())return;
   const img=el.closest('img')||el.querySelector('img'), fig=img?.closest(mediaFrame),originalMedia=img?.closest('picture')??img;
   const n=fig??originalMedia,ref=n&&layout.reference(n);if(!ref)return;
   return commit([ref],()=>{
     if(op==='resize'){img.style.width=number(value,10,100)+'%';img.style.maxWidth='100%';img.style.height='auto';}
     if(op==='caption'){
       let wrap=fig;
       if(!wrap){
         const canUseFigure=originalMedia.parentElement?.matches('body,main,div,section,article,aside,header,footer,li,td,th,blockquote,dd');
         wrap=doc.createElement(canUseFigure?'figure':'span');
         if(canUseFigure)wrap.style.margin='12px 0';
         else {wrap.className='ce-inline-figure';wrap.style.cssText='display:inline-flex;flex-direction:column;max-width:100%;vertical-align:middle';}
         originalMedia.before(wrap);wrap.append(originalMedia);layout.rebind(ref,wrap);
       }
       let c=wrap.querySelector('figcaption,.ce-image-caption');
       if(!c){c=doc.createElement(wrap.localName==='figure'?'figcaption':'span');if(c.localName==='span')c.className='ce-image-caption';wrap.append(c);}
       c.textContent=String(value??'');
     }
     if(op==='swap'){img.setAttribute('src',value);img.removeAttribute('srcset');for(const n of img.closest('picture')?.querySelectorAll('source')??[])n.setAttribute('srcset',value);}
   },'已更新图片。');
 }
 function insertFile(pos,file){
   if(!file)return;
   if(!/^image\/(png|jpeg|gif|webp|avif)$/.test(file.type)||file.size>5*1024*1024){note('请选择 5 MB 以内的 PNG、JPG、GIF、WebP 或 AVIF。');return;}
   const fr=new doc.defaultView.FileReader();fr.onload=()=>{if(!signal.aborted&&flush())insert(pos.ref,pos.after,'<figure style="margin:12px 0"><img src="'+fr.result+'" alt="'+safeText(file.name||'图片').replace(/"/g,'&quot;')+'" style="max-width:100%;height:auto"><figcaption><br></figcaption></figure>');};fr.readAsDataURL(file);
 }
 function hits(query){
   const needle=String(query??'').trim();if(!needle)return [];
   const all=[];
   for(const p of doc.body.querySelectorAll(leaf+',div[style*="min-height:1.5em"],div[style*="min-height: 1.5em"]')){
     if(p.closest('nav,header,footer,[hidden],a[href],[aria-hidden=true]')||p.querySelector(leaf)||p.querySelector(sensitive)||!p.getClientRects().length)continue;
     const ref=locate(p);if(!ref)continue;
     const {text,spans}=asText(doc,p);
     let i=0;while((i=text.indexOf(needle,i))>=0){all.push({ref,p,spans,i,end:i+needle.length});i+=needle.length;if(all.length>=1200)return all;}
   }
   return all;
 }
 function find(query,{pick=0,replace,all=false}={}){
   if(!flush())return {total:0};
   const list=hits(query),n=list.length;
   if(!n)return {total:0,index:0};
   const ix=((pick%n)+n)%n,target=list[ix];
   if(replace!==undefined){
     const picks=all?list:[target], refs=[...new Set(picks.map(x=>x.ref))];
     commit(refs,()=>{for(const hit of [...picks].reverse()){const r=rangeAt(doc,hit.spans,hit.i,hit.end);if(r)replaceText(doc,r,String(replace));}},'已替换 '+picks.length+' 处，可撤销。');
     return {total:n,index:ix,replaced:picks.length};
   }
   const r=rangeAt(doc,target.spans,target.i,target.end);
   if(r){const s=doc.getSelection();s.removeAllRanges();s.addRange(r);target.p.scrollIntoView?.({block:'center',inline:'nearest'});}
   return {total:n,index:ix};
 }
 return {formatRange,hasFormatRange:r=>!!(r&&!r.collapsed&&r.toString().trim()&&rangePieces(doc,r,locate,layout.isTextRow).length),block,docInfo,updateTable,picture,find,insertFile,tableMarkup,words,blocks,sizes,locate};
}
