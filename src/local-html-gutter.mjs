import {placeAnchored} from './local-html-anchors.mjs';
// Layout controls live outside the document body and never enter the exported source.
export function mountGutter(doc,{layout,commit,flush,note,resolveExtras,extra,signal,onState,insertMenu,moreCommands}){
 const win=doc.defaultView, host=doc.createElement('div');
 host.dataset.ceGutter='';
 host.style.cssText='all:initial!important;position:fixed!important;inset:0!important;z-index:2147483645!important;display:block!important;pointer-events:none!important;';
 const shadow=host.attachShadow({mode:'closed'}), css=doc.createElement('style');
 css.textContent=`
 :host{font:13px system-ui,sans-serif;color:#202b3a}
 [hidden]{display:none!important}
 .g,.insert,.menu,.line,.hint{position:fixed;box-sizing:border-box;pointer-events:auto}
 .g{display:flex;align-items:center;gap:2px;padding:2px;border:1px solid #cbd6e4;border-radius:7px;background:#ffffff;box-shadow:0 2px 8px #14281b23}
 button{font:inherit;color:#202b3a;border:0;border-radius:5px;background:transparent;min-height:23px;cursor:pointer}
 button:hover,button:focus-visible{background:#eaf2ff;color:#245bc5}
 button:focus-visible{outline:2px solid #326bdf;outline-offset:1px}
 .g button{width:24px;padding:0;font-weight:700;font-size:15px;line-height:1}
 .g .drag{cursor:grab;touch-action:none;user-select:none}
 .g .drag:active{cursor:grabbing}
 .insert{height:24px;width:25px;border:1px solid #9ab9ee;border-radius:6px;background:#ffffff;font-size:17px;line-height:1;padding:0}
 .menu{display:grid;min-width:145px;max-width:210px;max-height:calc(100vh - 16px);overflow:auto;padding:4px;border:1px solid #cbd6e4;border-radius:9px;background:#ffffff;box-shadow:0 8px 24px #14281b2d}
 .menu button{text-align:left;padding:5px 9px;white-space:nowrap}
 .menu .danger{color:#a43636}
 .line{height:2px;border-radius:1px;background:#326bdf;pointer-events:none}
 .line:before{content:'';position:absolute;left:0;top:-3px;width:8px;height:8px;border:2px solid #326bdf;border-radius:50%;background:#fbfdf9}
 .hint{pointer-events:none;font-size:11px;background:#245bc5;color:#fff;padding:3px 7px;border-radius:5px;white-space:nowrap}
 .place{pointer-events:auto;height:auto;width:auto;padding:4px 8px;font-size:12px}
 @media (forced-colors:active){.line{background:Highlight}}
 `;
 function btn(label,aria,cls,action){
   const button=doc.createElement('button');button.type='button';button.textContent=label;button.className=cls;button.title=aria;button.setAttribute('aria-label',aria);button.dataset.gesture=action;return button;
 }
 const group=doc.createElement('div');group.className='g';group.setAttribute('role','group');group.setAttribute('aria-label','区块操作');
 const drag=btn('⠿','拖动整块；点击打开菜单','drag','drag'), more=btn('⋯','区块菜单','more','menu');
 more.setAttribute('aria-expanded','false');group.append(drag,more);
 const plus=btn('＋','在此插入一行','insert','insert');
 const place=btn('放到这里','放到这里','insert place','place');
 const menu=doc.createElement('div');menu.className='menu';menu.setAttribute('role','group');menu.setAttribute('aria-label','当前区块菜单');
 const line=doc.createElement('div');line.className='line';line.setAttribute('aria-hidden','true');
 const hint=doc.createElement('span');hint.className='hint';hint.textContent='放到这里';
 shadow.append(css,group,plus,place,menu,line,hint);
 doc.documentElement.append(host);
 const nodes=[group,plus,place,menu,line,hint];
 for(const n of nodes)n.hidden=true;
 let pointer=null, hovering=null, insertion=null, open=null, moving=null, held=null, aim=null, frame=0, scrollFrame=0, pin=false;
 const on=(node,type,fn,config={})=>node.addEventListener(type,fn,{...config,signal});
 const clamp=(a,min,max)=>Math.min(Math.max(a,min),Math.max(max,min));
 const rect=ref=>ref?.el?.isConnected&&!ref.el.closest('[hidden]')?ref.el.getBoundingClientRect():null;
 const viable=r=>r&&r.width>0&&r.height>0&&r.bottom>0&&r.top<win.innerHeight;
 const show=(el,x,y)=>{el.hidden=false;el.style.left=Math.round(x)+'px';el.style.top=Math.round(y)+'px';};
 const options={exact:true,allowEditing:true}, exact=el=>layout.loc(el,options);
 const targetRef=el=>layout.line(layout.loc(el,{allowEditing:true}));
 const pages=e=>e.composedPath().includes(host);
 function underlying(x,y,fallback){
   return doc.elementsFromPoint?.(x,y)?.find(el=>el!==host&&!host.contains(el))??(fallback?.nodeType===1&&!host.contains(fallback)?fallback:null);
 }
 function moveRecord(src,at){
   try{return at?layout.move(src,at.ref,at.after,!!at.into):null;}catch{return null;}
 }
 function positionAt(ref,after,into=false){
   const r=rect(ref);if(!viable(r))return null;
   const sibling=ref.el[after?'nextElementSibling':'previousElementSibling'];
   const n=sibling&&!sibling.hidden?sibling.getBoundingClientRect():null;
   const edge=after?r.bottom:r.top, neighbor=after?n?.top:n?.bottom;
   const delta=Number.isFinite(neighbor)?(neighbor-edge)/2:0;
   const y=into?(r.top+r.bottom)/2:edge+clamp(delta,-9,9);
   return {ref,after,into,x:r.left,y,r};
 }
 function stableSpot(bounds,ref,point,after){
   const current=positionAt(ref,after);if(!current)return;
   if(point.x<bounds.left-36||point.x>bounds.right+15)return;
   return current;
 }
 function candidatesAt(p,source){
   const el=underlying(p.x,p.y,p.el);if(!el)return [];
   const refs=new Map();
   const push=ref=>{if(ref?.el.isConnected&&!ref.el.hidden)refs.set(ref.id,ref);};
   for(let n=el,depth=0;n&&depth<7;n=n.parentElement,depth++){
     if(n===doc.documentElement)break;
     push(exact(n));
     // A margin or gap usually hit-tests to the shared parent, not either adjacent sibling.
     if(n.matches('main,body,div,section,article,aside,blockquote,ul,ol,tbody')&&n.children.length<=160){
       for(const child of n.children){
         const r=child.getBoundingClientRect();
         if(p.y>=r.top-34&&p.y<=r.bottom+34&&p.x>=r.left-36&&p.x<=r.right+15)push(exact(child));
       }
     }
   }
   const whole=targetRef(el);push(whole);
   const out=[];
   for(const ref of refs.values()){
     const b=rect(ref);if(!viable(b))continue;
     if(!source&&!layout.rowConfig(ref))continue;
     for(const after of [false,true]){
       const pos=stableSpot(b,ref,p,after);if(!pos)continue;
       const score=Math.abs(pos.y-p.y)+(p.x<b.left?Math.abs(b.left-p.x)*0.13:0);
       if(!source&&(score>21||p.x>b.left+30))continue;
       if(source&&(score>Math.max(36,Math.min(b.height*0.55+2,110))||!moveRecord(source,pos)))continue;
       if(source&&source.el.parentElement===ref.el.parentElement&&
          (after?ref.el.nextElementSibling===source.el:ref.el.previousElementSibling===source.el))continue;
       out.push({...pos,score});
     }
     if(source&&ref.new&&!ref.table&&p.x>=b.left&&p.x<=b.right&&p.y>=b.top&&p.y<=b.bottom){
       const put=positionAt(ref,true,true);if(moveRecord(source,put))out.push({...put,score:-1});
     }
   }
   return out.sort((a,b)=>a.score-b.score||a.r.width-b.r.width);
 }
 function showAim(pos,clickMode){
   aim=pos;line.hidden=!pos;hint.hidden=!pos||clickMode;place.hidden=!pos||!clickMode;
   if(!pos)return;
   const y=clamp(pos.y,5,win.innerHeight-6), x=clamp(pos.x,3,win.innerWidth-36);
   show(line,x,y);line.style.width=Math.max(26,Math.min(win.innerWidth-x-6,pos.r.width))+'px';
   if(clickMode){
     show(place,clamp(x-76,3,win.innerWidth-78),clamp(y-13,3,win.innerHeight-29));place.textContent=pos.into?'放进此行':'放到这里';
   }else show(hint,x+10,clamp(y-24,3,win.innerHeight-25));
 }
 function clearMove(silent=false){
   const m=moving; moving=null;held=null;aim=null;pin=false;
   m?.src?.el.removeAttribute('data-ce-moving-block');
   if(scrollFrame)win.cancelAnimationFrame(scrollFrame);scrollFrame=0;
   group.style.opacity='';onState?.(false);
   showAim(null,false);
   if(m&&!silent)note('已取消移动。');
 }
 function reveal(items){
   const {ref,binding,el}=items,r=rect(ref)??el?.getBoundingClientRect();
   if(!viable(r)){group.hidden=true;return;}
   hovering=items;drag.hidden=!ref;more.setAttribute('aria-expanded',String(!!open));
   const w=ref?56:29;
   show(group,clamp(r.left-w-4,3,win.innerWidth-w-4),clamp(r.top+Math.max(0,(Math.min(44,r.height)-27)/2),4,win.innerHeight-31));
 }
 function rowItems(el){
   if(!el)return null;
   const ref=targetRef(el),binding=resolveExtras(el),anchor=ref?.el??binding?.el;
   return anchor?{ref,binding,el:anchor}:null;
 }
 function hoverItems(el,p){
   const direct=rowItems(el);
   const choices=[];
   if(direct)choices.push(direct);
   // The narrow band just left of a block can hit-test to its container.
   for(let n=el,count=0;n&&count<4;n=n.parentElement,count++){
     if(n.children.length>100)continue;
     for(const child of n.children){
       const r=child.getBoundingClientRect();
       if(viable(r)&&p.y>=r.top&&p.y<=r.bottom&&p.x>=r.left-48&&p.x<=r.left+38){
         const item=rowItems(child);if(item&&!choices.some(x=>x.el===item.el))choices.push(item);
       }
     }
   }
   return choices.map(item=>[item,rect(item.ref)??item.el.getBoundingClientRect()])
     .filter(([,r])=>viable(r)&&p.y>=r.top-4&&p.y<=r.bottom+4&&p.x>=r.left-60&&p.x<=r.left+38)
     .sort((a,b)=>Math.abs(a[1].left-p.x)-Math.abs(b[1].left-p.x)||a[1].height-b[1].height)[0]?.[0]??null;
 }
 function refresh(){
   frame=0;
   if(!pointer)return;
   if(open){
     if(!open.el.isConnected){tearMenu();group.hidden=true;return;}
     reveal(open);positionMenu();return;
   }
   if(moving){
     if(!moving.src.el.isConnected){clearMove();return;}
     if(!moving.keys){const pos=candidatesAt(pointer,moving.src)[0]??null;showAim(pos,moving.method==='click');}
     return;
   }
   if(pin&&hovering){reveal(hovering);return;}
   const el=underlying(pointer.x,pointer.y,pointer.el);
   const items=hoverItems(el,pointer);
   const r=rect(items?.ref)??items?.el?.getBoundingClientRect();
   if(viable(r)&&pointer.x>=r.left-60&&pointer.x<=r.left+38)reveal(items);
   else if(hovering){
     const old=rect(hovering.ref)??hovering.el.getBoundingClientRect();
     // Keep the controls reachable while traversing the gutter toward the buttons.
     if(!viable(old)||pointer.x<old.left-70||pointer.x>old.left+38||pointer.y<old.top-8||pointer.y>old.bottom+8){group.hidden=true;hovering=null;}
   }else group.hidden=true;
   insertion=candidatesAt(pointer,null)[0]??null;
   if(!insertion)plus.hidden=true;
   else show(plus,clamp(insertion.x-9,3,win.innerWidth-29),clamp(insertion.y-12,3,win.innerHeight-27));
 }
 const schedule=()=>{if(!frame)frame=win.requestAnimationFrame(refresh);};
 function positionMenu(){
   if(!placeAnchored(win,menu,more,['left','right','bottom','top'],{gap:6}))tearMenu();
 }
 function tearMenu(focus=false){
   const was=open;open=null;menu.hidden=true;more.setAttribute('aria-expanded','false');
   if(was&&focus&&!group.hidden)more.focus({preventScroll:true});
 }
 function choose(label,k,fn,critical=false){
   const b=btn(label,label,critical?'danger':'',k);b.onclick=fn;menu.append(b);return b;
 }
 function positionInsert(ref,after){
   if(!ref)return;
   try{if(flush())commit(layout.insert(ref,after));}catch(e){note(e.message);}
   tearMenu();pin=false;plus.hidden=true;schedule();
 }
 function doRemove(ref){
   if(!ref||!flush())return;
   try{
     const rec=layout.remove(ref);
     if(commit(rec)){group.hidden=true;hovering=null;}
   }catch(e){note(e.message);}
   tearMenu();
 }
 function beginMove(src,method){
   if(!src||!flush())return false;
   tearMenu();
   moving={src,method,keys:false,index:-1};onState?.(true);
   src.el.setAttribute('data-ce-moving-block','');
   if(method==='drag')group.style.opacity='0';else group.hidden=true;plus.hidden=true;
   note(method==='drag'?'拖到插入线再松手；按 Esc 可取消。':'点击插入线旁的「放到这里」；也可用 ↑ / ↓ 选位置、Enter 放置、Esc 取消。');
   return true;
 }
 function complete(pos){
   const record=moving&&moveRecord(moving.src,pos);
   if(!record){clearMove();return false;}
   clearMove(true);const done=commit(record);schedule();return done;
 }
 function openMenu(item,focus=true){
   if(!item||!item.el.isConnected||!flush())return;
   open=item;pin=true;reveal(item);
   more.setAttribute('aria-expanded','true');menu.replaceChildren();menu.hidden=false;
   const ref=item.ref,b=item.binding;
   if(ref){
     const parent=layout.upper(ref);
     if(parent)choose('选择外一层','parent',()=>openMenu({ref:parent,el:parent.el,binding:resolveExtras(parent.el)}));
     choose('移动到…','move',()=>{if(beginMove(ref,'click'))schedule();});
     if(layout.rowConfig(ref)){
       choose('上方插行','before',()=>positionInsert(ref,false));
       choose('下方插行','after',()=>positionInsert(ref,true));
       choose('删除当前行','remove',()=>doRemove(ref),true);
     }
   }
   if(b?.image)choose('换图','replace',()=>{tearMenu();pin=false;extra('replace',b);});
   if(b?.entry&&(b?.graphic||!ref))choose('删除区块','drop',()=>{tearMenu();pin=false;extra('drop',b);},true);
   if(b?.qaPath)choose('删除问答','deleteQA',()=>{tearMenu();pin=false;extra('qa',b);},true);
   for(const c of moreCommands?.(b,more)??[])choose(c.label,c.key,()=>{tearMenu();pin=false;c.run();},!!c.danger);
   if(!menu.childElementCount){tearMenu();return;}
   positionMenu();if(focus)menu.firstElementChild.focus({preventScroll:true});
 }
 const byKey=()=>{
   const m=moving;
   if(!m)return [];
   const refs=layout.candidates(m.src).filter(r=>r!==m.src);
   const spots=[];
   for(const ref of refs){
     const r=ref.el.getBoundingClientRect(),between=[false,true];
     if(r.width<=0||r.height<=0)continue;
     for(const after of between){
       const pos={ref,after,r,x:r.left,y:after?r.bottom:r.top};
       if(moveRecord(m.src,pos)&&!(m.src.el.parentElement===ref.el.parentElement&&(after?ref.el.nextElementSibling===m.src.el:ref.el.previousElementSibling===m.src.el)))
         spots.push(pos);
     }
   }
   return spots;
 };
 function moveByKey(dir){
   const m=moving;if(!m)return;
   m.keys=true;
   const spots=byKey();if(!spots.length){note('没有兼容的放置位置。');return;}
   m.index=m.index<0?(dir>0?0:spots.length-1):(m.index+dir+spots.length)%spots.length;
   const pos=spots[m.index];pos.ref.el.scrollIntoView?.({block:'nearest',inline:'nearest'});
   showAim(positionAt(pos.ref,pos.after),true);
 }
 function edgeScroll(){
   scrollFrame=0;if(!held||!moving||moving.method!=='drag'||!pointer)return;
   const {x,y,el}=pointer;
   const speed=Math.max(10,Math.min(24,Math.abs(y-win.innerHeight/2)/20));
   let scrolled=false;
   for(let n=underlying(x,y,el);n&&n!==doc.body;n=n.parentElement){
     const style=win.getComputedStyle(n);if(!/(auto|scroll)/.test(style.overflowY)||n.scrollHeight<=n.clientHeight+1)continue;
     const b=n.getBoundingClientRect(),dir=y<b.top+30?-1:y>b.bottom-30?1:0;
     if(!dir)break;
     const old=n.scrollTop;n.scrollTop+=speed*dir;scrolled=old!==n.scrollTop;if(scrolled)break;
   }
   if(!scrolled){const dir=y<32?-1:y>win.innerHeight-32?1:0;if(dir)win.scrollBy(0,speed*dir);}
   schedule();scrollFrame=win.requestAnimationFrame(edgeScroll);
 }
 on(drag,'pointerdown',e=>{
   if(e.button!==0||!hovering?.ref||moving)return;
   e.preventDefault();e.stopPropagation();drag.focus({preventScroll:true});
   held={id:e.pointerId??1,src:hovering.ref,x:e.clientX,y:e.clientY};
   drag.setPointerCapture?.(e.pointerId);
 });
 let suppressDragClick=0;
 on(drag,'click',()=>{if(!moving&&hovering?.ref&&Date.now()>=suppressDragClick)openMenu(hovering);});
 on(more,'click',()=>{if(open){tearMenu();pin=false;}else openMenu(hovering);});
 on(plus,'click',()=>{const pos=insertion;if(pos){if(insertMenu)insertMenu(plus,pos,(ref,after,markup)=>{if(markup){if(!flush())return false;try{return commit(layout.insert(ref,after,markup));}catch(err){note(err.message);return false;}}else return positionInsert(ref,after);});else positionInsert(pos.ref,pos.after);}});
 on(place,'click',()=>{if(moving&&aim)complete(aim);});
 for(const n of [more,plus,place])on(n,'pointerdown',e=>e.preventDefault());
 on(doc,'pointermove',e=>{
   if(pages(e)&&!held)return;
   pointer={x:e.clientX,y:e.clientY,el:e.target};
   if(!open)pin=false;
   if(held&&(e.pointerId??1)===held.id){
     if(!moving&&Math.hypot(e.clientX-held.x,e.clientY-held.y)>=5&&beginMove(held.src,'drag'))scrollFrame=win.requestAnimationFrame(edgeScroll);
     if(moving?.method==='drag'){e.preventDefault();e.stopPropagation();}
   }else if(moving)moving.keys=false;
   schedule();
 },{capture:true,passive:false});
 on(doc,'pointerup',e=>{
   if(!held||(e.pointerId??1)!==held.id)return;
   if(moving?.method==='drag'){
     const pos=candidatesAt({x:e.clientX,y:e.clientY,el:e.target},moving.src)[0];
     suppressDragClick=Date.now()+250;complete(pos);e.preventDefault();e.stopPropagation();
   }
   held=null;
 },{capture:true});
 const cancelHeld=()=>{if(held){held=null;if(moving?.method==='drag')clearMove();}};
 on(doc,'pointercancel',cancelHeld,{capture:true});on(drag,'lostpointercapture',cancelHeld);
 on(doc,'pointerdown',e=>{
   if(pages(e))return;
   if(open){tearMenu();pin=false;}
   if(moving?.method==='click'){clearMove(true);pin=false;}
 },{capture:true});
 on(win,'scroll',()=>{if(moving?.keys&&aim){showAim(positionAt(aim.ref,aim.after,aim.into),true);}schedule();},{capture:true,passive:true});
 on(win,'resize',schedule,{passive:true});
 on(win,'blur',()=>{if(held||moving)clearMove();});
 on(doc,'keydown',e=>{
   const stop=()=>{e.preventDefault();e.stopImmediatePropagation();};
   if(e.key==='Escape'&&(moving||open)){stop();if(moving)clearMove();else{tearMenu(true);pin=false;}return;}
   if(moving?.method==='click'&&['ArrowUp','ArrowDown','Enter'].includes(e.key)){
     stop();if(e.key==='Enter'){if(aim)complete(aim);}else moveByKey(e.key==='ArrowUp'?-1:1);return;
   }
   if(e.altKey&&e.shiftKey&&e.code==='KeyL'){
     const cursor=doc.getSelection()?.anchorNode;
     const el=cursor?.nodeType===1?cursor:cursor?.parentElement;
     const item=rowItems(el)||rowItems(doc.activeElement)||hovering;
     if(item){stop();openMenu(item);}return;
   }
   if(open&&pages(e)&&['ArrowUp','ArrowDown','Home','End','Tab'].includes(e.key)){
     const keys=[...menu.querySelectorAll('button')];if(!keys.length)return;
     const i=keys.indexOf(shadow.activeElement);
     if(e.key==='Tab'&&(i===keys.length-1&&!e.shiftKey||i===0&&e.shiftKey)){tearMenu(true);pin=false;return;}
     if(e.key==='Tab')return;
     stop();const j=e.key==='Home'?0:e.key==='End'?keys.length-1:(i+(e.key==='ArrowUp'?-1:1)+keys.length)%keys.length;keys[j].focus({preventScroll:true});
   }
 },{capture:true});
 return {host,isMoving:()=>!!moving,notifySelection(item){if(item){pin=true;reveal(item);}},reset(){clearMove(true);tearMenu();hovering=null;insertion=null;for(const n of nodes)n.hidden=true;},destroy(){if(frame)win.cancelAnimationFrame(frame);clearMove(true);host.remove();}};
}
