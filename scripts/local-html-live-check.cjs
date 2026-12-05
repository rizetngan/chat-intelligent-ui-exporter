const {chromium}=require('playwright');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const esbuild=require('esbuild');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const engine=await import('../src/local-html-engine.mjs');
 const bundled=await esbuild.build({stdin:{contents:`import {startLive} from "./src/local-html-live.mjs";window.testStartLive=startLive;`,resolveDir:process.cwd()},bundle:true,write:false,format:'iife'});
 const plain='<!doctype html>\r\n<html><head><title>Example</title></head><body><nav>Original navigation</nav><main><h2 id="title">Original project</h2><p id="copy">Some <strong>editable</strong> copy</p></main></body></html>\r\n';
 const p=await browser.newPage({viewport:{width:1350,height:850},acceptDownloads:true});p.setDefaultTimeout(7000);const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
 const file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'lh-live-test-')),'example.html');
 fs.writeFileSync(file,Buffer.concat([Buffer.from([239,187,191]),Buffer.from(plain)]));
 const url='file://'+file;
 const range=async(l,first,last)=>l.evaluate((a,[x,y])=>{const d=a.ownerDocument,r=d.createRange(),s=d.getSelection();r.setStart(a.firstChild,x);r.setEnd(a.firstChild,y);s.removeAllRanges();s.addRange(r);},[first,last]);
 const save=async()=>{const [d]=await Promise.all([p.waitForEvent('download'),p.evaluate(()=>window.live.apply('save'))]);return fs.readFileSync(await d.path());};
 await p.goto(url);
 await p.addScriptTag({content:bundled.outputFiles[0].text});
 await p.evaluate(x=>{window.live=window.testStartLive(document,x,true,'example.html');},plain);
 assert.deepEqual(await save(),fs.readFileSync(file));assert.equal(p.url(),url);
 await p.locator('#title').click();await range(p.locator('#title'),0,8);await p.keyboard.insertText('Edited');
 const first=await save();assert.equal(first.subarray(3).toString(),plain.replace('Original project','Edited project'));
 await p.locator('#copy').click();await range(p.locator('#copy'),0,4);await p.keyboard.insertText('New');
 assert.equal((await save()).subarray(3).toString(),plain.replace('Original project','Edited project').replace('Some ','New '));
 await p.evaluate(()=>window.live.apply('undo'));
 assert.match(await p.locator('#copy').innerText(),/^Some/);
 assert.equal((await save()).subarray(3).toString(),plain.replace('Original project','Edited project'));
 assert.deepEqual(fs.readFileSync(file),Buffer.concat([Buffer.from([239,187,191]),Buffer.from(plain)]));
 console.log('PASS: local tab URL unchanged, current-page text edits, source-preserving duplicate, undo, original bytes unmodified');
 // Render a known local handbook shape with test-owned markup. Do not execute the uploaded document's code.
 const sample=process.env.HANDBOOK_FILE;
 if(sample){
  const raw=fs.readFileSync(sample,'utf8'),a=engine.inspect(raw);
  const project=a.data.projects[0], qa=project.tabs.qa[0];
  const fixture=`<nav id="sidebarNav"><button id="global" data-nav="global" class="active">Global</button><button id="project" data-nav="project" data-id="${engine.safeText(project.id)}">Project</button></nav><main id="mainContent"></main>`;
  await p.goto('about:blank');await p.setContent(fixture);await p.addScriptTag({content:bundled.outputFiles[0].text});
  const body=engine.component(project.tabs.bizHtml,{fragment:true}).html;
  await p.evaluate(({raw,globalTitle,projectTitle,qaQ,body,qaId})=>{
    const el=document.querySelector('#mainContent');
    const node=(tag,klass,t)=>{const n=document.createElement(tag);n.className=klass;n.textContent=t;return n;};
    document.querySelector('#global').onclick=()=>{document.querySelector('#project').classList.remove('active');document.querySelector('#global').classList.add('active');el.replaceChildren(node('h2','hero-title',globalTitle));};
    document.querySelector('#project').onclick=()=>{
      document.querySelector('#global').classList.remove('active');document.querySelector('#project').classList.add('active');
      el.innerHTML='<button class="active" data-ptab="biz">Business</button><section id="tabBody"><div class="prose"></div></section><section class="qa-item"><div class="qa-head"><div class="qa-q"><div></div></div><span>toggle</span></div><div class="qa-body"></div></section>';
      el.prepend(node('h2','hero-title',projectTitle));
      el.querySelector('#tabBody .prose').innerHTML=body;
      const q=el.querySelector('.qa-item');q.dataset.qaUid=qaId;q.querySelector('.qa-q > div').textContent='1. '+qaQ;q.querySelector('.qa-head').onclick=()=>q.classList.toggle('open');
    };
    document.querySelector('#global').click();
    window.live=window.testStartLive(document,raw,false,'handbook.html');
  },{raw,globalTitle:a.data.global.title,projectTitle:project.title,qaQ:qa.q,body,qaId:project.id+'_qa_0'});
  const heading=p.locator('.hero-title');
  await heading.click();await range(heading,0,1);await p.keyboard.insertText('改');
  await p.locator('#project').click();await p.locator('#global').click();
  assert.equal(await heading.textContent(),'改'+a.data.global.title.slice(1));
  await p.locator('#project').click();
  const firstP=p.locator('#tabBody p').filter({hasText:/\S/}).first();
  await firstP.click();await p.keyboard.press('Home');await p.keyboard.insertText('原位正文');
  await p.locator('#global').click();await p.locator('#project').click();
  assert.match(await firstP.textContent(),/原位正文/);
  const question=p.locator('.qa-q > div');await question.click();
  assert(await p.locator('.qa-item').evaluate(q=>q.classList.contains('open')));
  await question.click({modifiers:['Alt']});await range(question,3,4);await p.keyboard.insertText('更');
  const exported=(await save()).toString('utf8'), out=engine.inspect(exported);
  assert.equal(out.data.global.title,'改'+a.data.global.title.slice(1));
  assert.match(out.data.projects[0].tabs.bizHtml,/原位正文/);
  assert.equal(out.data.projects[0].tabs.qa[0].q,'更'+qa.q.slice(1));
  assert.equal(exported.slice(out.b),raw.slice(a.b));
  assert.equal(exported.slice(0,out.a),raw.slice(0,a.a));
  console.log('PASS: real handbook data mapped to original DOM structure; layout, navigation and Q&A folding preserved; edits reapplied on view switch; unchanged CSS and runtime');
 }
 assert.deepEqual(errs,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
