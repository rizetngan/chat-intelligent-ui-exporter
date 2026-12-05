import {parse,parseFragment} from 'parse5';
import {patches,safeText} from './local-html-engine.mjs';

const config={sourceCodeLocationInfo:true,scriptingEnabled:false};
const regular='div,section,article,aside,p,blockquote,pre,figure,picture,img,svg,ul,ol,li,table,tr,h1,h2,h3,h4,h5,h6';
const control='nav,header,footer,form,button,label,input,textarea,select,summary,a[href],script,style,template,iframe,object,embed,canvas,video,audio,[role="tab"],[role="tabpanel"],[contenteditable="true"]';
const containsControl=control+',a[id],[onclick],[onchange],[data-open-proj],[data-qa-uid],[data-ptab],[data-gtab]';
const shapeControls=containsControl.replace(',[contenteditable="true"]','').replace(',a[href]','')+',noscript';
const region='body,main,div,section,article,aside,blockquote';
const tag=n=>n.localName;
const publicClasses=n=>[...n.classList].filter(x=>!['active','selected','hidden','open'].includes(x)).sort().join(' ');
const fingerprint=n=>n?tag(n)+'|'+publicClasses(n):'';
const srcAttr=(n,k)=>n.attrs?.find(x=>x.name===k)?.value??null;
const isInside=(root,n)=>!!n&&root.contains(n);
const rowAttrs=(parent,table,columns)=>{
 if(table)return '<tr>'+Array.from({length:columns},()=>'<td style="min-width:1em"><br></td>').join('')+'</tr>';
 const fill=parent.ownerDocument.defaultView.getComputedStyle(parent).display.includes('grid')?'grid-column:1 / -1;':'';
 return '<div style="'+fill+'min-height:1.5em"><br></div>';
};
function sourceTree(raw,fragment){
 const ast=(fragment?parseFragment:parse)(raw,config);
 if(fragment)return ast;
 return ast.childNodes.find(n=>n.tagName==='html')?.childNodes.find(n=>n.tagName==='body');
}
function mappedRange(loc,edits){
 let before=0,inside=0;
 for(const e of edits){
  const delta=e.v.length-(e.b-e.a);
  if(e.b<=loc.a){before+=delta;continue;}
  if(e.a>=loc.b)continue;
  if(e.a<loc.a||e.b>loc.b)throw Error('文字和布局修改跨过了同一行边界，请先撤销其中一步。');
  inside+=delta;
 }
 return {a:loc.a+before,b:loc.b+before+inside};
}
export function writeLayout(raw,edits,records,richRecords=[]){
 const accepted=records.filter(x=>x.kind==='layout'),texts=records.filter(x=>x.kind==='rowtext');
 if(!accepted.length)return patches(raw,edits.slice());
 // Mark only source-backed nodes affected by the operation. Move original markup, not rendered DOM.
 let salt='ce-layout';while(raw.includes('<!--'+salt+'-'))salt+='x';
 const token=(id,end=false)=>'<!--'+salt+'-'+(end?'e':'s')+'-'+id+'-->';
 const starts=new Map(),ends=new Map(),empty=new Map(),seen=new Set();
 // First apply text/image edits. Coordinate shifts come from the existing source patch list.
 let out=patches(raw,edits.slice());
 for(const r of accepted)for(const ref of [r.src,r.dest,r.anchor].filter(Boolean)){
  if(!ref.loc||seen.has(ref.id))continue;seen.add(ref.id);
  const q=mappedRange(ref.loc,edits);
  if(q.a===q.b){if(!empty.has(q.a))empty.set(q.a,[]);empty.get(q.a).push(ref.id);continue;}
  for(const [map,k] of [[starts,q.a],[ends,q.b]]){if(!map.has(k))map.set(k,[]);map.get(k).push({id:ref.id,size:q.b-q.a});}
 }
 const pts=new Set([...starts.keys(),...ends.keys(),...empty.keys()]);
 out=patches(out,[...pts].map(a=>({a,b:a,v:(ends.get(a)||[]).sort((x,y)=>x.size-y.size).map(x=>token(x.id,true)).join('')+(empty.get(a)||[]).map(id=>token(id)+token(id,true)).join('')+(starts.get(a)||[]).sort((x,y)=>y.size-x.size).map(x=>token(x.id)).join('')})));
 const read=ref=>{const a=out.indexOf(token(ref.id)),z=out.indexOf(token(ref.id,true));return a<0||z<a?null:{a,b:z+token(ref.id,true).length,tail:z};};
 for(const r of accepted){
  if(r.op==='insert'){
   const q=read(r.anchor);if(!q)throw Error('插行的位置已被其他编辑移除，请先撤销该删除。');
   let markup=richRecords.find(v=>v.ref===r.dest)?.markup??r.markup;
   const rowText=richRecords.some(v=>v.ref===r.dest)?[]:texts.filter(t=>t.ref===r.dest);
   if(r.table){
     let n=0;markup=markup.replace(/<br>/g,tag=>{const t=rowText.find(x=>x.cell===n++);return t?.text?safeText(t.text).replace(/\n/g,'<br>'):tag;});
   }else{
     const t=rowText[0];if(t?.text)markup=markup.replace('<br>',()=>safeText(t.text).replace(/\n/g,'<br>'));
   }
   const at=r.after?q.b:q.a;out=out.slice(0,at)+token(r.dest.id)+markup+token(r.dest.id,true)+out.slice(at);
  }else if(r.op==='delete'){
   const q=read(r.src);if(q)out=out.slice(0,q.a)+out.slice(q.b);
  }else{
   const home=read(r.src);if(!home)continue;
   const html=out.slice(home.a,home.b);out=out.slice(0,home.a)+out.slice(home.b);
   const q=read(r.dest);if(!q)throw Error('移动目标已被其他编辑移除，请先撤销该删除。');
   let at=r.after?q.b:q.a;
   if(r.inside){
     const close=out.lastIndexOf('</div>',q.tail);if(close<q.a)throw Error('无法定位新增行的内部。');
     at=close;
   }
   out=out.slice(0,at)+html+out.slice(at);
  }
 }
 return out.replace(new RegExp('<!--'+salt+'-[se]-[0-9]+-->','g'),'');
}

