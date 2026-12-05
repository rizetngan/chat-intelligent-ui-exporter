// Position transient tools relative to editable content, not to other transient tools.
export function overlayViewport(win){
 const v=win.visualViewport;
 const left=v?.offsetLeft??0,top=v?.offsetTop??0;
 return {left,top,right:left+(v?.width||win.innerWidth),bottom:top+(v?.height||win.innerHeight)};
}
export function visibleAnchor(target,view){
 try{
   const node=typeof target==='function'?target():target;
   if(node?.nodeType===1&&!node.isConnected)return null;
   const r=node?.getBoundingClientRect?.()??node;
   if(!r||![r.left,r.top,r.right,r.bottom].every(Number.isFinite)||r.right<=r.left||r.bottom<=r.top)return null;
   const a={left:Math.max(r.left,view.left),right:Math.min(r.right,view.right),top:Math.max(r.top,view.top),bottom:Math.min(r.bottom,view.bottom)};
   const origin=node?.nodeType===1?node:node?.anchorElement;
   const doc=origin?.ownerDocument,win=doc?.defaultView;
   for(let el=origin?.parentElement;win&&el&&el!==doc.body&&el!==doc.documentElement;el=el.parentElement){
     const css=win.getComputedStyle(el);
     const clips=x=>/^(auto|scroll|hidden|clip)$/.test(x);
     const x=clips(css.overflowX),y=clips(css.overflowY);
     if((x||y)&&css.display!=='contents'&&css.display!=='inline'){
       const b=el.getBoundingClientRect(),l=b.left+el.clientLeft,t=b.top+el.clientTop;
       if(x){a.left=Math.max(a.left,l);a.right=Math.min(a.right,l+el.clientWidth);}
       if(y){a.top=Math.max(a.top,t);a.bottom=Math.min(a.bottom,t+el.clientHeight);}
     }
   }
   return a.right>a.left&&a.bottom>a.top?a:null;
 }catch{return null;}
}
// Prefer the first edge with room. If none fits, move as little as possible.
export function anchoredPosition(a,w,h,v,sides=['top','bottom','right','left'],{pad=8,gap=8}={}){
 const minX=v.left+pad,minY=v.top+pad;
 const maxX=Math.max(minX,v.right-pad-w),maxY=Math.max(minY,v.bottom-pad-h);
 const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
 const options={
   top:[clamp(a.left,minX,maxX),a.top-gap-h],
   bottom:[clamp(a.left,minX,maxX),a.bottom+gap],
   left:[a.left-gap-w,clamp(a.top,minY,maxY)],
   right:[a.right+gap,clamp(a.top,minY,maxY)]
 };
 let best=null;
 for(const side of sides){
   const [x,y]=options[side],left=clamp(x,minX,maxX),top=clamp(y,minY,maxY);
   const delta=Math.abs(left-x)+Math.abs(top-y);
   if(!best||delta<best.delta)best={left,top,side,delta};
   if(delta===0)break;
 }
 return best;
}
export function placeAnchored(win,node,target,sides,options){
 const view=overlayViewport(win),a=visibleAnchor(target,view);
 if(!a)return false;
 node.style.maxHeight=Math.max(36,view.bottom-view.top-16)+'px';
 node.style.maxWidth=Math.max(36,view.right-view.left-16)+'px';
 node.hidden=false;
 const {left,top,side}=anchoredPosition(a,node.offsetWidth,node.offsetHeight,view,sides,options);
 node.style.left=Math.round(left)+'px';node.style.top=Math.round(top)+'px';node.dataset.placement=side;
 return true;
}
export function insertionAnchor(pos){
 return ()=>{
   const el=pos?.ref?.el;
   if(!el?.isConnected||!el.getClientRects().length)return null;
   const r=el.getBoundingClientRect(),adjacent=el[pos.after?'nextElementSibling':'previousElementSibling'];
   const neighbor=adjacent?.getClientRects().length?adjacent.getBoundingClientRect():null;
   const edge=pos.after?r.bottom:r.top,other=pos.after?neighbor?.top:neighbor?.bottom;
   const delta=Number.isFinite(other)?Math.max(-9,Math.min(9,(other-edge)/2)):0,y=edge+delta;
   return {left:r.left-1,right:r.left+1,top:y-2,bottom:y+2,anchorElement:el};
 };
}
export function selectionAnchor(range,win){
 return ()=>{
   const view=overlayViewport(win);
   // A long selection may extend past the viewport; choose its first visible line.
   const origin=range.commonAncestorContainer;
   const el=origin?.nodeType===1?origin:origin?.parentElement;
   for(const r of range.getClientRects()){
     if(!el&&visibleAnchor(r,view))return r;
     if(el){const candidate={left:r.left,right:r.right,top:r.top,bottom:r.bottom,anchorElement:el};if(visibleAnchor(candidate,view))return candidate;}
   }
   return null;
 };
}
