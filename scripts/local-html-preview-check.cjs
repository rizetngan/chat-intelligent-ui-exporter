const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const http=require('node:http');
const root=process.cwd();
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0QEAAAAASUVORK5CYII=','base64');
const ordinaryUTF8=Buffer.concat([Buffer.from([239,187,191]),Buffer.from('<!doctype html>\r\n<html><head><style>p{color:#324d3e}</style></head><body><article><h1>Test heading</h1><p id="p1">Alpha <b>bold</b> and keep</p><p id="p2">Beta <em>stay italic</em></p><p id="drop">Remove me</p><img src="https://example.invalid/probe"><script>document.title="must not run"</script></article></body></html>\r\n')]);
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript'};
(async()=>{
 const appDir=process.env.EXTENSION_DIR||path.join(root,'extension');
 const server=http.createServer((req,res)=>{
   const file=path.join(appDir,path.basename(req.url.split('?')[0]));
   if(!fs.existsSync(file)){res.writeHead(404);return res.end();}
   res.setHeader('content-type',mime[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let b;
 try{
   b=await chromium.launch({executablePath:process.env.CHROMIUM_BIN,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
   const p=await b.newPage({viewport:{width:1440,height:860},acceptDownloads:true});
   const errors=[],external=[];
   p.on('pageerror',e=>errors.push(e.message));
   p.on('request',r=>{if(r.url().includes('example.invalid'))external.push(r.url());});
   p.on('dialog',d=>d.accept());p.setDefaultTimeout(6000);
   await p.goto('http://127.0.0.1:'+server.address().port+'/local-html.html');
   const f=p.frameLocator('#preview');
   const textRange=async(locator, selector,first,last)=>{
     await locator.evaluate((a,[sel,x,y])=>{
       const doc=a.ownerDocument;
       const end=sel?doc.querySelector(sel):a;
       const r=doc.createRange();r.setStart(a.firstChild,x);r.setEnd(end.firstChild,y);
       const s=doc.getSelection();s.removeAllRanges();s.addRange(r);
     },[selector,first,last]);
   };
   async function save(){await p.locator('#output').click();const [d]=await Promise.all([p.waitForEvent('download'),p.locator('#save').click()]);return fs.readFileSync(await d.path());}
   async function open(input){await p.locator('#file').setInputFiles(input);}
   async function compact(){assert.equal(await p.locator('#toggleEditor').getAttribute('aria-expanded'),'false');assert.equal(await p.locator('#toolsPane').isVisible(),false);}
   async function expand(){await p.locator('#toggleEditor').click();assert.equal(await p.locator('#toolsPane').isVisible(),true);}
   const sample=process.env.HANDBOOK_FILE;
   if(sample){
     const e=await import('file://'+root+'/src/local-html-engine.mjs');
     const raw=fs.readFileSync(sample);
     await open(sample);
     await f.locator('[contenteditable=true]').first().waitFor();
     assert.deepEqual(await save(),raw); await compact();
     const frameTag=f.locator('html');
     await p.locator('#dark').click();assert.equal(await frameTag.getAttribute('data-theme'),'dark');
     assert.deepEqual(await save(),raw);
     await p.locator('#light').click();assert.equal(await frameTag.getAttribute('data-theme'),'light');
     const project=p.locator('#items .item').filter({hasText:/^项目/});
     await project.first().click();
     const title=f.locator('p[contenteditable=true]');
     await title.click();
     await textRange(title,null,0,1);
     await p.keyboard.insertText('改');
     // Immediately save rather than waiting for the debounce.
     const saved=(await save()).toString('utf8'),a=e.inspect(raw.toString('utf8')),d=e.inspect(saved);
     assert.equal(d.data.projects[0].title,'改'+a.data.projects[0].title.slice(1));
     assert.equal(saved.slice(d.b),raw.toString('utf8').slice(a.b));
     await p.locator('#fields').getByRole('button',{name:'业务与产品',exact:true}).click();
     const para=f.locator('p[data-lh-node]').filter({hasText:/\S/}).first();
     await para.click();await p.keyboard.press('Home');await p.keyboard.insertText('预览正文');
     await p.locator('#fields').getByRole('button',{name:'技术与架构',exact:true}).click();
     await p.locator('#fields').getByRole('button',{name:'业务与产品',exact:true}).click();
     assert.match(await para.innerText(),/预览正文/);await compact();
     await p.locator('#items .item.sub').first().click();await compact();await expand();await p.locator('#deleteQa').click();
     await project.nth(1).click();
     await p.locator('#fields').getByRole('button',{name:'技术与架构',exact:true}).click();
     await f.locator('img[data-lh-node]').first().click();await p.locator('#replace').waitFor();
     await p.locator('#imageFile').setInputFiles({name:'check.png',mimeType:'image/png',buffer:png});
     await p.locator('#status').filter({hasText:'已换图'}).waitFor();
     await p.locator('#hideEditor').click();await compact();
     const after=e.inspect((await save()).toString('utf8'));
     assert.equal(after.data.projects[0].tabs.qa.length,a.data.projects[0].tabs.qa.length-1);
     assert.match(after.data.projects[1].tabs.techHtml,/data:image\/png;base64/);
     console.log('PASS: actual handbook no-op bytes, inline title, inline text, fast section switching, Q&A removal, image replacement, original script unchanged');
   }
   await open({name:'ordinary.html',mimeType:'text/html',buffer:ordinaryUTF8});
   const para=f.locator('#p1');
   await para.waitFor();assert.deepEqual(await save(),ordinaryUTF8);
   await compact();assert.equal(await p.locator('#inspector,textarea').count(),0);
   const preWidth=(await p.locator('#preview').boundingBox()).width;
   await expand();assert((await p.locator('#preview').boundingBox()).width<preWidth);
   await p.locator('#hideEditor').click();await compact();
   await para.click();await textRange(para,null,0,5);await p.keyboard.insertText('First');
   const firstSave=(await save()).toString('utf8');
   assert.match(firstSave,/<p id="p1">First <b>bold<\/b> and keep<\/p>/);
   await p.locator('#undo').click();assert.match(await para.innerText(),/Alpha/);
   await p.locator('#redo').click();assert.match(await para.innerText(),/First/);
   await para.click();await textRange(para,'#p2',0,2);await p.keyboard.insertText('跨段替换');
   const changed=(await save()).toString('utf8');
   assert.match(changed,/跨段替换/);assert.doesNotMatch(changed,/>First/);
   assert.match(changed,/<em>stay italic<\/em>/);
   await f.locator('#drop').click();await compact();await expand();await p.locator('#locate').click();await p.locator('#deleteBlock').click();
   assert.doesNotMatch((await save()).toString('utf8'),/Remove me/);
   await p.locator('#remember').check();
   await p.locator('#status').filter({hasText:'草稿已保留'}).waitFor();
   await p.reload();await p.locator('#restore').click();await compact();
   assert.doesNotMatch((await save()).toString('utf8'),/Remove me/);
   await p.locator('#revert').click();assert.deepEqual(await save(),ordinaryUTF8);
   await p.locator('#undo').click();assert.doesNotMatch((await save()).toString('utf8'),/Remove me/);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollHeight===innerHeight),true);
   await p.setViewportSize({width:390,height:844});await compact();await expand();
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth===innerWidth&&document.documentElement.scrollHeight===innerHeight),true);
   await p.locator('#hideEditor').click();await p.locator('#close').click();await p.locator('#start').waitFor();
   assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   console.log('PASS: ordinary HTML; inline caret and selection; no right sidebar; cross-paragraph replace; delete; history and draft recovery; no outbound requests');
 }finally{await b?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
