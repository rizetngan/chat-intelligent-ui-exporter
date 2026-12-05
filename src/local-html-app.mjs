import {inspect, field, dropArrayItem, component, safeText, editText, swapImage, removeBlock, blocks} from './local-html-engine.mjs';

const $=id=>document.getElementById(id);
// The acceptance workbench is in Simplified Chinese. Its static shell uses neutral fallback text.
const labelsById={fileName:'PageCraft Editor',docMeta:'离线工作台',open:'打开 HTML',revert:'恢复',toggleEditor:'编辑',light:'白色',dark:'黑色',output:'导出 ▾',save:'另存 HTML 副本',start:'选择文件',restore:'恢复草稿',startFresh:'重新开始',outlineTitle:'目录',previewTitle:'预览',toolsTitle:'编辑',locate:'定位预览',replace:'换图片',deleteBlock:'删除选中块',deleteQa:'删除这条问答'};
for(const [id,value] of Object.entries(labelsById))$(id).textContent=value;
const translate=[['#empty small','离线编辑'],['#empty h1','打开一份 HTML'],['#empty p','点选页面里的文字或图片，改完另存。原文件不会被覆盖。'],['#empty p.aside','也可以把 .html 文件拖到这里。'],['#outline label','筛选内容']];
for(const [selector,value] of translate)document.querySelector(selector).textContent=value;
$('find').placeholder='筛选内容';$('outline').ariaLabel='内容目录';$('canvas').ariaLabel='页面预览';$('preview').title='隔离的文件预览';
$('draftControl').lastChild.textContent=' 在此浏览器保留草稿';
for(const [id,text] of Object.entries({undo:'撤销',redo:'重做',close:'关闭文件',hideEditor:'收起编辑栏'})){ $(id).setAttribute('aria-label',text);$(id).title=text; }
$('revert').title='恢复到打开时的原件；可撤销';
$('toolsPane').ariaLabel='编辑工具';
document.title='PageCraft Editor';
const cap=20*1024*1024;
let original, source, name, info, bom, opened=false, groupId='', fieldId='', previewSource='', entries=[], selected=null, active=null, back=[], forward=[], renderGeneration=0;
const say=(t)=>$('status').textContent=t;
const show=(id,s)=>$(id).hidden=!s;
const on=(id,event,f)=>$(id).addEventListener(event,f);
const state=()=>({source,groupId,fieldId});
const record=(stack,s)=>{stack.push(s);while(stack.length>20||stack.reduce((a,b)=>a+b.source.length,0)>28e6&&stack.length>1)stack.shift();};
const btn=(text,className,action)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.className=className;b.onclick=action;return b;};
const classify=(p)=>p.at(-1)?.endsWith('Html')?'rich':'text';
const label={title:'标题',subtitle:'副标题',careerArcHtml:'职业主线',stageTransitionsHtml:'阶段过渡',techTimelineHtml:'技术路线',mgmtEvolutionHtml:'管理进阶',metricsMasterHtml:'指标总表',coreCompetencyHtml:'核心胜任力',name:'名称',period:'时间',role:'角色',domain:'业务领域',tagline:'摘要',overviewHtml:'公司概览',stage:'阶段',oneLiner:'项目简介',resumeExprHtml:'简历表述',pitchHtml:'口述稿',bizHtml:'业务与产品',techHtml:'技术与架构',pitfallsHtml:'落地与踩坑',heroCardHtml:'头图',summaryCardsHtml:'摘要图示',q:'问题',aHtml:'回答'};
function buildGroups(d){
  const fields=(obj,path,keys)=>keys.filter(k=>typeof obj?.[k]==='string').map(k=>({path:[...path,k],name:label[k]||k,value:obj[k],kind:classify([...path,k])}));
  const qs=(arr,path,prefix)=>Array.isArray(arr)?arr.flatMap((o,i)=>o&&typeof o.q==='string'?[{id:path.join('/')+'/'+i,name:prefix+' · '+o.q,fields:fields(o,[...path,i],['q','aHtml']),drop:[...path,i]}]:[]):[];
  return [{id:'global',name:'全局总览',fields:fields(d.global,['global'],['title','subtitle','careerArcHtml','stageTransitionsHtml','techTimelineHtml','mgmtEvolutionHtml','metricsMasterHtml','coreCompetencyHtml'])},
    ...qs(d.global.globalQa,['global','globalQa'],'全局问答'),
    ...d.companies.flatMap((c,i)=>c&&typeof c==='object'?[{id:'company/'+i,name:'公司 · '+(c.name||i+1),fields:fields(c,['companies',i],['name','period','role','domain','tagline','overviewHtml'])}]:[]),
    ...d.projects.flatMap((p,i)=>{if(!p||typeof p!=='object')return [];const pp=['projects',i];return [{id:'project/'+i,name:'项目 · '+(p.title||i+1),fields:[...fields(p,pp,['title','period','stage','oneLiner','resumeExprHtml','pitchHtml']),...fields(p.tabs,[...pp,'tabs'],['bizHtml','techHtml','pitfallsHtml']),...fields(p,pp,['heroCardHtml','summaryCardsHtml'])]},...qs(p.tabs?.qa,[...pp,'tabs','qa'],p.title||'项目问答')];})].filter(g=>g.fields.length);
}
let groups=[],currentGroup=null,isRich=false;
let inline=null, syncTimer=0;
let editorOpen=false, previewTheme='light', recoveryCandidate=null, draftDismissed=false, lastExport=null;
function showEditor(value){
  editorOpen=!!value&&opened;
  $('toggleEditor').setAttribute('aria-expanded',String(editorOpen));
  $('toggleEditor').title=editorOpen?'收起编辑工具；预览仍可直接编辑':'展开编辑工具；预览可直接编辑';
  show('toolsPane',editorOpen);$('desk').classList.toggle('editing-open',editorOpen);
}
function setTheme(next){
  previewTheme=next==='dark'?'dark':'light';
  for(const k of ['light','dark'])$(k).setAttribute('aria-pressed',String(k===previewTheme));
  const d=$('preview').contentDocument;if(!d?.documentElement)return;
  d.documentElement.dataset.theme=previewTheme;
  d.documentElement.dataset.lhTheme=previewTheme;
  $('preview').style.background=previewTheme==='dark'?'#171d19':'#ffffff';
}
function showExport(value){
  show('exportMenu',value);
  $('output').setAttribute('aria-expanded',String(value));
}
function renderRecovery(){
  const d=recoveryCandidate;
  const available=!draftDismissed&&d&&(!opened||(d.original===original&&d.name===name&&source===original&&d.source!==original));
  show('recovery',Boolean(available));
  if(available)$('recoveryText').textContent=opened?'发现此文件的本地草稿':'发现本地草稿：'+d.name;
}
function restoreRecovery(){
  const d=recoveryCandidate;if(!d)return;
  draftDismissed=true;
  openFile(d.source,d.name,d.bom);
  original=d.original;$('remember').checked=true;
  updateButtons();renderRecovery();say('已恢复本机草稿。');
}