export function makeLayout(doc,getScope){
 let seq=0;
 const scopes=new Map(),refs=new WeakMap(),newRows=new WeakMap(),transient=new WeakMap();
 const next=()=>++seq;
 function index(root,scope){
  let state=scopes.get(scope.key);
  if(!state){state={tree:sourceTree(scope.raw,scope.key!=='$static'),byOffset:new Map(),bound:new WeakSet()};scopes.set(scope.key,state);}
  if(state.bound.has(root))return;
  state.bound.add(root);
  const pair=(live,source)=>{
   const ns=[...live.children].filter(x=>!x.matches('script,style,template,noscript,br'));
   const es=(source?.childNodes||[]).filter(x=>x.tagName&&!['script','style','template','noscript','br'].includes(x.tagName));
   // Require exact sibling shape before promising any durable edits in this container.
   if(ns.length!==es.length||ns.some((x,i)=>{
     const y=es[i],s=srcAttr(y,'id'),l=x.getAttribute('id');
     const generated=scope.key!=='$static'&&!s&&x.matches('h3,h4')&&/^toc-h-\d+$/.test(l||'');
     return tag(x)!==y.tagName||(!generated&&l!==s);
   }))return;
   ns.forEach((el,i)=>{
    const n=es[i],at=n.sourceCodeLocation;
    if(at?.startTag&&(at.endTag||tag(el)==='img')){
     let ref=state.byOffset.get(at.startOffset);
     if(!ref){ref={id:next(),loc:{a:at.startOffset,b:at.endOffset},key:scope.key,tag:tag(el),group:scope};state.byOffset.set(at.startOffset,ref);}
     ref.el=el;refs.set(el,ref);
    }
    pair(el,n);
   });
  };
  pair(root,state.tree);
 }
 function loc(target,{exact=false,allowEditing=false}={}){
  const excluded=allowEditing?control.replace(',[contenteditable="true"]',''):control;
  if(!target?.closest||target.closest(excluded)||(!allowEditing&&target.isContentEditable))return null;
  const scope=getScope(target);if(!scope)return null;
  index(scope.root,scope);
  for(let el=target;el&&el!==scope.root;el=exact?null:el.parentElement){
   if(!el.matches(regular)||el.closest('thead,tfoot')||el.querySelector(shapeControls))continue;
   const ref=refs.get(el);if(ref&&ref.key===scope.key)return ref;
   if(newRows.has(el))return newRows.get(el);
   if(tag(el)==='tr'&&el.parentElement?.localName==='tbody'){
     const table=el.closest('table'),owner=refs.get(table)||newRows.get(table);
     if(owner){let local=transient.get(el);if(!local){local={id:next(),el,key:owner.key,tag:'tr',group:owner.group,table:true};transient.set(el,local);}return local;}
   }
  }
  return null;
 }
 function upper(ref){
  const el=ref?.el?.parentElement;if(!el||el===ref.group.root)return null;
  return loc(el,{allowEditing:true});
 }
 function line(ref){
  if(!ref)return null;
  const el=ref.el;
  const tr=el.closest('tr');return tr?refs.get(tr)||newRows.get(tr)||transient.get(tr)||loc(tr,{allowEditing:true,exact:true})||null:ref;
 }
 function rowConfig(ref){
  if(!ref?.el?.isConnected)return null;
  const {el}=ref,p=el.parentElement;
  if(tag(el)==='tr'){
    if(tag(p)!=='tbody'||p.querySelector('[rowspan],[colspan]')||[...el.cells].some(c=>tag(c)!=='td')||!el.cells.length)return null;
    return {table:true,columns:el.cells.length};
  }
  if(!p.matches(region)||['li'].includes(tag(el)))return null;
  // A horizontal flex child is an item, not a row. Use its enclosing region instead.
  const css=doc.defaultView.getComputedStyle(p);
  if(css.display.includes('flex')&&!String(css.flexDirection||'row').startsWith('column'))return null;
  return {table:false,columns:0};
 }
 function insert(ref,after,custom=null){
  const cfg=rowConfig(ref);
  if(!cfg)throw Error('这里没有独立行；可选择外一层，或在普通表格的正文行操作。');
  if(custom&&cfg.table)throw Error('请在表格外插入表格或图片。');
  const markup=custom||rowAttrs(ref.el.parentElement,cfg.table,cfg.columns);
  const range=doc.createRange();range.selectNode(ref.el);
  const el=range.createContextualFragment(markup).firstElementChild;
  const dest={id:next(),key:ref.key,tag:tag(el),el,group:ref.group,new:true,table:cfg.table,custom:!!custom};
  newRows.set(el,dest);
  return {kind:'layout',op:'insert',key:ref.key,anchor:ref,dest,after,markup,table:cfg.table};
 }
 function move(src,dest,after,wantInside=false){
  if(!src?.el?.isConnected||!dest?.el?.isConnected||src===dest||src.el.contains(dest.el)||dest.el.contains(src.el))throw Error('请选择同一可编辑范围内的另一个目标位置。');
  const a=src.el,b=dest.el,pa=a.parentElement,pb=b.parentElement;
  const inside=wantInside&&dest.new&&!dest.table&&tag(a)!=='tr'&&tag(a)!=='li';
  if(wantInside&&!inside)throw Error('这里不能放入整块，请选择行的上方或下方。');
  if(pa!==pb&&(fingerprint(pa)!==fingerprint(pb)||doc.defaultView.getComputedStyle(pa).display!==doc.defaultView.getComputedStyle(pb).display||tag(a)==='tr'||tag(a)==='li'))throw Error('区域的布局结构不一致，这里不能跨区移动。');
  if(['tr','li'].includes(tag(a))&&tag(a)!==tag(b)||!inside&&['tr','li'].includes(tag(b))&&tag(a)!==tag(b)||inside&&src.new)throw Error('表格行和列表项只能在对应结构内移动。');
  if(src.key!==dest.key){
    // The printed handbook stores the three visible chapters in separate HTML fields.
    // Transfer a safe source-backed block between compatible chapter fields atomically.
    const projectChapter=x=>x.group?.path?.[0]==='projects'&&x.group.path[2]==='tabs'&&['bizHtml','techHtml','pitfallsHtml'].includes(x.group.path[3]);
    if(inside||src.table||dest.table||!projectChapter(src)||!projectChapter(dest)||src.group.path[1]!==dest.group.path[1]||
       !rowConfig(src)||!rowConfig(dest)||a.querySelector(shapeControls))throw Error('只能在当前项目的兼容正文区域之间移动整块。');
    const markup=a.cloneNode(true);
    for(const el of [markup,...markup.querySelectorAll('[contenteditable],[data-ce-moving-block],[data-lh-node]')]){
      el.removeAttribute('contenteditable');el.removeAttribute('data-ce-moving-block');el.removeAttribute('data-lh-node');
    }
    return {kind:'transfer',src,dest,records:[remove(src),insert(dest,after,markup.outerHTML)]};
  }
  return {kind:'layout',op:'move',key:src.key,src,dest,after,inside,originElement:a,originParent:pa,originNext:a.nextSibling};
 }
 function remove(ref){
  if(!rowConfig(ref))throw Error('请选择一个可独立删除的行。');
  return {kind:'layout',op:'delete',key:ref.key,src:ref,wasHidden:ref.el.hidden};
 }
 function apply(r,inverse=false,replay=false){
  if(r.kind==='rowtext'){
   const el=r.ref.table?r.ref.el.cells[r.cell]:r.ref.el;
   if(el&&(!replay||!el.isContentEditable)){
    const str=inverse?r.before:r.text;
    if(!replay&&el.isConnected&&el.textContent===str)return;
    // Keep any blocks moved into the row.
    for(const n of [...el.childNodes])if(n.nodeType===3||tag(n)==='br')n.remove();
    if(str)el.prepend(str);else if(!el.children.length)el.append(doc.createElement('br'));
    if(!r.ref.table)el.style.whiteSpace='pre-wrap';
   }return;
  }
  if(r.op==='insert'){const a=r.anchor.el,e=r.dest.el;if(inverse)e.remove();else if(a?.isConnected&&!e.isConnected)a[r.after?'after':'before'](e);return;}
  const el=r.src.el;if(!el?.isConnected)return;
  if(r.op==='delete'){el.hidden=inverse?r.wasHidden:true;return;}
  if(inverse){const p=r.originParent;if(!p?.isConnected)return;p.insertBefore(el,r.originNext?.parentNode===p?r.originNext:null);return;}
  const into=r.dest.el;if(!into?.isConnected||replay&&r.key==='$static')return;
  if(r.inside){if(el.parentNode!==into)into.append(el);}
  else if(r.after?into.nextSibling!==el:into.previousSibling!==el)into[r.after?'after':'before'](el);
 }
 function refresh(records){
  const rebuilt=new Set();
  for(const r of records){
   if(r.kind!=='layout'&&r.kind!=='document')continue;
   const ref=r.ref??r.src??r.anchor;
   const scope=ref?.group;if(!scope||scope.key==='$static'||ref.el.isConnected||rebuilt.has(scope.key))continue;
   for(const n of doc.querySelectorAll('#mainContent .prose,#mainContent .qa-body,#mainContent .fold-body,#pitchBody,#mainContent .hero-panel > *')){
    const here=getScope(n);if(here?.key!==scope.key)continue;
    scopes.get(here.key)?.bound.delete(here.root);index(here.root,here);rebuilt.add(scope.key);break;
   }
  }
  for(const r of records){
   if(!rebuilt.has(r.key)||r.kind==='document')continue;
   if(r.op==='move'&&r.src.el.isConnected&&r.originElement!==r.src.el){r.originElement=r.src.el;r.originParent=r.src.el.parentNode;r.originNext=r.src.el.nextSibling;}
   apply(r,false,true);
  }
  return rebuilt;
 }
 function isTextRow(el){
  const ref=newRows.get(el);
  const inline='br,span,strong,b,em,i,u,a,mark,font,s,del,sup,sub';
  return !!(ref&&!ref.table&&el.matches('div')&&[...el.children].every(n=>n.matches(inline)&&!n.querySelector(shapeControls)));
 }
 function newBinding(t){
  const cell=t.closest('td'),el=cell?.parentElement??t,ref=newRows.get(el);
  if(!ref||ref.custom||!ref.el.isConnected||ref.table&&!cell)return null;
  // A row that contains moved blocks is edited through its children instead.
  if(!ref.table&&[...el.children].some(x=>tag(x)!=='br'))return null;
  return {ref,el:cell??el,cell:cell?.cellIndex??0};
 }
 function candidates(ref){
    const root=ref?.group.root;if(!root?.isConnected)return [];
    const state=scopes.get(ref.key);
    return [...new Set([
      ...(state?.byOffset.values()||[]),
      ...(ref.group.path?.[0]==='projects'&&ref.group.path[2]==='tabs'?
        [...doc.querySelectorAll('#sec-biz-wrap > .prose > *,#sec-tech-wrap > .prose > *,#sec-pit-wrap > .prose > *')]
          .map(el=>loc(el,{exact:true,allowEditing:true})).filter(Boolean):[]),
      ...[...root.querySelectorAll('div,tr')].filter(n=>newRows.has(n)).map(n=>newRows.get(n))
    ])].filter(item=>item.el.isConnected&&!item.el.closest('[hidden]')&&loc(item.el,{exact:true,allowEditing:true})===item)
      .sort((a,b)=>a.el===b.el?0:a.el.compareDocumentPosition(b.el)&4?-1:1);
 }
 function reference(el){
   if(!el?.closest)return null;
   if(newRows.has(el))return newRows.get(el);
   const scope=getScope(el);if(!scope)return null;
   index(scope.root,scope);
   return refs.get(el)??null;
 }
 function rebind(ref,el){ref.el=el;(ref.new?newRows:refs).set(el,ref);ref.tag=tag(el);}
 return {loc,upper,line,rowConfig,insert,move,remove,apply,refresh,newBinding,isTextRow,candidates,reference,rebind};
}
