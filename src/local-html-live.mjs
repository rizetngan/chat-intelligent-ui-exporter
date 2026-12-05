import {inspect,field,dropArrayItem,component,editText,patches,removeBlock,swapImage,blocks} from './local-html-engine.mjs';
import {diffChars} from 'diff';
import {makeLayout,writeLayout} from './local-html-layout.mjs';
import {mountTableEdges} from './local-html-table-ui.mjs';
import {mountGutter} from './local-html-gutter.mjs';
import {makeDocumentTools,markupOf,restoreMarkup} from './local-html-doc.mjs';
import {mountDocUI} from './local-html-doc-ui.mjs';

const editableTags='h1,h2,h3,h4,h5,h6,p,li,td,th,dd,dt,figcaption,blockquote,pre,img,svg,[id]';
const readText=(root)=>{
  let value='';const ranges=[];
  function line(){if(value&&!value.endsWith('\n'))value+='\n';}
  function walk(n){
    if(n.nodeType===3){const a=value.length;value+=n.nodeValue;if(value.length>a)ranges.push({a,b:value.length,n});return;}
    if(!n.localName||n.matches('style,script,svg,img,hr,template,button,input,select,textarea'))return;
    if(n.localName==='br'){const a=value.length;value+='\n';ranges.push({a,b:a+1,n,br:true});return;}
    const block=n!==root&&blocks.has(n.localName);
    if(block)line();for(const c of n.childNodes)walk(c);if(block)line();
  }
  walk(root);return {value,ranges};
};
const normalize=s=>s.replace(/\s+/g,' ').trim();
const samePath=(a,b)=>a?.join('/')===b?.join('/');
const nodeMarkup=entry=>entry?.node?.attrs?.find(a=>a.name==='id')?.value||'';
const nested=(o,p)=>p.reduce((v,k)=>v?.[k],o);
const preexisting=new WeakMap();
function replayText(el,from,to){
  if(from===to)return;
  const start=readText(el);if(start.value!==from)return;
  const plan=diffChars(from,to,{timeout:150,maxEditLength:16000});if(!plan)return;
  let at=0,h=null;const hs=[];
  for(const p of plan){if(!p.added&&!p.removed){at+=p.value.length;h=null;continue;}if(!h){h={a:at,b:at,v:''};hs.push(h);}if(p.removed){at+=p.value.length;h.b=at;}if(p.added)h.v+=p.value;}
  const changes=new Map();
  for(const q of hs){
    let rs=q.a===q.b?[start.ranges.find(x=>x.a<=q.a&&x.b>q.a)||start.ranges.find(x=>x.b===q.a)].filter(Boolean):start.ranges.filter(x=>x.b>q.a&&x.a<q.b);
    if(!rs.length){const k=start.ranges.findLast(x=>x.b<=q.a)||start.ranges[0];if(!k)continue;rs=[k];}
    rs.forEach((r,i)=>{const length=r.b-r.a,a=Math.min(length,Math.max(0,q.a-r.a)),b=Math.min(length,Math.max(0,q.b-r.a));if(!changes.has(r))changes.set(r,[]);changes.get(r).push({a,b,v:i?'':q.v});});
  }
  for(const [r,list] of changes){
    if(!r.n.isConnected)continue;
    const next=patches(r.br?'\n':r.n.nodeValue,list);
    if(r.br){const wrap=el.ownerDocument.createDocumentFragment();next.split('\n').forEach((part,i)=>{if(i)wrap.append(el.ownerDocument.createElement('br'));if(part)wrap.append(part);});r.n.replaceWith(wrap);}
    else r.n.nodeValue=next;
  }
}
function locateKnown(target,data){
  const main=target.closest('#mainContent');if(!main)return null;
  const nav=target.ownerDocument.querySelector('#sidebarNav [data-nav].active');
  const qa=target.closest('[data-qa-uid]');
  if(qa){
    const uid=qa.dataset.qaUid;let p;
    if(/^global_\d+$/.test(uid))p=['global','globalQa',Number(uid.split('_').at(-1))];
    else {const m=uid.match(/^(.+)_qa_(\d+)$/);const j=m?data.projects.findIndex(o=>o.id===m[1]):-1;if(j>=0)p=['projects',j,'tabs','qa',Number(m[2])];}
    if(p){
      const head=qa.querySelector('.qa-q > div'),body=qa.querySelector('.qa-body');
      if(head?.contains(target))return {el:head,path:[...p,'q'],prefix:head.textContent.match(/^\d+\. /)?.[0]||'',qa,qaPath:p};
      if(body?.contains(target))return {el:body,path:[...p,'aHtml'],rich:true,qa,qaPath:p};
      return null;
    }
  }
  const card=target.closest('[data-open-proj]');
  const pid=card?.dataset.openProj||(nav?.dataset.nav==='project'?nav.dataset.id:null);
  const pi=pid?data.projects.findIndex(p=>p.id===pid):-1;
  const ci=nav?.dataset.nav==='company'?data.companies.findIndex(c=>c.id===nav.dataset.id):-1;
  const pick=(el,path,rich=false,prefix='')=>el?.contains(target)?{el,path,rich,prefix}:null;
  if(card&&pi>=0){
    const title=card.querySelector('.proj-card-title,.proj-row-title > span:first-child'),desc=card.querySelector('.proj-card-desc,.proj-row-sub');
    return pick(title,['projects',pi,'title'],false,title?.textContent.match(/^\d+\. /)?.[0]||'')||pick(desc,['projects',pi,'oneLiner']);
  }
  const paper=main.querySelector(':scope > .doc-head > .doc-title');
  const title=target.closest('.hero-title')||(paper?.contains(target)?paper:null);
  const lead=paper?.parentElement.querySelector(':scope > .doc-lead');
  const subtitle=target.closest('.hero-sub')||(lead?.contains(target)?lead:null);
  const paperBody=heading=>{
    const section=main.querySelector(heading)?.closest('.paper-sec');
    return section?.querySelector(':scope > .paper-sec-body');
  };
  if(pi>=0){
    const path=['projects',pi];
    if(title||subtitle)return {el:title||subtitle,path:[...path,title?'title':'oneLiner']};
    for(const [id,field] of [['#sec-biz','bizHtml'],['#sec-tech','techHtml'],['#sec-pit','pitfallsHtml']]){
      const q=pick(paperBody(id),[...path,'tabs',field],true);if(q)return q;
    }
    const body=main.querySelector('#tabBody > .prose');
    const current=main.querySelector('[data-ptab].active')?.dataset.ptab;
    if(body?.contains(target)&&['biz','tech','pitfalls'].includes(current))return {el:body,path:[...path,'tabs',current+'Html'],rich:true};
    const pitch=main.querySelector('#pitchBody'),mode=main.querySelector('[data-pm].active')?.dataset.pm;
    if(pitch?.contains(target))return {el:pitch,path:[...path,mode==='pitch'?'pitchHtml':'resumeExprHtml'],rich:true};
    const hero=main.querySelector('.hero-panel');
    if(hero?.contains(target)){
      const siblings=[...hero.children],marked=siblings.findIndex(n=>n.classList.contains('pitch-box'));
      if(marked>=0){
        const fields=['heroCardHtml','summaryCardsHtml'].filter(k=>data.projects[pi][k]);
        for(const [i,k] of fields.entries()){const q=pick(siblings[marked+1+i],[...path,k],true);if(q)return q;}
      }
    }
  }
  if(ci>=0){
    const path=['companies',ci];
    if(title||subtitle)return {el:title||subtitle,path:[...path,title?'name':'tagline']};
    const q=pick(paperBody('#comp-bg'),[...path,'overviewHtml'],true);if(q)return q;
    // Earlier versions included a fixed heading in the same prose wrapper; resolve its sourced children individually.
  }
  if(!pid&&ci<0&&nav?.dataset.nav==='compare'){
    for(const [id,field] of [['#cmp-tech','techTimelineHtml'],['#cmp-mgmt','mgmtEvolutionHtml'],['#cmp-metrics','metricsMasterHtml']]){
      const q=pick(paperBody(id),['global',field],true);if(q)return q;
    }
  }
  if(!pid&&ci<0&&nav?.dataset.nav==='global'){
    if(title||subtitle)return {el:title||subtitle,path:['global',title?'title':'subtitle']};
    const fold=target.closest('.fold-body');
    if(fold){const idx=[...main.querySelectorAll('.fold-body')].indexOf(fold);return {el:fold,path:['global',idx===0?'careerArcHtml':'stageTransitionsHtml'],rich:true};}
    const active=main.querySelector('[data-gtab].active');const key={tech:'techTimelineHtml',mgmt:'mgmtEvolutionHtml',metrics:'metricsMasterHtml',core:'coreCompetencyHtml'}[active?.dataset.gtab];const group=active?.closest('section')?.querySelector('.prose');
    if(key&&group?.contains(target))return {el:group,path:['global',key],rich:true};
  }
  return null;
}
function makeNotice(doc,fn){
 const box=doc.createElement('div');box.style.cssText='all:initial;position:fixed;right:12px;bottom:12px;z-index:2147483646;display:block;color-scheme:light dark;';
 const shadow=box.attachShadow({mode:'closed'});
 const style=doc.createElement('style');style.textContent=':host{color:#202b3a;font:12px system-ui,sans-serif}aside{box-sizing:border-box;display:flex;gap:6px;align-items:center;flex-wrap:wrap;max-width:min(620px,calc(100vw - 24px));padding:8px 9px;background:#fff;border:1px solid #cbd6e4;border-radius:11px;box-shadow:0 6px 24px #24375924}b{color:#45566c;padding:0 3px}button{font:inherit;border:1px solid transparent;border-radius:7px;background:#f5f7fb;color:#202b3a;padding:6px 8px;cursor:pointer}button[hidden]{display:none}button:hover:enabled{background:#eaf2ff;color:#245bc5}button:disabled{opacity:.45;cursor:default}.solid,.solid:hover:enabled{background:#326bdf;color:#fff}span{display:block;pointer-events:none;position:absolute;right:0;bottom:calc(100% + 7px);width:max-content;max-width:min(310px,calc(100vw - 24px));padding:5px 8px;border-radius:6px;background:#223147;color:#f7faff;line-height:1.45}span:empty{display:none}button:focus-visible{outline:2px solid #326bdf}';
 const aside=doc.createElement('aside');shadow.append(style,aside);
 const title=doc.createElement('b');title.textContent='原页编辑';aside.append(title);
 const status=doc.createElement('span');status.setAttribute('role','status');
 const controls={};
 for(const [key,label] of Object.entries({undo:'撤销',redo:'重做',find:'查找替换',save:'另存 HTML',close:'关闭'})){
  const b=doc.createElement('button');b.type='button';b.dataset.action=key;b.textContent=label;b.title={undo:'撤销（Ctrl+Z，编辑正文时优先撤销输入）',redo:'重做（Ctrl+Shift+Z）',find:'查找替换（Ctrl+Shift+H）',save:'另存 HTML 副本（Ctrl+S）',close:'退出原页编辑'}[key];if(key==='save')b.className='solid';b.onmousedown=e=>e.preventDefault();b.onclick=()=>fn(key);controls[key]=b;aside.append(b);
 }
 aside.append(status);doc.documentElement.append(box);return {box,controls,status};
}
export function startLive(doc,raw,bom,name){
 const root=inspect(raw),data=root.data, model=new Map(), undo=[],redo=[];
 const staticTree=!data?component(raw,{tree:root.tree}):null;
 const richCache=new Map();
 let current=null,selected=null,suspended=false,baseline=new WeakMap(),observer=null,lastSaved=null,tableCell=null;
 const scope=doc.defaultView;
 const ui=makeNotice(doc,action);
 const abort=new scope.AbortController();
 const layout=makeLayout(doc,t=>{
   if(!data)return doc.body.contains(t)?{root:doc.body,raw,key:'$static'}:null;
   const b=locateKnown(t,data);
   if(!b?.rich)return null;
   const source=nested(data,b.path);
   return typeof source==='string'?{root:b.el,raw:source,key:b.path.join('/'),path:b.path}:null;
 });
 let noteTimer;
 const note=s=>{ui.status.textContent=s;scope.clearTimeout(noteTimer);noteTimer=scope.setTimeout(()=>{ui.status.textContent='';},4200);};
 function buttons(){
   ui.controls.undo.disabled=!undo.length;ui.controls.redo.disabled=!redo.length;
 }
 const layoutStyle=doc.createElement('style');
 layoutStyle.textContent='[data-ce-moving-block]{outline:2px dashed #326bdf!important;outline-offset:2px!important}';
 doc.documentElement.append(layoutStyle);
 const managed=el=>[...model.values()].filter(x=>x.kind==='document'&&x.ref.el.contains(el))
   .sort((a,b)=>a.ref.el===b.ref.el?0:a.ref.el.contains(b.ref.el)?1:-1)[0]?.ref;
 const docTools=makeDocumentTools(doc,{layout,commit:commitDocs,flush:finish,note,managed,signal:abort.signal,insert:(ref,after,markup)=>{
    try{return commitLayout(layout.insert(ref,after,markup));}catch(e){note(e.message);return false;}
 }});
 const docUi=mountDocUI(doc,{tools:docTools,note,flush:finish,signal:abort.signal});
 const runSafe=fn=>{try{return fn();}catch(e){note(e.message);}};
 const gutter=mountGutter(doc,{layout,commit:commitLayout,flush:finish,note,insertMenu:docUi.chooseInsert,
   moreCommands:(b,anchor)=>{
     const x=b?.docInfo;if(!x)return [];
     const choice=(label,key,fn,danger=false)=>({label,key,run:()=>runSafe(fn),danger});
     if(x.table){
       const cell=x.cell,t=x.table.table;
       return [
         choice('添加正文行','table-row',()=>docTools.updateTable(t,cell,'insert-row')),
         choice('在右侧插列','table-col',()=>docTools.updateTable(t,cell,'insert-col')),
         ...(cell?[choice('删除当前行','table-delete-row',()=>docTools.updateTable(t,cell,'delete-row'),true),choice('删除当前列','table-delete-col',()=>docTools.updateTable(t,cell,'delete-col'),true)]:[]),
         choice(t.tHead?'取消表头':'首行设为表头','table-header',()=>docTools.updateTable(t,cell,'header'))
       ];
     }
     if(x.img)return [
       ...(b.image?[]:[choice('换图','replace-img',()=>{selected=b;action('replace');})]),
       choice('调整图片宽度…','resize-img',()=>docUi.editPic('resize',x,anchor)),
       choice('编辑图注…','caption-img',()=>docUi.editPic('caption',x,anchor))
     ];
     if(x.block)return Object.entries(docTools.blocks).map(([key,label])=>choice('转为'+label,'block-'+key,()=>docTools.block(x.block,key)));
     return [];
   },
   resolveExtras:t=>{
     const graphic=t.closest?.('img,svg');
     const relevant=graphic??t.closest?.('.qa-item,[data-qa-uid],.qa-head');
     const b=relevant?(baseline.get(graphic)||resolve(t)):null,info=docTools.docInfo(t);
     if(!info)return b&&(b.image||b.graphic||b.qaPath)?b:null;
     if(info.table&&tableCell?.isConnected&&tableCell.closest('table')===info.table.table)info.cell=tableCell;
     return {...b,el:b?.el??info.cell??info.table?.table??info.img??info.block,docInfo:info};
   },
   extra:(k,b)=>{selected=b;action(k);},signal:abort.signal});
 const tableEdges=mountTableEdges(doc,{tools:docTools,run:runSafe,signal:abort.signal,blocked:()=>gutter.isMoving()});
 const floating=e=>e.composedPath().includes(tableEdges.host)||e.composedPath().includes(ui.box)||e.composedPath().includes(gutter.host)||e.composedPath().includes(docUi.host);
 function commitDocs(refs,mutate,status,beforeNative=null){
   const distinct=[...new Set(refs)].filter(Boolean);
   if(!distinct.length)return false;
   const changes=new Map(model),pre=new Map(distinct.map(ref=>[ref,beforeNative?.get(ref)??markupOf(ref.el)]));
   try{
     mutate();
     const next=distinct.map(ref=>{
       const key='document:'+ref.id, prior=model.get(key),markup=markupOf(ref.el);
       return [key,{kind:'document',key:ref.key,ref,markup,before:prior?.before??pre.get(ref)}];
     }).filter(([,r])=>r.markup!==pre.get(r.ref));
     if(!next.length)return false;
     for(const [key,r] of next)model.set(key,r);
     exportSource();
     model.clear();for(const [k,v] of changes)model.set(k,v);
     saveSnapshot();for(const [k,v] of next)model.set(k,v);
     buttons();note(status);return true;
   }catch(err){
     model.clear();for(const [k,v] of changes)model.set(k,v);
     for(const [ref,html] of [...pre].reverse())restoreMarkup(doc,layout,ref,html);
     note(err.message);return false;
   }
 }
 function commitLayout(record){
   if(record.kind==='transfer'){
     const entries=record.records.map(r=>[Symbol('layout'),r]);
     for(const [k,r] of entries)model.set(k,r);
     try{exportSource();}catch(err){for(const [k] of entries)model.delete(k);note(err.message);return false;}
     for(const [k] of entries)model.delete(k);
     saveSnapshot();for(const [k,r] of entries){model.set(k,r);applyRecord(r);}
     buttons();note('已移动到同一项目的另一章，可撤销。');return true;
   }
   const rowRef=record.src??record.anchor;
   if(rowRef?.el?.localName==='tr'){
     const t=rowRef.el.closest('table'),info=t&&docTools.docInfo(t);
     const docRef=info?.table&&layout.reference(t);
     if(docRef){
       if(record.op==='move'&&record.dest.el.closest('table')!==t){note('只能在同一张表内移动行。');return false;}
       if(record.op==='delete'&&t.tBodies[0]?.rows.length<=1){note('表格正文至少留一行。');return false;}
       if(record.op==='insert'&&t.tBodies[0]?.rows.length>=30){note('表格最多 30 行。');return false;}
       return commitDocs([docRef],()=>layout.apply(record),'已更新表格行，可撤销。');
     }
   }
   const key=Symbol('layout');
   model.set(key,record);
   try{exportSource();}catch(error){model.delete(key);note(error.message);return false;}
   model.delete(key);
   saveSnapshot();model.set(key,record);applyRecord(record);
   buttons();
   note(record.op==='insert'?'已插行，可直接点空行输入。':record.op==='move'?'已移动整块，可撤销。':'已删除该行，可撤销。');
   return true;
 }
 function currentSel(){return doc.getSelection();}
 function rich(path){
   const key=path.join('/'),old=richCache.get(key);if(old)return old;
   const original=nested(data,path);if(typeof original!=='string')return null;
   const x={original,...component(original,{fragment:true})};richCache.set(key,x);return x;
 }
 function sameNode(el,entry,original){
   if(entry.tag!==el.localName)return false;
   if(entry.tag==='img'){
     const loc=entry.loc.attrs?.src;if(!loc)return !el.hasAttribute('src');
     return original.slice(loc.startOffset,loc.endOffset).replace(/^src\s*=\s*/i,'').replace(/^["']|["']$/g,'')===el.getAttribute('src');
   }
   if(entry.tag==='svg')return !!el.querySelector('path,rect,text,g')&&entry.node?.childNodes?.length>0;
   const id=nodeMarkup(entry);return id?el.id===id:normalize(entry.text.value)===normalize(readText(el).value);
 }
 function resolve(t){
   const known=data?locateKnown(t,data):null;
   const graphic=t.closest('img,svg');
   if(known){
     const original=nested(data,known.path);
     if(typeof original!=='string')return null;
     if(graphic&&known.rich&&known.el.contains(graphic)){
       const ref=layout.reference(graphic);
       const rs=rich(known.path).entries.filter(e=>e.tag===graphic.localName&&(ref?.loc?e.loc.startOffset===ref.loc.a:sameNode(graphic,e,original)));
       if(rs.length===1)return {...known,el:graphic,scopeEl:known.el,entry:rs[0],original,image:graphic.localName==='img',graphic:true};
       return null;
     }
     const box=known.rich?rich(known.path):null;
     const key='field:'+known.path.join('/');
     const now=readText(known.el).value;
     if(known.rich ? now!==box.rootText.value&&now!==model.get(key)?.next : now!==(known.prefix||'')+original&&now!==model.get(key)?.next)return null;
     return {...known,original,text:box?.rootText,originalView:known.rich?box.rootText.value:(known.prefix||'')+original};
   }
   if(data){
     const n=t.closest('#mainContent .panel.prose :is(p,li,td,th,h4,h5,blockquote,img,svg)');
     const nav=doc.querySelector('#sidebarNav [data-nav="company"].active');
     const idx=nav?data.companies.findIndex(c=>c.id===nav.dataset.id):-1;
     if(!n||idx<0)return null;
     const path=['companies',idx,'overviewHtml'], x=rich(path);if(!x)return null;
     const re=x.entries.filter(e=>sameNode(n,e,x.original));if(re.length!==1)return null;
     const e=re[0];return {el:n,path,rich:true,entry:e,original:x.original,text:e.text,originalView:e.text.value,image:e.tag==='img',graphic:['img','svg'].includes(e.tag)};
   }
   const target=t.closest(editableTags);if(!target||target===doc.body||target.closest('nav,form,button,input,select,textarea,a'))return null;
   const rs=staticTree.entries.filter(e=>sameNode(target,e,raw));
   if(rs.length!==1)return null;const e=rs[0];
   if(!['img','svg'].includes(e.tag)&&e.text.value!==readText(target).value&&!baseline.has(target))return null;
   return {el:target,entry:e,original:raw,text:e.text,originalView:e.text.value,image:e.tag==='img',graphic:['img','svg'].includes(e.tag)};
 }
 function keyOf(b){return b.graphic||b.entry?(b.path?.join('/')||'static')+'@'+b.entry.loc.startOffset:'field:'+b.path.join('/');}
 function saveSnapshot(){
  undo.push(new Map(model));if(undo.length>40)undo.shift();redo.length=0;
 }
 function finish(){
   if(!current)return true;
   const {b,before,attributes,beforeMarkup:currentBeforeMarkup}=current, el=b.el;
   if(current.composing){note('请先结束输入法组词。');return false;}
   // Capture only user text; page scripts are kept as-is, and no editor markup is saved.
   const next=el.isConnected?readText(el).value:current.last;
   current=null;
   if(attributes===null)el.removeAttribute('contenteditable');else el.setAttribute('contenteditable',attributes);
   if(next===before)return true;
   try{
    if(b.documentRef)return commitDocs([b.documentRef],()=>{},'已修改，另存后生效。',new Map([[b.documentRef,currentBeforeMarkup]]));
    if(b.row){
      const {ref,cell}=b.row,key='rowtext:'+ref.id+':'+cell;
      saveSnapshot();
      const prior=model.get(key);
      const record={kind:'rowtext',key:ref.key,ref,cell,text:next==='\n'?'':next,before:prior?.before??''};
      model.set(key,record);layout.apply(record);
      note('已修改新增行，另存后生效。');buttons();return true;
    }
    const key=keyOf(b);
    const patch=b.path&&!b.rich?next.slice(next.startsWith(b.prefix||'')?(b.prefix||'').length:0):
       editText(b.original,{text:b.text},next,{inline:true});
    saveSnapshot();
    if(next===b.originalView)model.delete(key);
    else model.set(key,{b,next,patch,kind:'text'});
    if(el.isConnected)baseline.set(el,b);
    note('已修改，另存后生效。');buttons();return true;
   }catch(err){if(el.isConnected)replayText(el,next,before);note(err.message||'未能保存这一处。');buttons();return false;}
 }
 function start(b,x,y){
   if(current?.b.el===b.el)return;
   if(!finish())return;
   selected=b;buttons();
   if(b.graphic){note(b.image?'已选中图片。':'已选中图示。');return;}
   const el=b.el;const before=readText(el).value;
   current={b,before,last:before,attributes:el.getAttribute('contenteditable'),beforeMarkup:b.documentRef?markupOf(b.documentRef.el):null,composing:false};
   el.setAttribute('contenteditable','true');el.focus({preventScroll:true});
   const r=doc.caretRangeFromPoint?.(x,y),s=currentSel();
   if(r&&el.contains(r.startContainer)){s.removeAllRanges();s.addRange(r);}
   else {const z=doc.createRange();z.selectNodeContents(el);z.collapse(false);s.removeAllRanges();s.addRange(z);}
   note('直接输入，可在当前区块内跨行选改。');
 }
 function pick(e){
   if(e.button!==0||floating(e)||gutter.isMoving()||!e.target.closest)return;
   const target=e.target;
   let editable=target.closest('p,h1,h2,h3,h4,h5,h6,li,blockquote,td,th,figcaption,.ce-image-caption');
   if(!editable)for(let el=target;el&&el!==doc.body;el=el.parentElement)if(layout.isTextRow(el)){editable=el;break;}
   const richLeaf=data&&editable&&editable.closest('.paper-sec-body.prose,.qa-body,#pitchBody')&&locateKnown(editable,data)?.rich;
   const owner=editable&&(managed(editable)??(richLeaf||layout.isTextRow(editable)||editable.closest('table,figure,.ce-inline-figure')?docTools.locate(editable):null));
   if(owner&&(richLeaf||owner.new&&owner.custom||managed(editable)||editable.closest('table'))&&!target.closest('img,svg,a[href],button,input,select,textarea')){
     if(!current?.b.el.contains(target))start({el:editable,documentRef:owner},e.clientX,e.clientY);
     if(editable.matches('td,th')){tableCell=editable;tableEdges.select(editable);const info=docTools.docInfo(editable);if(info?.table)gutter.notifySelection({ref:layout.line(layout.loc(editable,{allowEditing:true})),binding:{el:editable,docInfo:info},el:editable});}return;
   }
   const row=layout.newBinding(target);
   if(row){start({el:row.el,row},e.clientX,e.clientY);return;}
   if(target.closest('input,button,textarea,select,label,summary,a[href]')){finish();const a=target.closest('a[href]');if(a&&e.altKey){e.preventDefault();docUi.showExistingLink(a);}return;}
   const graphic=target.closest('img,svg');
   if(current?.b.el.contains(target)&&!graphic)return;
   let knownEl=target;while(knownEl&&!baseline.has(knownEl))knownEl=knownEl.parentElement;
   const info=graphic&&docTools.docInfo(graphic);
   const b=graphic?(baseline.get(graphic)||resolve(target)||(info?.img?{el:info.img,graphic:true,image:true,docInfo:info}:null)):(knownEl&&baseline.get(knownEl))||resolve(target);
   if(!b){finish();selected=null;buttons();if(target.closest('p,h1,h2,h3,h4,li,img,svg'))note('这里暂不能安全写回原文件；请选其他正文或图片。');return;}
   // Keep the original navigation. Cards and collapsed Q&A enter edit mode with a double-click.
   const interactive=target.closest('[data-open-proj],.qa-head');
   if(interactive&&!e.altKey){finish();return;}
   if(interactive)e.preventDefault();
   start(b,e.clientX,e.clientY);
   const pic=graphic&&docTools.docInfo(graphic);if(pic?.img)docUi.showPicture(pic,()=>{selected={...b,docInfo:pic};action('replace');});
   if(b.graphic||b.qaPath)gutter.notifySelection({ref:layout.line(layout.loc(target,{allowEditing:true})),binding:b,el:b.el});
 }
 function click(e){
   if(floating(e))return;
   if(e.altKey&&e.target.closest('a[href]')){e.preventDefault();e.stopPropagation();return;}
   if(current?.b.el.contains(e.target)&&e.target.closest('[data-open-proj],.qa-head')){e.preventDefault();e.stopPropagation();}
 }
 function rendered(binding,selector){
   if(binding.el.isConnected)return binding.el;
   const possible=doc.querySelectorAll(selector);
   for(const el of possible){
     const lookup=resolve(el);
     if(lookup&&(binding.path?samePath(lookup.path,binding.path):lookup.entry?.loc?.startOffset===binding.entry?.loc?.startOffset)&&(!binding.graphic||lookup.entry?.loc?.startOffset===binding.entry?.loc?.startOffset))return el;
   }
   return null;
 }
 function findNode(b){
   if(b.qaPath&&b.qa&&!b.qa.isConnected&&b.kind==='qa')return [...doc.querySelectorAll('[data-qa-uid]')].find(n=>n.dataset.qaUid===b.qa.dataset.qaUid);
   const t=b.el.localName;
   if(!/^[a-z][a-z0-9-]*$/.test(t))return null;
   return rendered(b,b.el.id&&scope.CSS?.escape?'#'+scope.CSS.escape(b.el.id):t);
 }
 function applyRecord(record,inverse=false){
   const {b,kind}=record;
   if(kind==='layout'||kind==='rowtext')return layout.apply(record,inverse);
   if(kind==='document')return restoreMarkup(doc,layout,record.ref,inverse?record.before:record.markup);
   if(kind==='qa'){
     const q=b.qa?.isConnected?b.qa:[...doc.querySelectorAll('[data-qa-uid]')].find(n=>n.dataset.qaUid===b.qa.dataset.qaUid);
     if(q)q.hidden=!inverse;return;
   }
   const el=findNode(b);if(!el)return;
   if(kind==='delete'){el.hidden=!inverse;return;}
   if(kind==='image'){
      const src=inverse?record.src:record.data;
      if(src===null)el.removeAttribute('src');else if(el.getAttribute('src')!==src)el.setAttribute('src',src);
      baseline.set(el,b);
      if(inverse&&record.srcset!==null)el.setAttribute('srcset',record.srcset);else el.removeAttribute('srcset');
      return;
   }
   const to=inverse?b.originalView:record.next;
   const from=inverse?record.next:b.originalView;
   if(readText(el).value===from){replayText(el,from,to);baseline.set(el,b);}
 }
 function restoreStack(from,to){
   if(!finish()||!from.length)return;
   const after=from.pop(), prior=new Map(model);to.push(prior);
   for(const [key,x] of [...model].reverse())if(after.get(key)!==x)applyRecord(x,true);
   model.clear();for(const [key,x] of after){model.set(key,x);if(prior.get(key)!==x)applyRecord(x);}
   gutter.reset();tableEdges.hide();docUi.hide();
   buttons();note('已恢复编辑步骤。');
 }
 function textOp(b,patch){
   if(b.entry)return {a:b.entry.loc.startOffset,b:b.entry.loc.endOffset,v:patch.slice(b.entry.loc.startOffset,patch.length-(b.original.length-b.entry.loc.endOffset))};
   return null;
 }
 function exportSource(){
   const list=[...model.values()],qOps=list.filter(x=>x.kind==='qa');
   const structured=list.filter(x=>x.kind==='document');
   const structural=list.filter(x=>x.kind==='layout'||x.kind==='rowtext');
   const docs=new Map();const keep=list.filter(x=>!['qa','layout','rowtext','document'].includes(x.kind)&& !qOps.some(y=>x.b.path?.slice(0,y.b.qaPath.length).join('/')===y.b.qaPath.join('/')));
   for(const x of keep){
     const key=x.b.path?.join('/')||'$static';if(!docs.has(key))docs.set(key,[]);
     docs.get(key).push(x);
   }
   for(const r of [...structural,...structured])if(!docs.has(r.key))docs.set(r.key,[]);
   let result=raw;
   for(const [key,values] of docs){
     const layoutOps=structural.filter(r=>r.key===key);
     const composites=structured.filter(r=>r.key===key&&!structured.some(other=>other!==r&&other.key===r.key&&other.ref.loc&&r.ref.loc&&other.ref.loc.a<r.ref.loc.a&&other.ref.loc.b>r.ref.loc.b));
     if(layoutOps.length||composites.length){
       const group=layoutOps.find(x=>x.kind==='layout');
       const source=composites[0]?.ref.group??(group&&(group.src||group.anchor).group);
       if(!source)continue;
       if(qOps.some(y=>source.path?.slice(0,y.b.qaPath.length).join('/')===y.b.qaPath.join('/')))continue;
       const edits=values.flatMap(x=>{
         const b=x.b;
         if(x.kind==='image')return swapImage(b.original,b.entry,x.data,{changesOnly:true});
         if(x.kind==='delete')return [textOp(b,x.patch)];
         if(!b.rich&&b.path)throw Error('这一段是动态字段，请先另存没有混合布局的副本。');
         return editText(b.original,{text:b.text},x.next,{inline:true,changesOnly:true});
       }).filter(e=>!composites.some(c=>c.ref.loc&&e.a>=c.ref.loc.a&&e.b<=c.ref.loc.b));
       for(const x of composites)if(x.ref.loc)edits.push({...x.ref.loc,v:x.markup});
       let value=writeLayout(source.raw,edits,layoutOps,composites);
       // The handbook assigns IDs to headings in its TOC at render time. Keep them
       // in the live view, but never persist newly introduced runtime IDs.
       if(source.path&&source.root?.matches('.paper-sec-body,.qa-body,#pitchBody')){
         const originalIds=new Set([...source.raw.matchAll(/\bid\s*=\s*["'](toc-h-\d+)["']/gi)].map(x=>x[1]));
         value=value.replace(/(<h[34]\b[^>]*?)\s+id=["'](toc-h-\d+)["']/gi,(all,head,id)=>originalIds.has(id)?all:head);
       }
       result=source.path?field(result,root.a,source.path,value):value;
       continue;
     }
     const b=values[0].b;
     const fieldEdit=values.find(x=>!x.b.entry);
     const set=values.filter(x=>x.b.entry);
     if(!fieldEdit&&set.length===1){
       result=b.path?field(result,root.a,b.path,set[0].patch):set[0].patch;
       continue;
     }
     // Graphic operations use original source ranges. Map them after any text edits in that same field.
     let value=fieldEdit?.patch??b.original;
     const ops=set.map(x=>{
       if(!fieldEdit)return textOp(x.b,x.patch);
       const rebuilt=component(value,{fragment:true}).entries.filter(e=>e.tag===x.b.entry.tag);
       const orig=rich(b.path).entries.filter(e=>e.tag===x.b.entry.tag), index=orig.indexOf(x.b.entry);
       const loc=rebuilt[index]?.loc;
       if(!loc)throw Error('这段正文和图块的编辑相互重叠，请先撤销其中一处。');
       return {...textOp(x.b,x.patch),a:loc.startOffset,b:loc.endOffset};
     });
     value=patches(value,ops);
     result=b.path?field(result,root.a,b.path,value):value;
   }
   // Deleting array items from highest to lowest keeps question indexes valid.
   qOps.sort((a,b)=>b.b.qaPath.at(-1)-a.b.qaPath.at(-1));
   for(const q of qOps)result=dropArrayItem(result,root.a,q.b.qaPath);
   return result;
 }
 function action(k){
   if(k==='undo')return restoreStack(undo,redo);
   if(k==='redo')return restoreStack(redo,undo);
   if(k==='find')return docUi.openFind();
   if(!finish())return;
   if(k==='close'){
     if(model.size&&(!lastSaved||lastSaved.size!==model.size||[...model].some(([key,value])=>lastSaved.get(key)!==value))&&!scope.confirm('退出原页编辑？未另存的编辑不会写入原文件。'))return;
     suspended=true;scope.clearTimeout(noteTimer);gutter.destroy();tableEdges.destroy();docUi.destroy();abort.abort();observer?.disconnect();ui.box.remove();layoutStyle.remove();scope.location.reload();return;
   }
   if(k==='save'){
     try{
       const text=exportSource();const url=URL.createObjectURL(new Blob([bom?'\uFEFF':'',text],{type:'text/html;charset=utf-8'}));
       const a=doc.createElement('a');a.href=url;a.download=name.replace(/\.html?$/i,'')+'-编辑副本.html';a.click();lastSaved=new Map(model);setTimeout(()=>URL.revokeObjectURL(url),30000);note('已另存副本，未覆盖原文件。');
     }catch(err){note(err.message||'无法保存本次编辑。');}
     return;
   }
   const b=selected;if(!b)return;
   if(k==='qa'&&b.qaPath&&scope.confirm('删除整条问答？可以撤销。')){
     saveSnapshot();const record={b,kind:'qa'};model.set('qa:'+b.qaPath.join('/'),record);applyRecord(record);buttons();note('已删除问答。');
   }
   if(k==='drop'&&b.entry&&scope.confirm('删除选中的区块？可以撤销。')){
     try{const record={b,kind:'delete',patch:removeBlock(b.original,b.entry)};saveSnapshot();model.set(keyOf(b),record);applyRecord(record);buttons();note('已删除区块。');}catch(e){note(e.message);}
   }
   if(k==='replace'&&(b.image||b.docInfo?.img)){
     const input=doc.createElement('input');input.type='file';input.accept='image/png,image/jpeg,image/webp,image/gif,image/avif';
     input.onchange=()=>{const f=input.files[0];if(!f)return;if(f.size>5*1024*1024)return note('替换图请控制在 5 MB 以内。');
        const r=new scope.FileReader();r.onload=()=>{if(suspended)return;try{
          const img=b.docInfo?.img??b.el;if(img&&(!b.entry||managed(img)||layout.reference(img.closest('figure,.ce-inline-figure,picture')??img)?.new)){docTools.picture(img,'swap',r.result);return;}
          const base=model.get(keyOf(b)),record={b,kind:'image',patch:swapImage(b.original,b.entry,r.result),data:r.result,src:base?.kind==='image'?base.src:b.el.getAttribute('src'),srcset:base?.kind==='image'?base.srcset:b.el.getAttribute('srcset')};
          saveSnapshot();model.set(keyOf(b),record);applyRecord(record);buttons();note('已替换图片。');
        }catch(e){note(e.message);}};r.readAsDataURL(f);
     };input.click();
   }
 }
 const on=(type,fn)=>doc.addEventListener(type,fn,{capture:true,signal:abort.signal});
 on('pointerdown',pick);on('click',click);
 on('focusout',e=>{if(current?.b.el===e.target)finish();});
 on('input',e=>{if(current?.b.el.contains(e.target))current.last=readText(current.b.el).value;});
 on('compositionstart',()=>{if(current)current.composing=true;});
 on('compositionend',()=>{if(current)current.composing=false;});
  on('paste',e=>{
   if(floating(e))return;
   const cell=e.target.closest?.('td,th'),table=cell&&docTools.docInfo(cell)?.table;
   const text=e.clipboardData?.getData('text/plain')||'';
   if(table&&text.includes('\t')){e.preventDefault();e.stopPropagation();runSafe(()=>docTools.updateTable(table.table,cell,'paste',text));return;}
   const f=[...(e.clipboardData?.files??[])].find(x=>x.type.startsWith('image/')),ref=f&&layout.line(layout.loc(e.target,{allowEditing:true}));
   if(f&&ref&&layout.rowConfig(ref)&&!ref.table){e.preventDefault();docTools.insertFile({ref,after:true},f);return;}
   if(!current?.b.el.contains(e.target))return;e.preventDefault();doc.execCommand('insertText',false,text);
 });
 on('dragover',e=>{
   if(floating(e)||!e.dataTransfer?.types.includes('Files'))return;
   const ref=layout.line(layout.loc(e.target,{allowEditing:true}));
   if(ref&&layout.rowConfig(ref)&&!ref.table){e.preventDefault();e.dataTransfer.dropEffect='copy';}
 });
 on('drop',e=>{
   if(floating(e))return;
   const f=[...(e.dataTransfer?.files??[])].find(x=>x.type.startsWith('image/')),ref=f&&layout.line(layout.loc(e.target,{allowEditing:true}));
   if(f&&ref&&layout.rowConfig(ref)&&!ref.table){e.preventDefault();e.stopPropagation();docTools.insertFile({ref,after:true},f);}
 });
 on('beforeinput',e=>{
   if(!current?.b.el.contains(e.target))return;
   if(e.inputType==='insertParagraph'&&current.b.documentRef&&(current.b.el.matches('p,li,td,th,blockquote,figcaption')||layout.isTextRow(current.b.el))){
     e.preventDefault();doc.execCommand('insertLineBreak',false,null);return;
   }
   if(/^(format|insertFromDrop|insertOrderedList|insertUnorderedList|insertLink)/.test(e.inputType||'')){e.preventDefault();return;}
   const s=currentSel();if(!s?.rangeCount||s.isCollapsed)return;
   if([...current.b.el.querySelectorAll('img,svg,button')].some(n=>s.getRangeAt(0).intersectsNode(n))){e.preventDefault();note('图示和图片请点选后单独处理。');}
 });
 on('keydown',e=>{
   if(e.isComposing||current?.composing)return;
   const inText=current?.b.el.contains(e.target);
   if(!floating(e)&&(e.ctrlKey||e.metaKey)&&!e.altKey){
     if(e.code==='KeyS'&&!e.shiftKey){e.preventDefault();e.stopPropagation();action('save');return;}
     if(!inText&&!e.target.closest?.('input,textarea,select,[contenteditable=true]')&&['KeyZ','KeyY'].includes(e.code)){
       e.preventDefault();e.stopPropagation();action(e.shiftKey||e.code==='KeyY'?'redo':'undo');return;
     }
   }
   if(!inText)return;
   if(e.key==='/'&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!readText(current.b.el).value.trim()){
     const el=current.b.el,ref=layout.line(layout.loc(el,{allowEditing:true}));
     if(ref&&!ref.table&&layout.rowConfig(ref)){
       e.preventDefault();e.stopPropagation();docUi.chooseInsert(el,{ref,after:true},(r,after,markup)=>runSafe(()=>finish()&&commitLayout(layout.insert(r,after,markup))));return;
     }
   }
   if(e.key==='Tab'&&current?.b.el.matches('td,th')&&docTools.docInfo(current.b.el)?.table){
     const cells=[...current.b.el.closest('table').rows].flatMap(row=>[...row.cells]);
     const next=cells[cells.indexOf(current.b.el)+(e.shiftKey?-1:1)];
     if(next){const r=next.getBoundingClientRect(),ref=docTools.locate(next);
       if(ref){e.preventDefault();e.stopPropagation();start({el:next,documentRef:ref},r.left+2,r.top+2);tableEdges.select(next);return;}
     }
   }
   e.stopPropagation();
   if(e.key==='Escape'){finish();e.target.blur?.();}
 });
 observer=new scope.MutationObserver(records=>{
   if(!model.size||!records.some(r=>r.type==='childList'&&[...r.addedNodes].some(n=>n.nodeType===1)))return;
   for(const r of model.values())if(r.b&&current?.b.el!==r.b.el)applyRecord(r);
   const rebuilt=layout.refresh([...model.values()].filter(r=>!r.b));
   if(rebuilt.size)for(const r of model.values())if(r.kind==='document'&&rebuilt.has(r.key)&&r.ref.el.isConnected)applyRecord(r);
 });
 observer.observe(doc.body,{childList:true,subtree:true});buttons();
 note('点正文直接改；移到块左侧可插入或拖动。Ctrl+S 另存副本。');
 return {finish,exportSource,apply:action,notice:ui.box,gutter:gutter.host,tableSurface:tableEdges.host,docSurface:docUi.host,docTools,layout,commitLayout,setStatus:note};
}
const liveKey='__chatExportLocalLive';
if(globalThis.chrome?.runtime?.onMessage&&!globalThis[liveKey]){
 globalThis[liveKey]={};
 chrome.runtime.onMessage.addListener((message,sender,reply)=>{
   if(sender.id!==chrome.runtime.id||message?.type!=='local-html:live')return;
   try{
     const actual=new URL(location.href),expected=new URL(message.href);actual.hash='';expected.hash='';actual.search='';expected.search='';
     if(actual.protocol!=='file:'||actual.href!==expected.href||!(/\.html?$/i.test(actual.pathname))||typeof message.raw!=='string'||message.raw.length>20*1024*1024)throw Error('当前标签页不是刚才打开的本地 HTML。');
     if(globalThis[liveKey].editor){globalThis[liveKey].editor.setStatus('原页编辑已打开。');reply({ok:true});return;}
     globalThis[liveKey].editor=startLive(document,message.raw,message.bom,message.name);reply({ok:true});
   }catch(e){reply({error:e.message});}
 });
}