function updateButtons(){
  $('undo').disabled=!back.length;$('redo').disabled=!forward.length;$('save').disabled=!opened;
  $('revert').disabled=!opened||source===original;
  show('fileActions',opened);
  $('fileName').textContent=opened?name:'PageCraft Editor';
  $('docMeta').textContent=opened?(info?.mode==='handbook'?'手册 · '+(info.data.projects.length)+' 个项目':'本地 HTML')+(source!==original?' · 已修改':''):'离线工作台';
  renderRecovery();
}
function refresh(){
  clearTimeout(syncTimer);inline=null;
  info=inspect(source);groups=info.mode==='handbook'?buildGroups(info.data):[];const g=groups.find(g=>g.id===groupId)||groups[0];groupId=g?.id||'';currentGroup=g||null;
  active=g?.fields.find(f=>f.path.join('/')===fieldId)||g?.fields[0]||null;fieldId=active?.path.join('/')||'';
  show('empty',false);show('desk',true);show('fields',groups.length>0);show('deleteQa',Boolean(g?.drop));
  $('sectionLabel').textContent=active?.name||'';
  $('fields').replaceChildren(...(g?.fields||[]).map(f=>{const b=btn(f.name,'chip',()=>{if(!flushInline())return;fieldId=f.path.join('/');refresh();});b.setAttribute('aria-pressed',String(f===active));return b;}));
  isRich=Boolean(active?.kind==='rich');
  previewSource=active?.value??source;
  const result=active&&!isRich?{html:'<p data-lh-node="0">'+safeText(active.value)+'</p>',entries:[{plain:true,tag:'p',text:{value:active.value}}]}:component(previewSource,{fragment:isRich,tree:info.tree});
  entries=result.entries;renderOutline();
  const originCSS=(active&&info.styles?'<style>'+info.styles.replace(/<\/style/gi,'<\\/style')+'</style>':'');
  const sc='<style>html{min-height:100%;overflow:auto}body{min-height:100%}html[data-lh-theme="light"]{color-scheme:light}html[data-lh-theme="dark"]{color-scheme:dark;background:#171d19;color:#edf2ed}html[data-lh-theme="dark"] body{background-color:#171d19;color:#edf2ed}html[data-lh-theme="dark"] :where(h1,h2,h3,h4,h5,h6,p,li,a,td,th){color:inherit}html[data-lh-theme="dark"] :where(pre,code,blockquote){background-color:#242d26;color:#e3eee5}[data-lh-active], [data-lh-node]:hover{outline:2px solid #638871!important;outline-offset:2px!important;} .lh-reading-field{padding:24px;white-space:normal}img{max-width:100%;cursor:pointer}[data-lh-node]{overflow-wrap:anywhere} [contenteditable]:focus{outline:none} .lh-reading-field>p:empty{min-height:1.5em}</style>';
  const csp='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:; form-action \'none\'; base-uri \'none\'">';
  const p=active?'<head>'+csp+originCSS+sc+'</head><body><article class="lh-reading-field">'+result.html+'</article></body>':result.html.replace(/<head(?:\s[^>]*)?>/i,m=>m+csp+sc);
  const frame=$('preview'), generation=++renderGeneration;
  frame.onload=()=>{
    if(generation!==renderGeneration)return;
    const d=frame.contentDocument;if(!d)return;
    setTheme(previewTheme);
    const host=active?(isRich?d.querySelector('.lh-reading-field'):d.querySelector('[data-lh-node="0"]')):d.body;
    if(!host)return;
    if(active&&!isRich)d.body.style.whiteSpace='pre-wrap';
    host.contentEditable='true';host.setAttribute('aria-label','在预览内直接编辑');host.spellcheck=false;
    for(const n of host.querySelectorAll('img,svg,hr')){n.contentEditable='false';n.draggable=false;}
    let start=domText(host);
    const reference=active&&!isRich?{value:active.value,ranges:[]}:result.rootText;
    const compatible=start===reference.value || (active&&!isRich&&start.replace(/\r\n?/g,'\n')===reference.value.replace(/\r\n?/g,'\n'));
    inline={host,start,base:source,raw:previewSource,reference,plain:Boolean(active&&!isRich),active,offset:info.a,composing:false,dirty:false,compatible};
    if(!compatible){host.contentEditable='false';say('这部分排版无法安全回写，已保留原文。仍可点选图片或区块。');}
    d.addEventListener('click',e=>{
      const n=e.target.closest?.('[data-lh-node]');
      if(e.target.closest?.('a,button'))e.preventDefault();
      if(!$('exportMenu').hidden)showExport(false);
      if(!n||!d.getSelection()?.isCollapsed)return;
      select(Number(n.dataset.lhNode));
    },true);
    host.addEventListener('compositionstart',()=>{if(inline)inline.composing=true;});
    host.addEventListener('compositionend',()=>{if(!inline)return;inline.composing=false;inline.dirty=true;scheduleInline();});
    host.addEventListener('beforeinput',e=>{
      const kind=e.inputType||'';
      if(/^(insertFromDrop|insertOrderedList|insertUnorderedList|format|insertLink)/.test(kind)||(!e.isComposing&&/^(delete|insert)/.test(kind)&&touchesAtomic(d,e.getTargetRanges?.()))){
        e.preventDefault();say('图片和图示请用预览工具栏删除；文字可直接跨行编辑。');
      }
    });
    host.addEventListener('input',()=>{if(!inline)return;inline.dirty=true;scheduleInline();});
    host.addEventListener('paste',e=>{
      e.preventDefault();
      if(touchesAtomic(d)){say('请先取消包含图片或图示的选区。');return;}
      d.execCommand('insertText',false,e.clipboardData?.getData('text/plain')||'');
    });
    host.addEventListener('drop',e=>e.preventDefault());
    d.addEventListener('submit',e=>e.preventDefault(),true);
    if(pendingScroll){frame.contentWindow.scrollTo(0,pendingScroll);pendingScroll=0;}
  };
  clearSelection();frame.srcdoc='<!doctype html>'+p;updateButtons();
}
function domText(host){
  let value='';
  const breakBlock=()=>{if(value&&!value.endsWith('\n'))value+='\n';};
  function walk(n){
    if(n.nodeType===3){value+=n.nodeValue;return;}
    const tag=n.localName;
    if(!tag||['style','img','svg','hr'].includes(tag))return;
    if(tag==='br'){value+='\n';return;}
    const block=n!==host&&blocks.has(tag);
    if(block)breakBlock();
    for(const c of n.childNodes)walk(c);
    if(block)breakBlock();
  }
  walk(host);return value;
}
function touchesAtomic(d,targetRanges=[]){
  const atomic=[...(inline?.host?.querySelectorAll('img,svg,hr')||[])];
  if(!atomic.length)return false;
  const selection=d.getSelection();
  const ranges=selection?.rangeCount&&!selection.isCollapsed?[selection.getRangeAt(0)]:[];
  for(const t of targetRanges||[]){
    if(t.collapsed)continue;
    const r=d.createRange();
    r.setStart(t.startContainer,t.startOffset);r.setEnd(t.endContainer,t.endOffset);ranges.push(r);
  }
  return ranges.some(r=>atomic.some(n=>r.intersectsNode(n)));
}
function scheduleInline(){
  clearTimeout(syncTimer);
  if(!inline?.composing)syncTimer=setTimeout(()=>flushInline(),380);
}
function flushInline(){
  clearTimeout(syncTimer);
  if(!inline?.dirty)return true;
  if(inline.composing){say('请先结束输入法组词。');return false;}
  const x=inline;
  try{
    const value=x.host.childNodes.length===1&&x.host.firstElementChild?.localName==='br'&&x.start!=='\n'?'':domText(x.host);
    let next=x.base;
    if(value!==x.start){
      const updated=x.plain?value:x.reference.ranges.length?
        editText(x.raw,{text:x.reference},value,{inline:true}):
        x.active?safeText(value).replace(/\n/g,'<br>'):null;
      if(updated===null)throw Error('没有找到可编辑的正文位置。');
      next=x.active?field(x.base,x.offset,x.active.path,updated):updated;
    }
    x.dirty=false;
    if(next!==source){record(back,state());source=next;forward=[];updateButtons();saveDraft();say('已在预览中修改。另存副本后生效。');}
    return true;
  }catch(e){say(e.message);return false;}
}
function currentEntry(){
  if(!flushInline()||selected===null)return null;
  const index=selected, current=inspect(source);
  if(!active)return {entry:component(source,{tree:current.tree}).entries[index],raw:source,current};
  const raw=active.path.reduce((o,k)=>o?.[k],current.data);
  return {entry:component(raw,{fragment:true}).entries[index],raw,current};
}
let pendingScroll=0;
function renderOutline(){
  const q=$('find').value.trim().toLocaleLowerCase();const buttons=[];
  const groupRoot=currentGroup?.drop?(currentGroup.drop[0]==='global'?'global':'project/'+currentGroup.drop[1]):groupId;
  const owner=g=>g.drop[0]==='global'?'global':'project/'+g.drop[1];
  if(groups.length){
    for(const g of groups.filter(g=>q?g.name.toLocaleLowerCase().includes(q):!g.drop||owner(g)===groupRoot)){
      const b=btn(g.name,g.drop?'item sub':'item',()=>{if(!flushInline())return;groupId=g.id;fieldId='';refresh();});b.setAttribute('aria-current',String(g.id===groupId));buttons.push(b);
    }
  }else{
    for(const [i,e] of entries.entries()){
      const t=e.text.value.trim().replace(/\s+/g,' '),head=/^h[1-6]$/.test(e.tag);
      if(!head&&e.tag!=='img'&&!q)continue;
      const n=t.slice(0,68)||e.node.attrs?.find(a=>a.name==='alt')?.value|| (e.tag==='img'?'图片':e.tag);
      if(!n.toLocaleLowerCase().includes(q))continue;
      buttons.push(btn(n,'item',()=>{select(i);$('preview').contentDocument?.querySelector('[data-lh-node="'+i+'"]')?.scrollIntoView({block:'center'});}));
      if(buttons.length>=250)break;
    }
  }
  const list=$('items'),scroll=list.scrollTop;
  list.replaceChildren(...buttons);list.scrollTop=scroll;
  $('outlineCount').textContent=buttons.length.toLocaleString('zh-CN');
  if(!buttons.length){const p=document.createElement('p');p.className='aside';p.textContent=q?'没有找到匹配内容。':'没有目录标题。可直接点页面，或在这里搜索片段。';$('items').append(p);}
}
function clearSelection(){
  selected=null;show('replace',false);show('deleteBlock',false);show('locate',false);
  $('previewHint').textContent=info.scripted?'静态正文可直接编辑':'直接点文字编辑';
  $('selectedTitle').textContent=active?.name||'当前页面';
  $('toolHint').textContent='在预览里点选区块或图片。改字可以直接在预览里完成。';
}
function select(index){
  const e=entries[index];if(!e)return;selected=index;
  const d=$('preview').contentDocument;
  d?.querySelector('[data-lh-active]')?.removeAttribute('data-lh-active');
  const image=e.tag==='img';
  const node=d?.querySelector('[data-lh-node="'+index+'"]');
  if(!e.plain)node?.setAttribute('data-lh-active','');
  show('replace',image);show('deleteBlock',!e.plain&&(Boolean(e.loc.endTag)||image));show('locate',true);
  $('selectedTitle').textContent=e.plain?(active?.name||'文字'):image?'已选中图片':'已选中区块';
  $('toolHint').textContent=image?'换图会将新图嵌入另存的 HTML。':(e.text.value.trim().replace(/\s+/g,' ').slice(0,130)||'可以在预览里继续选中其他内容。');
}
function mutate(next,note){
  if(next===source)return say('没有需要应用的更改。');
  pendingScroll=$('preview').contentWindow?.scrollY||0;record(back,state());forward=[];source=next;refresh();saveDraft();say(note);
}
function updatePreview(next,note,current){mutate(active?field(source,current.a,active.path,next):next,note);}
function history(from,to){
  if(!flushInline()||!from.length)return;
  pendingScroll=$('preview').contentWindow?.scrollY||0;record(to,state());({source,groupId,fieldId}=from.pop());refresh();saveDraft();say('已恢复到该编辑步骤。');
}
function openFile(data,n,b=false){
  original=source=data;name=n;bom=b;groupId=fieldId='';back=[];forward=[];lastExport=null;opened=true;
  $('find').value='';$('items').scrollTop=0;showEditor(false);showExport(false);refresh();
  say(info.mode==='handbook'?'已打开手册。先选项目，再选章节。':'已打开。另存会生成新的 HTML，不会覆盖原件。');
}
async function readFile(f){
  if(!f)return;
  if(!/\.html?$/i.test(f.name)||f.size>cap)return say('请选择 20 MB 以内的 .html 或 .htm 文件。');
  if(opened&&!flushInline())return;
  if(opened&&source!==original&&source!==lastExport&&!confirm('当前文件有更改。继续打开另一个文件？'))return;
  try{
    const bytes=new Uint8Array(await f.arrayBuffer());
    const b=bytes[0]===239&&bytes[1]===187&&bytes[2]===191;
    const s=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    if(!s.trim()||s.includes('\u0000'))throw Error('文件没有可读的 HTML 内容。');
    openFile(s,f.name,b);saveDraft();
  }catch(e){say(e instanceof TypeError?'目前请使用 UTF-8 编码的 HTML。':e.message);}
}
function dbOp(mode,fn){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('local-html-drafts',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('files');
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{const d=req.result;const tx=d.transaction('files',mode),r=fn(tx.objectStore('files'));tx.oncomplete=()=>{d.close();resolve(r.result);};tx.onerror=()=>{d.close();reject(tx.error);};};
  });
}
function saveDraft(notify=false){
  if(!opened||!$('remember').checked)return;
  dbOp('readwrite',s=>s.put({name,bom,source,original},'last')).then(()=>{if(notify)say('草稿已保留在此浏览器。');}).catch(()=>say('这次草稿未能保存；请先另存 HTML。'));
}
on('remember','change',()=>{if($('remember').checked){if(flushInline())saveDraft(true);}else dbOp('readwrite',s=>s.delete('last')).catch(()=>say('未能删除上一次草稿。'));});
dbOp('readonly',s=>s.get('last')).then(d=>{if(d){recoveryCandidate=d;renderRecovery();}}).catch(()=>{});
on('restore','click',restoreRecovery);
on('startFresh','click',()=>{draftDismissed=true;renderRecovery();});
on('toggleEditor','click',()=>showEditor(!editorOpen));
on('hideEditor','click',()=>{showEditor(false);$('toggleEditor').focus();});
on('light','click',()=>setTheme('light'));
on('dark','click',()=>setTheme('dark'));
on('output','click',()=>showExport($('exportMenu').hidden));
on('revert','click',()=>{
  if(flushInline()&&source!==original&&confirm('恢复到打开时的原始内容？本次恢复可撤销。'))mutate(original,'已恢复原始内容。');
});
on('close','click',()=>{
  if(!flushInline()||(source!==original&&source!==lastExport&&!confirm('当前更改尚未另存。关闭这个文件？')))return;
  opened=false;inline=null;clearTimeout(syncTimer);++renderGeneration;$('preview').srcdoc='';
  showEditor(false);showExport(false);show('desk',false);show('empty',true);updateButtons();say('已关闭文件。');
});
on('locate','click',()=>{
  if(selected===null)return;
  $('preview').contentDocument?.querySelector('[data-lh-node="'+selected+'"]')?.scrollIntoView({block:'center'});
});
document.addEventListener('click',e=>{if(!e.target.closest('.output'))showExport(false);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('exportMenu').hidden){showExport(false);$('output').focus();}});

