const {launch}=require('puppeteer-core'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),A=require('node:assert/strict'),{pathToFileURL}=require('node:url'),esbuild=require('esbuild');
(async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'local-layout-v5-'));
 const browser=await launch({executablePath:process.env.CHROMIUM_BIN||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const p=await browser.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  const session=await p.createCDPSession();await session.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:tmp});
  const css='<style>main{max-width:45rem;margin:36px auto}section{border:1px solid #ccc;padding:16px;margin:12px 0}p{padding:5px}</style>';
  const raw='<!doctype html><html><head><meta charset="utf-8">'+css+'</head><body><main><section class="cards" id="a"><p id="first">one <strong>bold</strong></p><p id="second">two</p><figure id="art"><img alt="sample" width="24" height="24" src="original.png"></figure></section><section class="cards" id="b"><p id="last">three</p></section><details><summary>Open</summary><p>still interactive</p></details></main></body></html>';
  const file=path.join(tmp,'sample.html'),output=path.join(tmp,'sample-编辑副本.html');fs.writeFileSync(file,raw);
  const icon=path.join(tmp,'replacement.png');fs.writeFileSync(icon,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+iT0EAAAAASUVORK5CYII=','base64'));
  await p.evaluateOnNewDocument(()=>{const fn=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){return fn.call(this,{...o,mode:'open'});};});
  await p.goto(pathToFileURL(file).href);
  const bundle=await esbuild.build({stdin:{contents:'import {startLive} from "./src/local-html-live.mjs";window.startLive=startLive;',resolveDir:process.cwd()},bundle:true,write:false,format:'iife'});
  await p.addScriptTag({content:bundle.outputFiles[0].text});
  await p.evaluate(html=>{window.editor=window.startLive(document,html,false,'sample.html');},raw);
  const click=async action=>{const b=await p.evaluateHandle(action=>window.editor.notice.shadowRoot.querySelector('[data-action="'+action+'"]'),action);await b.asElement().click();await b.dispose();};
  const locationBefore=p.url();
  const aim=async selector=>p.$eval(selector,n=>{const r=n.getBoundingClientRect();return {x:r.left+4,y:(r.top+r.bottom)/2};});
  const hover=async selector=>{const {x,y}=await aim(selector);await p.mouse.move(x,y);};
  const widget=async name=>{await p.waitForFunction(name=>{const n=window.editor.gutter.shadowRoot.querySelector('[data-gesture="'+name+'"]');return !n.hidden&&n.getBoundingClientRect().width>0;},{timeout:4000},name);
    const n=await p.evaluateHandle(name=>window.editor.gutter.shadowRoot.querySelector('[data-gesture="'+name+'"]'),name);
    const bounds=await n.asElement().boundingBox();await n.dispose();return {x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2};
  };
  await p.click('#first');await p.keyboard.press('Home');await p.keyboard.type('Edited ');
  await p.click('#art img');
  let q=await widget('menu');await p.mouse.click(q.x,q.y);
  q=await widget('replace');
  const [chooser]=await Promise.all([p.waitForFileChooser(),p.mouse.click(q.x,q.y)]);await chooser.accept([icon]);
  await p.waitForFunction(()=>document.querySelector('#art img').src.startsWith('data:image/png'));
  // Hover in the actual gap between the two sections, then click the visible +
  const gap=await p.evaluate(()=>{const a=document.querySelector('#a').getBoundingClientRect(),b=document.querySelector('#b').getBoundingClientRect();return {x:a.left+2,y:(a.bottom+b.top)/2};});
  await p.mouse.move(gap.x,gap.y);q=await widget('insert');await p.mouse.click(q.x,q.y);await p.evaluate(()=>window.editor.docSurface.shadowRoot.querySelector('[aria-label="插入空行"]').click());
  A(await p.$('main > #a + div + #b'));
  const drag=async (selector,to,edge)=>{
   await hover(selector);const h=await widget('drag');
   await p.mouse.move(h.x,h.y);await p.mouse.down();
   const dest=await p.$eval(to,(n,edge)=>{const r=n.getBoundingClientRect();return {x:r.left+35,y:edge==='after'?r.bottom+2:r.top-2};},edge);
   await p.mouse.move(dest.x,dest.y,{steps:14});await p.waitForFunction(()=>!window.editor.gutter.shadowRoot.querySelector('.line').hidden,{timeout:4000});await p.mouse.up();
  };
  await drag('#first','#last','after');
  A.equal(await p.$eval('#b #first',n=>n.id),'first');
  await click('undo');A.equal(await p.$eval('#a #first',n=>n.id),'first');
  await click('redo');A.equal(await p.$eval('#b #first',n=>n.id),'first');
  await p.click('summary');A(await p.$eval('details',n=>n.open));
  await click('save');for(let i=0;i<200&&!fs.existsSync(output);i++)await new Promise(r=>setTimeout(r,25));
  A.equal(p.url(),locationBefore);A.equal(fs.readFileSync(file,'utf8'),raw);
  const saved=fs.readFileSync(output,'utf8');A.match(saved,/Edited one <strong>bold<\/strong>/);A.match(saved,/<figure id="art"><img[^>]+data:image\/png/);A.doesNotMatch(saved,/ce-layout/);
  await p.goto(pathToFileURL(output).href);A.match(await p.$eval('#b #first',n=>n.textContent),/Edited one bold/);
  await p.click('summary');A(await p.$eval('details',n=>n.open));A.deepEqual(errors,[]);
  console.log('PASS: Chromium local-file editing, cross-region move, text/image preservation, undo and redo, save/reopen, original bytes and folding unchanged');
 }finally{await browser.close();fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
