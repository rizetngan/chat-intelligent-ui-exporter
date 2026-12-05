const {test}=require('node:test');
const {strict:A}=require('node:assert');
const {readFileSync}=require('node:fs');
const {JSDOM}=require('jsdom');
const {TextDecoder}=require('node:util');
const language='zh_CN';
async function setup({allow=true,switchTab=false}={}){
  const dom=new JSDOM('<!doctype html><html><head></head><body data-page="popup"></body></html>',{url:'chrome-extension://ext/popup.html',runScripts:'outside-only'});
  const w=dom.window,tab={id:8,url:'file:///C:/notes/Local%20Page.html?plain#section',title:'Local Page'},calls=[];
  const raw='<!doctype html>\r\n<p>content</p>\r\n';
  const bytes=Uint8Array.from([239,187,191,...Buffer.from(raw)]);
  w.matchMedia=()=>({matches:false,addEventListener(){}});
  w.TextDecoder=TextDecoder;
  let queries=0;
  w.chrome={extension:{isAllowedFileSchemeAccess:async()=>allow},runtime:{id:'ext',getManifest:()=>({version:'1.5.0'}),getURL:p=>'chrome-extension://ext/'+p,openOptionsPage(){}},storage:{local:{get:async()=>({language}),set:async()=>{},remove:async()=>{}},onChanged:{addListener(){}}},
    tabs:{query:async()=>[switchTab&&++queries>=3?{id:99,url:'file:///C:/notes/other.html'}:tab],create:o=>calls.push(['create',o]),sendMessage:async(id,m,settings)=>{calls.push(['deliver',id,m,settings]);return {ok:true};}},
    scripting:{executeScript:async a=>calls.push(['inject',a])}};
  w.XMLHttpRequest=class{open(method,url){calls.push(['xhr',method,url]);}
    send(){this.status=0;this.response=bytes.buffer;queueMicrotask(()=>this.onload());}};
  w.close=()=>calls.push(['close']);
  for(const f of ['locales/en.js','locales/zh_CN.js','i18n.js','settings.js','ui-kit.js','panel-page.js'])w.eval(readFileSync('extension/'+f,'utf8'));
  const wait=()=>new Promise(r=>setTimeout(r,20));
  await wait();
  const button=[...w.document.querySelectorAll('button')].find(n=>n.textContent==='编辑当前 HTML');
  A(button);button.click();await wait();
  return {dom,calls,raw,w};
}
test('one click reads the already open local file, with no chooser/new tab',async()=>{
  const {dom,calls,raw}=await setup();
  try{
    A.deepEqual(calls.map(r=>r[0]),['xhr','inject','deliver','close']);
    A.equal(calls[0][2],'file:///C:/notes/Local%20Page.html');
    A.equal(calls[1][1].target.tabId,8);
    A.equal(calls[1][1].files[0],'local-html-live.js');
    A.equal(calls[2][2].raw,raw);A.equal(calls[2][2].bom,true);A.equal(calls[2][2].name,'Local Page.html');
  }finally{dom.window.document.close();}
});
test('the popup honors the browser file-access switch and does not read denied files',async()=>{
  const {calls,w}=await setup({allow:false});
  A.deepEqual(calls,[]);A.match(w.document.querySelector('#msg').textContent,/允许访问文件网址/);
});
test('switching to a different tab before insertion never edits that other tab',async()=>{
  const {calls,w}=await setup({switchTab:true});
  A.deepEqual(calls.map(r=>r[0]),['xhr']);A.match(w.document.querySelector('#msg').textContent,/当前标签页/);
});