for(const id of ['open','start'])on(id,'click',()=>$('file').click());
on('file','change',()=>{const f=$('file').files[0];$('file').value='';readFile(f);});
for(const e of ['dragover','drop'])window.addEventListener(e,x=>{if(!x.dataTransfer?.types.includes('Files'))return;x.preventDefault();if(e==='drop')readFile(x.dataTransfer.files[0]);});
on('find','input',renderOutline);
on('undo','click',()=>history(back,forward));
on('redo','click',()=>history(forward,back));
on('deleteBlock','click',()=>{
  const x=currentEntry();if(!x?.entry||!confirm('删除选中的内容块？可撤销。'))return;
  try{updatePreview(removeBlock(x.raw,x.entry),'已删除内容块。',x.current);}catch(e){say(e.message);}
});
on('deleteQa','click',()=>{
  if(!currentGroup?.drop||!flushInline()||!confirm('删除整条问答，包括问题和回答？可撤销。'))return;
  try{const next=dropArrayItem(source,inspect(source).a,currentGroup.drop);mutate(next,'已删除整条问答。');}catch(e){say(e.message);}
});
on('replace','click',()=>$('imageFile').click());
on('imageFile','change',()=>{
  const f=$('imageFile').files[0],gen=renderGeneration,index=selected;$('imageFile').value='';
  if(!f||index===null)return;
  if(f.size>5*1024*1024)return say('替换图请控制在 5 MB 以内。');
  const r=new FileReader();r.onload=()=>{
    if(gen!==renderGeneration||index!==selected)return;
    try{const x=currentEntry();if(x?.entry)updatePreview(swapImage(x.raw,x.entry,r.result),'已换图，新图已嵌入 HTML。',x.current);}catch(e){say(e.message);}
  };
  r.onerror=()=>say('读不到这张图片。');r.readAsDataURL(f);
});
on('save','click',()=>{
  if(!opened||!flushInline())return;
  showExport(false);lastExport=source;
  const blob=new Blob([bom?'\uFEFF':'',source],{type:'text/html;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name.replace(/\.(?:html|htm)$/i,'')+'-编辑副本.html';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);say('已发起下载。另存副本不修改原文件。');
});
