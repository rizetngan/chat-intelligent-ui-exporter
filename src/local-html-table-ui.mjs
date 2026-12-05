import {placeAnchored} from './local-html-anchors.mjs';
// Table-only interaction chrome, detached from the source document.
export function mountTableEdges(doc,{tools,run,signal,blocked}){
 const win=doc.defaultView,host=doc.createElement('div');
 host.dataset.ceTableUi='';
 host.style.cssText='all:initial!important;position:fixed!important;inset:0!important;z-index:2147483645!important;pointer-events:none!important';
 const root=host.attachShadow({mode:'closed'}), css=doc.createElement('style');
 css.textContent=`
 :host{font:13px system-ui,sans-serif;color:#202b3a}
 [hidden]{display:none!important}
 button{color:inherit;font:inherit;cursor:pointer;border:0;background:transparent;border-radius:5px}
 button:focus-visible{outline:2px solid #326bdf}
 .edge,.menu,.cue{position:fixed;box-sizing:border-box}
 .edge,.menu{pointer-events:auto;background:#fff;border:1px solid #cbd6e4;box-shadow:0 2px 8px #25486d21}
 .edge{font:bold 14px system-ui;min-height:20px;min-width:23px;padding:0 4px;color:#326bdf}
 .edge:hover,.menu button:hover{background:#eaf2ff;color:#245bc5}
 .menu{display:grid;gap:2px;padding:4px;border-radius:8px;min-width:115px}
 .menu button{text-align:left;padding:5px 8px;white-space:nowrap}
 .menu button[data-danger]{color:#a43434}
 .cue{pointer-events:none;background:#326bdf;border-radius:2px}
 `;
 const button=(name,label,action)=>{const b=doc.createElement('button');b.type='button';b.textContent=name;b.title=label;b.setAttribute('aria-label',label);b.onclick=action;return b;};
 const menu=doc.createElement('div');menu.className='menu';menu.setAttribute('role','group');
 const cue=doc.createElement('div');cue.className='cue';cue.setAttribute('aria-hidden','true');
 const row=button('⋯','当前表格行操作',()=>open('row')), col=button('⋯','当前表格列操作',()=>open('col'));
 const addRow=button('＋','在边线上插入行',()=>apply('row',rowBefore?'insert-row-before':'insert-row'));
 const addCol=button('＋','在边线上插入列',()=>apply('col',colBefore?'insert-col-before':'insert-col'));
 for(const b of [row,col,addRow,addCol])b.className='edge';
 root.append(css,row,col,addRow,addCol,cue,menu);doc.documentElement.append(host);
 let current=null,opened=null,rowBefore=false,colBefore=false,only=null;
 function on(node,type,fn,opts={}){node.addEventListener(type,fn,{...opts,signal});}
 function setPos(el,x,y,visible=true){el.hidden=!visible;el.style.left=Math.round(x)+'px';el.style.top=Math.round(y)+'px';}
 function clearLine(){cue.hidden=true;}
 function draw(which,before){
  if(!current?.isConnected)return;
  const a=current.getBoundingClientRect(),t=current.closest('table').getBoundingClientRect();
  if(which==='row'){setPos(cue,t.left,(before?a.top:a.bottom)-1);cue.style.width=t.width+'px';cue.style.height='2px';}
  else {setPos(cue,(before?a.left:a.right)-1,t.top);cue.style.width='2px';cue.style.height=t.height+'px';}
 }
 function render(){
   const cell=current,t=cell?.closest('table');
   if(blocked?.()||!t||!cell?.isConnected||!cell.getClientRects().length)return hide();
   const a=cell.getBoundingClientRect(),b=t.getBoundingClientRect();
   setPos(row,Math.max(0,b.left-26),a.top+(a.height-20)/2,a.bottom>0&&a.top<win.innerHeight&&only!=='col');
   setPos(col,a.left+(a.width-23)/2,Math.max(0,b.top-22),b.top>=0&&b.top<win.innerHeight&&only!=='row');
   setPos(addRow,Math.max(0,b.left-10),(rowBefore?a.top:a.bottom)-10,only==='row'&&!opened&&a.bottom>0&&a.top<win.innerHeight);
   setPos(addCol,(colBefore?a.left:a.right)-11,Math.max(0,b.top-13),only==='col'&&!opened&&b.top>=0&&b.top<win.innerHeight);
   if(opened){
    const axis=opened;
    if(!placeAnchored(win,menu,axis==='row'?row:col,axis==='row'?['left','right','bottom','top']:['top','bottom','left','right'],{gap:6})){opened=null;menu.hidden=true;clearLine();}
   }
 }
 function hide(){current=null;opened=null;only=null;for(const el of [row,col,addRow,addCol,menu,cue])el.hidden=true;}
 function apply(axis,op){
  const cell=current,t=cell?.closest('table');if(!t)return;
  opened=null;menu.hidden=true;clearLine();
  run(()=>tools.updateTable(t,cell,op));
  if(!cell.isConnected)hide();else render();
 }
 function open(axis){
   if(!current||opened===axis){opened=null;menu.hidden=true;clearLine();render();return;}
   opened=axis;only=axis;menu.hidden=false;menu.replaceChildren();
   menu.setAttribute('aria-label',axis==='row'?'表格行操作':'表格列操作');
   const labels=axis==='row'?[['在上方插行','insert-row-before',true],['在下方插行','insert-row',false],['删除这一行','delete-row']]:[['在左侧插列','insert-col-before',true],['在右侧插列','insert-col',false],['删除这一列','delete-col']];
   if(axis==='col'){const t=current.closest('table');labels.push([t.tHead?'取消表头':'首行设为表头','header']);}
   for(const [name,op,before] of labels){
     const b=button(name,name,()=>apply(axis,op));on(b,'pointerenter',()=>typeof before==='boolean'?draw(axis,before):clearLine());on(b,'focus',()=>typeof before==='boolean'?draw(axis,before):clearLine());
     if(op.startsWith('delete'))b.dataset.danger='';menu.append(b);
   }
   render();menu.firstElementChild?.focus({preventScroll:true});
 }
 const ours=e=>e.composedPath().includes(host);
 const keep=e=>e.composedPath().some(el=>el?.dataset?.ceGutter!=null||el?.dataset?.ceDocUi!=null);
 on(doc,'pointermove',e=>{
   if(ours(e)||keep(e)||opened)return;
   let cell=e.target.closest?.('td,th');
   if(!cell&&current?.isConnected){const a=current.getBoundingClientRect(),b=current.closest('table').getBoundingClientRect();if((e.clientX>=b.left-28&&e.clientX<b.left&&e.clientY>=a.top-10&&e.clientY<=a.bottom+10)||(e.clientY>=b.top-25&&e.clientY<b.top&&e.clientX>=a.left-10&&e.clientX<=a.right+10)){render();return;}}
   if(!cell||!tools.docInfo(cell)?.table)return hide();
   current=cell;const a=cell.getBoundingClientRect(),b=cell.closest('table').getBoundingClientRect();
   const zone=e.clientY<b.top+18?'col':e.clientX<b.left+20?'row':null;
   only=zone;rowBefore=e.clientY<(a.top+a.bottom)/2;colBefore=e.clientX<(a.left+a.right)/2;
   render();
 },{capture:true,passive:true});
 for(const [b,axis] of [[addRow,'row'],[addCol,'col']]){
  on(b,'pointerenter',()=>draw(axis,axis==='row'?rowBefore:colBefore));on(b,'pointerleave',clearLine);
 }
 for(const b of [row,col,addRow,addCol])on(b,'pointerdown',e=>e.preventDefault());
 on(doc,'pointerdown',e=>{if(!ours(e)){opened=null;menu.hidden=true;clearLine();if(!e.target.closest?.('td,th'))hide();}},{capture:true});
 on(doc,'keydown',e=>{
  if(!opened)return;
  if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();const prior=opened;opened=null;menu.hidden=true;clearLine();render();(prior==='row'?row:col).focus({preventScroll:true});}
  else if(ours(e)&&['ArrowDown','ArrowUp'].includes(e.key)){const bs=[...menu.children],i=bs.indexOf(root.activeElement);e.preventDefault();bs[(i+(e.key==='ArrowDown'?1:-1)+bs.length)%bs.length]?.focus({preventScroll:true});}
 },{capture:true});
 on(win,'scroll',()=>{clearLine();render();},{capture:true,passive:true});on(win,'resize',render);
 hide();return {host,hide,destroy:()=>host.remove(),select(cell){current=cell;only=null;render();}};
}
