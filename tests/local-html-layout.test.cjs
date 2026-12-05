const {test}=require('node:test'),A=require('node:assert/strict'),{JSDOM}=require('jsdom');
async function setup(html){
 const dom=new JSDOM(html,{url:'file:///fixture.html',pretendToBeVisual:true});const {document:d}=dom.window;
 const {startLive}=await import('../src/local-html-live.mjs');
 const attach=dom.window.Element.prototype.attachShadow;
 dom.window.Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'});};
 const ed=startLive(d,html,false,'fixture.html');
 dom.window.confirm=()=>true;
 const point=n=>{const el=typeof n==='string'?d.querySelector(n):n;A(el,n);el.dispatchEvent(new dom.window.MouseEvent('pointerdown',{button:0,bubbles:true,cancelable:true}));};
 const resolve=x=>ed.layout.line(ed.layout.loc(typeof x==='string'?d.querySelector(x):x,{allowEditing:true}));
 const add=(x,after=true)=>{A(ed.commitLayout(ed.layout.insert(resolve(x),after)));return d.querySelector('main > div');};
 const move=(a,b,after=true,inside=false)=>A(ed.commitLayout(ed.layout.move(resolve(a),resolve(b),after,inside)));
 const cut=x=>A(ed.commitLayout(ed.layout.remove(resolve(x))));
 return {d,ed,point,run:k=>ed.apply(k),add,move,cut,close:()=>dom.window.close()};
}
test('inserting between regions, moves blocks, and restores the original source through undo',async()=>{
 const html='<!doctype html><main><section class="cards" id="a"><p id="x">one <b>bold</b></p><p id="y">two</p></section><section class="cards" id="b"><p id="z">three</p></section></main><script>/* preserved */</script>';
 const {d,ed,point,run,add,move,cut,close}=await setup(html);
 try{
  add('#a');
  const row=d.querySelector('main > div');A(row);move('#x','#z');
  A.equal(d.querySelector('#b').lastElementChild.id,'x');
  A.match(ed.exportSource(),/section><div[^>]+><br><\/div><section class="cards" id="b"><p id="z">three<\/p><p id="x">one <b>bold<\/b><\/p>/);
  cut(row);A(row.hidden);
  A.doesNotMatch(ed.exportSource(),/<div/);
  run('undo');A(!row.hidden);run('undo');A.equal(d.querySelector('#a').firstElementChild.id,'x');run('undo');A.equal(ed.exportSource(),html);
  run('redo');run('redo');A.equal(d.querySelector('#b').lastElementChild.id,'x');
  A.match(ed.exportSource(),/<script>\/\* preserved \*\/<\/script>$/);
 }finally{close();}
});
test('edited block is exported at its new position, with original markup and controls retained',async()=>{
 const html='<!doctype html><main><div class="cards"><p id="x">old <b>bold</b></p><p id="y">other</p></div><button id="action">Keep</button></main>';
 const {d,ed,point,run,add,move,cut,close}=await setup(html);
 try{
  point('#x');d.querySelector('#x').firstChild.nodeValue='changed ';A(ed.finish());
  add('#y');const row=d.querySelector('.cards > div');A(row);
  move('#x',row,true,true);
  const raw=ed.exportSource();A.match(raw,/<p id="y">other<\/p><div[^>]+><br><p id="x">changed <b>bold<\/b><\/p><\/div>/);A.match(raw,/<button id="action">Keep<\/button>/);A.doesNotMatch(raw,/ce-layout/);
  run('undo');A.match(ed.exportSource(),/<div class="cards"><p id="x">changed/);
 }finally{close();}
});
test('simple table adds native editable cells, without changing its heading row',async()=>{
 const html='<!doctype html><main><table><thead><tr><th>heading</th><th>second</th></tr></thead><tbody><tr><td>first</td><td>second</td></tr></tbody></table></main>';
 const {d,ed,point,run,add,move,cut,close}=await setup(html);
 try{
  add('tbody td');A.equal(d.querySelectorAll('tbody tr').length,2);
  const cell=d.querySelector('tbody tr:last-child td');point(cell);cell.textContent='new cell';A(ed.finish());
  A.match(ed.exportSource(),/<thead><tr><th>heading<\/th><th>second<\/th><\/tr><\/thead>/);
  A.match(ed.exportSource(),/<tr><td style="min-width:1em">new cell<\/td><td style="min-width:1em"><br><\/td><\/tr>/);
  run('undo');A(!ed.exportSource().includes('new cell'));run('undo');A.equal(ed.exportSource(),html);
 }finally{close();}
});
test('recognized handbook rich field persists layout without rewriting the rendering script',async()=>{
 const data={global:{},companies:[],projects:[{id:'p',tabs:{bizHtml:'<p id="a">one</p><p id="b">two</p>'}}]};
 const html='<script type="application/json" id="handbook-data">'+JSON.stringify(data)+'</script><script>/* runtime stays */</script><nav id="sidebarNav"><b data-nav="project" class="active" data-id="p"></b></nav><main id="mainContent"><button data-ptab="biz" class="active">tab</button><section id="tabBody"><div class="prose">'+data.projects[0].tabs.bizHtml+'</div></section></main>';
 const {d,ed,point,run,add,move,cut,close}=await setup(html);
 try{
  move('#a','#b');
  const copy=new JSDOM(ed.exportSource());
  A.equal(JSON.parse(copy.window.document.querySelector('#handbook-data').textContent).projects[0].tabs.bizHtml,'<p id="b">two</p><p id="a">one</p>');
  A.equal(copy.window.document.querySelector('script:not([id])').textContent,'/* runtime stays */');copy.window.close();
  d.querySelector('.prose').outerHTML='<div class="prose">'+data.projects[0].tabs.bizHtml+'</div>';
  await new Promise(r=>setTimeout(r,0));
  A.equal(d.querySelector('.prose').lastElementChild.id,'a');
  run('undo');A.equal(d.querySelector('.prose').firstElementChild.id,'a');
 }finally{close();}
});

