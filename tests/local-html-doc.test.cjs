const {test}=require('node:test'),A=require('node:assert/strict'),{JSDOM}=require('jsdom');
async function setup(html){
 const dom=new JSDOM(html,{url:'file:///acceptance.html',pretendToBeVisual:true}),d=dom.window.document;
 const {startLive}=await import('../src/local-html-live.mjs');
 const attach=dom.window.Element.prototype.attachShadow;
 dom.window.Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'});};
 dom.window.Element.prototype.getClientRects=function(){return [{width:300,height:30}]};
 const ed=startLive(d,html,false,'acceptance.html');
 const $=s=>d.querySelector(s),T=ed.docTools;
 const pick=(n,start=0,end=n.length)=>{const r=d.createRange();r.setStart(n,start);r.setEnd(n,end);return r;};
 return {d,ed,T,$,pick,close:()=>dom.window.close()};
}
test('format ranges, clear just the selection, convert paragraphs, and undo without rewriting adjacent markup',async()=>{
 const raw='<!doctype html><main><p id="p">alpha <em>beta</em> gamma</p><p id="q">delta</p><details><summary>Toggle</summary><p>safe</p></details></main>';
 const {d,ed,T,$,pick,close}=await setup(raw);
 try{
  A(T.formatRange(pick($('#p').firstChild,0,5),'bold'));
  A(T.formatRange(pick($('#p span').firstChild),'size','24'));
  A(T.formatRange(pick($('#p span span').firstChild),'color','#a7413d'));
  A.match(ed.exportSource(),/font-weight: 700.*font-size: 24px.*color: rgb\(167, 65, 61\)/);
  A(T.formatRange(pick($('#p span span span').firstChild,1,4),'clear'));
  A.equal($('#p').textContent,'alpha beta gamma');
  A.match($('#p').innerHTML,/>a<\/span>[\s\S]*lph[\s\S]*>a<\/span>/);
  A(T.block($('#q'),'ul'));A.equal($('ul#q li').textContent,'delta');
  A(T.block($('#q'),'ol'));A(T.block($('#q'),'h2'));
  A.match(ed.exportSource(),/<h2 id="q">delta<\/h2>/);
  ed.apply('undo');A($('ol#q li'));ed.apply('redo');A($('h2#q'));
  A.match(ed.exportSource(),/<details><summary>Toggle<\/summary><p>safe<\/p><\/details>/);
 }finally{close();}
});
test('safe links update and unlink; find-and-replace does not change navigation or link addresses',async()=>{
 const raw='<!doctype html><nav><a href="#q">needle</a></nav><main><p id="p">needle needle</p><p id="q">needle <a href="https://example.org/needle">text</a></p></main>';
 const {ed,T,$,pick,close}=await setup(raw);
 try{
  A.throws(()=>T.formatRange(pick($('#p').firstChild,0,6),'link','javascript:alert(1)'),/只支持/);
  A(T.formatRange(pick($('#p').firstChild,0,6),'link','https://example.com/first'));A.equal($('#p a').getAttribute('href'),'https://example.com/first');
  A(T.formatRange(pick($('#p a').firstChild),'link','#q'));A.equal($('#p a').getAttribute('href'),'#q');
  A(T.formatRange(pick($('#p a').firstChild),'unlink'));A.equal($('#p a'),null);
  A.equal(T.find('needle',{replace:'result',all:true}).replaced,3);
  const saved=ed.exportSource();A.match(saved,/<nav><a href="#q">needle<\/a><\/nav>/);A.match(saved,/result result/);A.match(saved,/result <a href="https:\/\/example.org\/needle">text/);
  ed.apply('undo');A.match($('#p').textContent,/needle needle/);
 }finally{close();}
});
test('insert table, paste Excel tabs and quoted newlines, edit header and columns, then reopen',async()=>{
 const raw='<!doctype html><main><p id="p">text</p><p id="q">next</p></main>';
 const {d,ed,T,$,close}=await setup(raw);
 try{
  const ref=ed.layout.loc($('#p'));A(ed.commitLayout(ed.layout.insert(ref,true,T.tableMarkup(2,2,true))));
  const table=$('table'),cell=$('tbody td'),paste=new d.defaultView.Event('paste',{bubbles:true,cancelable:true});
  Object.defineProperty(paste,'clipboardData',{value:{files:[],getData:()=>'"line 1\nline 2"\tQ\r\nA\tB\r\nC\tD'}});
  A(!cell.dispatchEvent(paste));A.equal($('tbody tr').cells[0].innerHTML,'line 1<br>line 2');A.equal(table.tBodies[0].rows.length,3);
  A(T.updateTable(table,table.tBodies[0].rows[0].cells[1],'insert-col'));A.equal(table.rows[0].cells.length,3);
  A(T.updateTable(table,table.tBodies[0].rows[0].cells[2],'delete-col'));A.equal(table.rows[0].cells.length,2);
  A(T.updateTable(table,null,'header'));A.equal(table.tHead,null);
  A(T.updateTable(table,null,'header'));A.equal(table.tHead.rows[0].cells.length,2);
  const saved=ed.exportSource();const reopened=new JSDOM(saved);
  A.equal(reopened.window.document.querySelectorAll('tbody tr').length,3);A.match(saved,/line 1<br>line 2/);A.match(saved,/D<\/td>/);A.doesNotMatch(saved,/data-ce-|contenteditable/);reopened.window.close();
  ed.apply('undo');A.equal($('table').tHead,null);
  ed.apply('redo');A($('table').tHead);
 }finally{close();}
});
test('resize and caption original image, paste an embedded image, and preserve both across save',async()=>{
 const raw='<!doctype html><main><p id="p">text</p><img id="picture" src="original.png" alt="original"><p id="q">after</p></main>';
 const {d,ed,T,$,close}=await setup(raw);
 try{
  A(T.picture($('#picture'),'resize',40));A(T.picture($('#picture'),'caption','Photo <caption>'));
  const evt=new d.defaultView.Event('paste',{bubbles:true,cancelable:true});
  const img=new d.defaultView.File([new Uint8Array([137,80,78,71,13,10,26,10])],'test.png',{type:'image/png'});
  Object.defineProperty(evt,'clipboardData',{value:{files:[img],getData:()=>''}});A(!$('#q').dispatchEvent(evt));
  for(let i=0;i<100&&!$('img[src^="data:"]');i++)await new Promise(r=>setTimeout(r,5));
  const saved=ed.exportSource();
  A.match(saved,/<figure[^>]*><img id="picture"[^>]+width: 40%[^>]+><figcaption>Photo &lt;caption&gt;<\/figcaption>/);
  A.match(saved,/src="data:image\/png;base64,/);
  A.match(saved,/<p id="q">after<\/p><figure/);
 }finally{close();}
});
test('rich document edits write into the supported embedded data field and reapply after rerender',async()=>{
 const data={global:{},companies:[],projects:[{id:'p',tabs:{bizHtml:'<p id="a">embedded</p><p id="b">source</p>'}}]};
 const raw='<script id="handbook-data" type="application/json">'+JSON.stringify(data)+'</script><script>/* unchanged runtime */</script><nav id="sidebarNav"><b class="active" data-nav="project" data-id="p"></b></nav><main id="mainContent"><button class="active" data-ptab="biz">Biz</button><section id="tabBody"><div class="prose">'+data.projects[0].tabs.bizHtml+'</div></section></main>';
 const {d,ed,T,$,pick,close}=await setup(raw);
 try{
  A(T.formatRange(pick($('#a').firstChild),'italic'));A.match(ed.exportSource(),/font-style: italic/);
  $('.prose').innerHTML=data.projects[0].tabs.bizHtml;await new Promise(r=>setTimeout(r,0));
  A.match($('#a').innerHTML,/font-style: italic/);
  const out=new JSDOM(ed.exportSource()),p=JSON.parse(out.window.document.querySelector('#handbook-data').textContent).projects[0];
  A.match(p.tabs.bizHtml,/italic/);A.match(ed.exportSource(),/<script>\/\* unchanged runtime \*\/<\/script>/);out.window.close();
 }finally{close();}
});
