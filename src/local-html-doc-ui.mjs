import {placeAnchored,insertionAnchor,selectionAnchor} from './local-html-anchors.mjs';
// Small contextual controls; the editing experience stays on the original document.
export function mountDocUI(doc,{tools,note,flush,signal}){
 const win=doc.defaultView,host=doc.createElement('div');
 host.dataset.ceDocUi='';host.style.cssText='all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;display:block!important';
 const sh=host.attachShadow({mode:'closed'}),s=doc.createElement('style');
 s.textContent=`
 :host{font:13px system-ui,sans-serif;color:#202b3a}
 [hidden]{display:none!important}
 .surface{position:fixed;box-sizing:border-box;pointer-events:auto;padding:6px;background:#fff;border:1px solid #d5dce7;border-radius:10px;box-shadow:0 7px 24px #24375924}
 .format{display:flex;gap:3px;align-items:center;max-width:calc(100vw - 16px);flex-wrap:wrap}
 button,input,select{color:#202b3a;font:inherit;box-sizing:border-box;background:#f8fafd;border:1px solid #d5dce7;border-radius:5px;min-height:27px;padding:3px 6px}
 button{cursor:pointer}
 button:hover,button:focus-visible{background:#eaf2ff;border-color:#a8c3f0}
 input:focus-visible,button:focus-visible,select:focus-visible{outline:2px solid #326bdf;outline-offset:1px}
 .format button{min-width:25px}
 .dialog,.context{overflow:auto;overscroll-behavior:contain}
 .format{overflow:auto}
 .dialog input:not([type=number],[type=checkbox]){min-width:0;width:100%}
 .dialog input[type=checkbox]{width:16px;height:16px;min-height:0;margin:0}
 .matrix-meta label{display:flex;align-items:center;flex-direction:row-reverse;gap:5px;white-space:nowrap}
 .choice{display:grid;gap:3px}
 .choice button{text-align:left;background:transparent;border-color:transparent;padding:5px 9px}
 .choice button:hover,.choice button:focus-visible{background:#eaf2ff;color:#245bc5}
 .matrix{display:grid;grid-template-columns:repeat(8,minmax(18px,24px));gap:3px;margin:8px 0;touch-action:none;user-select:none}
 .matrix button{border-radius:3px;min-height:21px;padding:0;background:#fff;border-color:#d5dde8}
 .matrix button[data-lit]{background:#dceaff;border-color:#8eb6ff}
 .matrix button:focus-visible{outline-color:#326bdf;outline-offset:0}
 .matrix-meta{display:flex;align-items:center;justify-content:space-between;gap:6px}
 .findline{display:flex;align-items:center;gap:4px}
 .findline input{min-width:40px;flex:1}
 .findline output{white-space:nowrap;min-width:38px;text-align:center}
 .context{display:flex;gap:3px;align-items:center}
 .resize-knob{position:fixed;z-index:2;pointer-events:auto;width:14px;min-height:14px;height:14px;padding:0;border:1px solid #326bdf;border-radius:50%;background:#fff;cursor:ew-resize;touch-action:none}
 .ghost{position:fixed;pointer-events:none;border:1px solid #326bdf;background:#326bdf16;box-sizing:border-box}
 .format input[type=color]{width:27px;padding:3px}
 .surface form,.surface label{display:grid;gap:6px}
 label span,output{font-size:12px;color:#48607f}
 .dialog{width:fit-content;min-width:min(226px,calc(100vw - 16px));max-width:calc(100vw - 16px);padding:10px}
 .dialog h3,.finder b{font-size:13px;margin:0 0 7px}
 .formrow,.buttons{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
 .formrow label{flex:1;min-width:65px}
 .formrow input[type=number]{width:76px}
 .dialog .buttons{justify-content:flex-end}
 .primary{background:#e1ecff;border-color:#a8c3f0;font-weight:600}
 .finder{top:10px;right:12px;width:min(328px,calc(100vw - 24px));display:grid;gap:7px}
 .finder input{width:100%}
 .finder b{display:flex;justify-content:space-between;align-items:center;margin:0}
 `;
 const bar=doc.createElement('div');bar.className='surface format';bar.hidden=true;bar.setAttribute('role','toolbar');bar.setAttribute('aria-label','文字格式');
 const dialog=doc.createElement('div');dialog.className='surface dialog';dialog.hidden=true;dialog.setAttribute('role','dialog');
 const finder=doc.createElement('div');finder.className='surface finder';finder.hidden=true;finder.setAttribute('role','search');finder.setAttribute('aria-label','查找替换');
 const context=doc.createElement('div');context.className='surface context';context.hidden=true;
 const knob=doc.createElement('button');knob.type='button';knob.className='resize-knob';knob.title='拖动调整图片宽度';knob.setAttribute('aria-label',knob.title);knob.hidden=true;
 const ghost=doc.createElement('div');ghost.className='ghost';ghost.hidden=true;
 sh.append(s,bar,dialog,finder,context,ghost,knob);doc.documentElement.append(host);
 let selected=null,frame=0,promptBack=null,suppress=false,formatSelection=null,findAt=0,needle='', object=null, resizing=null, findBack=null, dialogAnchor=null, dialogSides=null;
 const on=(n,ev,fn,opt={})=>n.addEventListener(ev,fn,{...opt,signal});
 const textNode=(tag,text)=>{const n=doc.createElement(tag);n.textContent=text;return n;};
 const button=(text,title,fn)=>{const b=textNode('button',text);b.type='button';b.title=title;b.setAttribute('aria-label',title);if(fn)b.onclick=fn;return b;};
 const bound=(n,a,b)=>Math.max(a,Math.min(Math.max(a,b),n));
 const insertSides=['left','right','bottom','top'], objectSides=['right','top','bottom','left'];
 function at(node,target,sides){
   const shown=placeAnchored(win,node,target,sides);
   if(!shown)node.hidden=true;
   return shown;
 }
 function pinDialog(target,sides){
   dialogAnchor=target;dialogSides=sides;
   if(!at(dialog,target,sides)){hidePopup(false);return false;}
   return true;
 }
 function perform(fn){try{return fn();}catch(e){note(e.message);}}
 function updateSelection(){
   frame=0;if(!dialog.hidden){
     if(!at(dialog,dialogAnchor,dialogSides))hidePopup(false);
     return;
   }
   if(suppress||!finder.hidden)return;
   if(bar.contains(sh.activeElement)&&selected){at(bar,selectionAnchor(selected,win));return;}
   const sel=doc.getSelection(),r=sel?.rangeCount?sel.getRangeAt(0):null;
   if(!r||r.collapsed||!tools.hasFormatRange(r)){selected=null;bar.hidden=true;return;}
   const b=r.getBoundingClientRect?.();if(!b||!b.width&&!b.height){bar.hidden=true;return;}
   selected=r.cloneRange();hideObject();at(bar,selectionAnchor(selected,win));
 }
 const enqueue=()=>{if(!frame)frame=win.requestAnimationFrame(updateSelection);};
 function applyFormat(kind,value,range=selected){
   if(!range)return;
   perform(()=>tools.formatRange(range,kind,value));
   doc.getSelection()?.removeAllRanges();bar.hidden=true;selected=null;formatSelection=null;
 }
 function popup(title,target,make,onAccept,sides){
   if(dialog.hidden){const prev=sh.activeElement??doc.activeElement;promptBack=prev?.isConnected?prev:null;}dialog.replaceChildren(textNode('h3',title));dialog.setAttribute('aria-label',title);
   const form=doc.createElement('form');
   const inputs=make(form);
   const actions=doc.createElement('div');actions.className='buttons';
   const cancel=button('取消','取消',()=>hidePopup());const ok=textNode('button','确定');ok.className='primary';ok.type='submit';
   actions.append(cancel,ok);form.append(actions);dialog.append(form);
   on(form,'submit',e=>{e.preventDefault();try{if(onAccept(...inputs.map(n=>n.type==='checkbox'?n.checked:n.value))!==false)hidePopup(false);}catch(err){note(err.message);}});
   bar.hidden=true;if(!pinDialog(target,sides))return;inputs[0]?.focus({preventScroll:true});if(inputs[0]?.type==='text')inputs[0].select();
 }
 function hidePopup(refocus=true){dialog.hidden=true;dialogAnchor=null;dialogSides=null;dialog.replaceChildren();if(refocus&&promptBack?.isConnected)promptBack.focus({preventScroll:true});promptBack=null;}
 function field(parent,label,type,options={}){
   const wrapper=doc.createElement('label'),name=textNode('span',label),el=doc.createElement('input');el.type=type;
   for(const [k,v] of Object.entries(options))el[k]=v;wrapper.append(name,el);parent.append(wrapper);return el;
 }
 function showLink(r,link,target){
   popup(link?'编辑链接':'添加链接',target,form=>[field(form,'链接地址','text',{placeholder:'https://…',value:link?.getAttribute('href')||'',required:true})],url=>{tools.formatRange(r,'link',url);doc.getSelection()?.removeAllRanges();selected=null;hideObject();});
 }
 function addFormat(text,key){const b=button(text,tools.words[key],()=>applyFormat(key));bar.append(b);return b;}
 addFormat('B','bold').style.fontWeight='bold';addFormat('I','italic').style.fontStyle='italic';addFormat('U','underline').style.textDecoration='underline';
 const sizes=doc.createElement('select');sizes.setAttribute('aria-label','字号');sizes.title='字号';
 const label=textNode('option','字号');label.value='';sizes.append(label);for(const v of tools.sizes){const o=textNode('option',v+' px');o.value=v;sizes.append(o);}bar.append(sizes);
 sizes.onfocus=()=>{formatSelection=selected;};sizes.onchange=()=>{if(sizes.value)applyFormat('size',sizes.value,formatSelection??selected);sizes.value='';};
 const color=doc.createElement('input');color.type='color';color.value='#274b36';color.title='文字颜色';color.setAttribute('aria-label','文字颜色');
 color.onfocus=()=>{formatSelection=selected;};color.onchange=()=>applyFormat('color',color.value,formatSelection??selected);bar.append(color);
 const highlight=button('高亮','高亮',()=>applyFormat('highlight','#fff0a3'));bar.append(highlight);
 addFormat('清除','clear');
 bar.append(button('链接','添加或编辑链接',()=>{
   const r=selected?.cloneRange(),node=r?.startContainer,link=(node?.nodeType===1?node:node?.parentElement)?.closest('a');
   if(!r)return;
   showLink(r,link,link??selectionAnchor(r,win));
 }),addFormat('取消链接','unlink'));
 on(bar,'pointerdown',e=>{if(e.target.localName==='button')e.preventDefault();});
 on(doc,'selectionchange',enqueue);on(win,'scroll',enqueue,{capture:true,passive:true});on(win,'resize',enqueue);if(win.visualViewport){on(win.visualViewport,'resize',enqueue);on(win.visualViewport,'scroll',enqueue);}
 on(doc,'pointerdown',e=>{if(e.composedPath().includes(host))return; if(!dialog.hidden)hidePopup(false);if(!object?.node?.contains(e.target))hideObject();},{capture:true});
 const query=doc.createElement('input');query.placeholder='查找正文';query.setAttribute('aria-label','查找正文');
 const nextText=doc.createElement('input');nextText.placeholder='替换为（可留空）';nextText.setAttribute('aria-label','替换为');
 const stats=textNode('output','输入要查找的文字');
 function runFind(choice){
   if(query.value!==needle){findAt=0;needle=query.value;}
   if(choice==='next')findAt++;
   if(choice==='prev')findAt--;
   const r=perform(()=>tools.find(needle,{pick:findAt,replace:['one','all'].includes(choice)?nextText.value:undefined,all:choice==='all'}));if(!r)return;
   findAt=r.index||0;
   stats.textContent=r.replaced!=null?'已替换 '+r.replaced+' 处':r.total?String(r.index+1)+' / '+r.total:'未找到匹配的正文';
 }
 const replacements=doc.createElement('div');replacements.className='choice';replacements.hidden=true;
 const fTitle=doc.createElement('div');fTitle.className='findline';
 const exitFind=()=>{finder.hidden=true;suppress=false;doc.getSelection()?.removeAllRanges();if(findBack?.isConnected)findBack.focus({preventScroll:true});findBack=null;};
 const toggle=button('替换','展开或收起替换',()=>{replacements.hidden=!replacements.hidden;toggle.setAttribute('aria-expanded',String(!replacements.hidden));if(!replacements.hidden)nextText.focus();});
 toggle.setAttribute('aria-expanded','false');
 fTitle.append(query,stats,button('↑','上一个匹配',()=>runFind('prev')),button('↓','下一个匹配',()=>runFind('next')),button('×','关闭查找替换',exitFind));
 const findButtons=doc.createElement('div');findButtons.className='buttons';
 findButtons.append(button('替换','替换当前一处',()=>runFind('one')),button('全部替换','替换全部匹配',()=>runFind('all')));
 replacements.append(nextText,findButtons);finder.append(fTitle,toggle,replacements);
 on(query,'input',()=>runFind('query'));on(query,'keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();runFind(e.shiftKey?'prev':'next');}});
 on(nextText,'keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();runFind('one');}});
 function openFind(replace=true){if(!flush())return;const hint=doc.getSelection()?.toString().trim();if(finder.hidden)findBack=doc.activeElement;hidePopup(false);hideObject();bar.hidden=true;finder.hidden=false;suppress=true;replacements.hidden=!replace;toggle.setAttribute('aria-expanded',String(replace));if(hint&&!hint.includes('\n')&&hint.length<=100&&!query.value){query.value=hint;runFind('query');}query.focus();query.select();}
 on(doc,'keydown',e=>{
  if(e.isComposing)return;
  const shortcut=(e.ctrlKey||e.metaKey)&&!e.altKey;
  if(e.key==='Escape'&&(!dialog.hidden||!finder.hidden||!context.hidden)){e.preventDefault();e.stopImmediatePropagation();if(!dialog.hidden)hidePopup();else if(!finder.hidden)exitFind();else hideObject();return;}
  if((e.altKey&&e.shiftKey&&e.code==='KeyF')||(shortcut&&e.shiftKey&&e.code==='KeyH')){
   e.preventDefault();e.stopImmediatePropagation();openFind();return;
  }
  if(shortcut&&!e.shiftKey&&dialog.hidden&&finder.hidden&&!e.composedPath().includes(host)&&['KeyB','KeyI','KeyU','KeyK'].includes(e.code)){
    const sel=doc.getSelection(),r=sel?.rangeCount?sel.getRangeAt(0):null;
    if(!tools.hasFormatRange(r))return;
    const copy=r.cloneRange();e.preventDefault();e.stopImmediatePropagation();
    const key={KeyB:'bold',KeyI:'italic',KeyU:'underline'}[e.code];
    if(key)applyFormat(key,undefined,copy);else showLink(copy,null,selectionAnchor(copy,win));
  }
 },{capture:true});
 function openTable(target,pos,insert){
  function create(rows,cols,head){const ok=insert(pos.ref,pos.after,tools.tableMarkup(rows,cols,head));if(ok)hidePopup(false);return ok;}
  const exact=()=>popup('自定义表格',target,form=>{
   const row=doc.createElement('div');row.className='formrow';
   const n=field(row,'正文行数','number',{value:3,min:1,max:30,required:true}),c=field(row,'列数','number',{value:3,min:1,max:12,required:true});
   form.append(row);return [n,c,field(form,'首行表头','checkbox',{checked:true})];
  },(rows,cols,head)=>create(rows,cols,head),insertSides);
  dialog.replaceChildren(textNode('h3','插入表格'));dialog.setAttribute('aria-label','插入表格');
  const meta=doc.createElement('div');meta.className='matrix-meta';
  const count=textNode('output','');count.setAttribute('aria-live','off');
  const grid=doc.createElement('div');grid.setAttribute('role','group');grid.setAttribute('aria-label','选择表格行列');grid.className='matrix';
  const header=field(meta,'首行表头','checkbox',{checked:true});meta.prepend(count);
  const gridCells=[];let row=1,col=1,pressed=false;
  function paint(y,x){row=y;col=x;count.value=y+' 行 × '+x+' 列';for(const [b,i,j] of gridCells){b.toggleAttribute('data-lit',i<=y&&j<=x);b.tabIndex=i===y&&j===x?0:-1;}}
  for(let y=1;y<=8;y++)for(let x=1;x<=8;x++){
    const b=button(' ',y+' 行 '+x+' 列',()=>create(Math.max(1,y-(header.checked&&y>1?1:0)),x,header.checked&&y>1));
    b.dataset.row=y;b.dataset.col=x;gridCells.push([b,y,x]);grid.append(b);
    b.onpointerenter=()=>paint(y,x);b.onfocus=()=>paint(y,x);
  }
  const locateCell=(x,y)=>sh.elementFromPoint(x,y)?.closest('.matrix button');
  on(grid,'pointerdown',e=>{if(e.button!==0||!e.target.dataset.row)return;pressed=true;e.preventDefault();grid.setPointerCapture(e.pointerId);paint(+e.target.dataset.row,+e.target.dataset.col);});
  on(grid,'pointermove',e=>{if(!pressed)return;const b=locateCell(e.clientX,e.clientY);if(b)paint(+b.dataset.row,+b.dataset.col);});
  on(grid,'pointerup',e=>{if(!pressed)return;pressed=false;const b=locateCell(e.clientX,e.clientY);if(b){e.preventDefault();b.click();}});
  on(grid,'pointercancel',()=>{pressed=false;});
  on(grid,'keydown',e=>{const d={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}[e.key];if(!d)return;e.preventDefault();const y=bound(row+d[0],1,8),x=bound(col+d[1],1,8);gridCells[(y-1)*8+x-1][0].focus({preventScroll:true});});
  dialog.append(meta,grid,button('自定义行列…','自定义行列',exact));bar.hidden=true;if(!pinDialog(target,insertSides))return;paint(1,1);gridCells[0][0].focus({preventScroll:true});
 }
 function editPic(op,info,anchor){
  if(op==='resize')popup('图片宽度',info.img,form=>[field(form,'占容器宽度（%）','number',{value:info.img.style.width.endsWith('%')?parseInt(info.img.style.width):100,min:10,max:100,step:1})],value=>tools.picture(info.img,'resize',value),objectSides);
  if(op==='caption')popup('图片图注',info.img,form=>[field(form,'图注文字','text',{value:info.figure?.querySelector('figcaption,.ce-image-caption')?.textContent||''})],value=>tools.picture(info.img,'caption',value),objectSides);
 }
 function chooseInsert(anchor,pos,insert){
   promptBack=anchor?.isConnected?anchor:doc.activeElement;hideObject();
   const target=insertionAnchor(pos);
   dialog.replaceChildren();dialog.setAttribute('aria-label','在此插入');bar.hidden=true;
   dialog.append(textNode('h3','在此插入'));
   const opts=doc.createElement('div');opts.className='choice';
   opts.append(button('空行','插入空行',()=>{hidePopup(false);insert(pos.ref,pos.after);}),button('表格','插入表格',()=>openTable(target,pos,insert)),button('图片','插入图片',()=>{hidePopup(false);pickImage(pos);}));
   const search=doc.createElement('input');search.type='search';search.placeholder='搜索插入内容';search.setAttribute('aria-label','搜索插入内容');
   const empty=textNode('output','没有匹配的插入项');empty.hidden=true;
   on(search,'input',()=>{let n=0;for(const b of opts.children){b.hidden=!b.textContent.includes(search.value.trim());if(!b.hidden)n++;}empty.hidden=!!n;});
   on(dialog,'keydown',menuKeys,{once:false});
   dialog.append(search,opts,empty);if(pinDialog(target,insertSides))search.focus({preventScroll:true});
 }
 function menuKeys(e){
   const opts=dialog.querySelector('.choice');if(!opts||!['ArrowDown','ArrowUp','Enter'].includes(e.key))return;
   const list=[...opts.children].filter(x=>!x.hidden);if(!list.length)return;
   const i=list.indexOf(sh.activeElement);
   if(e.key==='Enter'&&i<0){e.preventDefault();list[0].click();}
   else if(e.key!=='Enter'){e.preventDefault();list[(i+(e.key==='ArrowUp'?(i<0?0:-1):1)+list.length)%list.length].focus({preventScroll:true});}
 }
 function placeObject(){
   if(!object?.node?.isConnected||!dialog.hidden||!finder.hidden){context.hidden=true;knob.hidden=true;return;}
   const r=object.node.getBoundingClientRect();if(r.bottom<0||r.top>win.innerHeight||!r.width){context.hidden=true;knob.hidden=true;return;}
   const shown=at(context,object.node,object.img?objectSides:undefined);knob.hidden=!shown||!object.img||r.right<5||r.right>win.innerWidth||r.bottom>win.innerHeight;
   knob.style.left=(r.right-7)+'px';knob.style.top=(r.bottom-7)+'px';
 }
 function hideObject(){object=null;resizing=null;context.hidden=true;knob.hidden=true;ghost.hidden=true;}
 function showPicture(info,replace){
   hideObject();bar.hidden=true;object={node:info.img,img:info.img};
   const launch=op=>{editPic(op,info,info.img);hideObject();};
   context.setAttribute('aria-label','图片操作');context.setAttribute('role','toolbar');
   context.replaceChildren(button('换图','替换选中图片',replace),button('图注','编辑选中图片图注',()=>launch('caption')),button('宽度','调整选中图片宽度',()=>launch('resize')));
   placeObject();
 }
 function showExistingLink(a){
   const r=doc.createRange();r.selectNodeContents(a);if(!tools.hasFormatRange(r))return;
   hideObject();object={node:a};context.setAttribute('aria-label','链接操作');context.setAttribute('role','toolbar');
   context.replaceChildren(button('编辑链接','编辑当前链接',()=>{hideObject();showLink(r,a,a);}),button('取消链接','移除当前链接',()=>{perform(()=>tools.formatRange(r,'unlink'));hideObject();}));placeObject();
 }
 on(context,'pointerdown',e=>e.preventDefault());
 on(knob,'pointerdown',e=>{
   if(e.button!==0||!object?.img||!flush())return;e.preventDefault();
   const img=object.img,r=img.getBoundingClientRect(),p=img.parentElement;
   const css=win.getComputedStyle(p);
   const available=img.closest('.ce-inline-figure')?p.parentElement.clientWidth:p.clientWidth-parseFloat(css.paddingLeft||0)-parseFloat(css.paddingRight||0);
   if(available<=0)return;
   resizing={img,r,available,x:e.clientX,width:r.width};knob.setPointerCapture(e.pointerId);
 });
 on(knob,'pointermove',e=>{
   if(!resizing)return;const {r,available,x}=resizing;
   resizing.width=bound(r.width+e.clientX-x,available*.1,available);
   ghost.hidden=false;ghost.style.cssText='left:'+r.left+'px;top:'+r.top+'px;width:'+resizing.width+'px;height:'+(r.height*resizing.width/r.width)+'px';
 });
 on(knob,'pointerup',()=>{if(!resizing)return;const {img,r,width,available}=resizing;resizing=null;ghost.hidden=true;if(Math.abs(width-r.width)>2)perform(()=>tools.picture(img,'resize',Math.round(width/available*100)));placeObject();});
 on(knob,'lostpointercapture',()=>{resizing=null;ghost.hidden=true;});
 on(win,'scroll',placeObject,{capture:true,passive:true});on(win,'resize',placeObject);
 function pickImage(pos){
   const f=doc.createElement('input');f.type='file';f.accept='image/png,image/jpeg,image/gif,image/webp,image/avif';
   f.onchange=()=>tools.insertFile(pos,f.files[0]);f.click();
 }
 return {host,openFind,openTable,chooseInsert,editPic,pickImage,showPicture,showExistingLink,hide(){bar.hidden=true;finder.hidden=true;hidePopup(false);hideObject();suppress=false;},destroy(){if(frame)win.cancelAnimationFrame(frame);host.remove();},selection:()=>selected};
}