test('replaced image moves with its containing figure and reopens at the new source position',async()=>{
 const html='<!doctype html><main><section class="panel" id="a"><figure><img src="old.png" alt="art"></figure><p>source</p></section><section class="panel" id="b"><p>target</p></section></main>';
 const {d,ed,point,run,add,move,cut,close}=await setup(html);
 try{
  d.defaultView.HTMLInputElement.prototype.click=function(){
    Object.defineProperty(this,'files',{value:[new d.defaultView.File([new Uint8Array([137,80,78,71,13,10,26,10])],'sample.png',{type:'image/png'})]});
    this.onchange();
  };
  point('img');run('replace');for(let i=0;i<100&&d.querySelector('img').getAttribute('src')==='old.png';i++)await new Promise(r=>setTimeout(r,5));
  move('figure','#b p',false);
  const raw=ed.exportSource();A.match(raw,/<section class="panel" id="b"><figure><img src="data:image\/png;base64,[^"]+" alt="art"><\/figure>/);
  run('undo');A.match(ed.exportSource(),/<section class="panel" id="a"><figure><img src="data:image/);
 }finally{close();}
});

test('gutter offers a gap insertion and a drag handle without intercepting normal clicks',async()=>{
 const html='<!doctype html><main><section class="panel" id="a"><p id="one">one</p><p id="two">two</p></section><section class="panel" id="b"><p id="three">three</p><p id="four">four</p></section><details><summary>toggle</summary><p>kept</p></details></main>';
 const {d,ed,close,run}=await setup(html);
 const w=d.defaultView,ui=ed.gutter.shadowRoot,tb=ed.notice.shadowRoot;
 const r=(left,top,width,height)=>({left,top,right:left+width,bottom:top+height,width,height});
 const box={a:r(100,50,480,150),b:r(100,250,480,150),one:r(125,73,420,32),two:r(125,121,420,32),three:r(125,275,420,32),four:r(125,325,420,32)};
 for(const [id,q] of Object.entries(box)){const el=d.getElementById(id);el.getBoundingClientRect=()=>q;el.getClientRects=()=>[q];}
 d.querySelector('main').getBoundingClientRect=()=>r(100,10,480,550);
 d.elementsFromPoint=(x,y)=>Object.entries(box).filter(([,r])=>x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom).sort((a,b)=>a[1].height-b[1].height).map(([id])=>d.getElementById(id)).concat(d.querySelector('main'),d.body);
 const mouse=(target,type,clientX,clientY)=>target.dispatchEvent(new w.MouseEvent(type,{bubbles:true,composed:true,cancelable:true,button:0,clientX,clientY}));
 const pause=()=>new Promise(resolve=>w.requestAnimationFrame(()=>w.requestAnimationFrame(resolve)));
 const q=s=>ui.querySelector('[data-gesture="'+s+'"]');
 try{
  A.deepEqual([...tb.querySelectorAll('button')].map(n=>n.dataset.action),['undo','redo','find','save','close']);
  mouse(d.querySelector('main'),'pointermove',100,223);await pause();A(!q('insert').hidden);q('insert').click();ed.docSurface.shadowRoot.querySelector('[aria-label="插入空行"]').click();
  A(d.querySelector('main > #a + div + #b'));
  mouse(d.querySelector('#one'),'pointermove',129,87);await pause();A(!q('drag').parentElement.hidden);
  mouse(q('drag'),'pointerdown',97,87);mouse(d.querySelector('#three'),'pointermove',152,310);await pause();
  A(!ui.querySelector('.line').hidden);mouse(d.querySelector('#three'),'pointerup',152,309);
  A.equal(d.querySelector('#b #three + #one')?.id,'one');A.match(ed.exportSource(),/<p id="three">three<\/p><p id="one">one<\/p>/);
  run('undo');A.equal(d.querySelector('#a #one')?.id,'one');
  d.querySelector('summary').click();A(d.querySelector('details').open);
  mouse(d.querySelector('#one'),'pointerdown',136,88);A.equal(d.querySelector('#one').getAttribute('contenteditable'),'true');ed.finish();
  A.doesNotMatch(ed.exportSource(),/data-ce-gutter|data-ce-moving-block/);
 }finally{close();}
});
test('keyboard placement and Esc cancel reuse the same move history',async()=>{
 const {d,ed,close}=await setup('<main><p id="a">A</p><p id="b">B</p><p id="c">C</p></main>');
 const w=d.defaultView,sh=ed.gutter.shadowRoot, ids=['a','b','c'];
 const ps=ids.map(id=>d.getElementById(id));
 ps.forEach((el,i)=>{el.getBoundingClientRect=()=>({left:100,right:500,top:50+i*50,bottom:85+i*50,width:400,height:35});});
 d.elementsFromPoint=()=>[ps[0],d.querySelector('main'),d.body];
 const key=(target,key)=>target.dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true,composed:true,cancelable:true}));
 const hover=async()=>{ps[0].dispatchEvent(new w.MouseEvent('pointermove',{bubbles:true,composed:true,clientX:104,clientY:65}));await new Promise(r=>w.requestAnimationFrame(()=>w.requestAnimationFrame(r)));};
 try{
  await hover();sh.querySelector('[data-gesture=menu]').click();sh.querySelector('[data-gesture=move]').click();
  key(d.body,'ArrowDown');A(!sh.querySelector('.line').hidden);
  key(d.body,'Escape');A(sh.querySelector('.line').hidden);A.equal(d.querySelector('main').firstElementChild.id,'a');
  await hover();sh.querySelector('[data-gesture=menu]').click();sh.querySelector('[data-gesture=move]').click();
  key(d.body,'ArrowDown');key(d.body,'Enter');A.equal(d.querySelector('main').firstElementChild.id,'b');
  ed.apply('undo');A.equal(d.querySelector('main').firstElementChild.id,'a');
 }finally{close();}
});
