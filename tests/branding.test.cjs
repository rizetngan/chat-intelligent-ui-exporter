const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const root='https://github.com/rizetngan/pagecraft-editor';
const upstream='https://github.com/letheli710/chat-intelligent-ui-exporter';
test('PageCraft is the public name across all extension languages',()=>{
 for(const locale of fs.readdirSync(path.join(__dirname,'../extension/_locales'))){
  const m=JSON.parse(read('extension/_locales/'+locale+'/messages.json'));
  assert.equal(m.extName.message,'PageCraft Editor');
  assert.equal(m.actionTitle.message,'PageCraft Editor');
  assert.match(m.extDescription.message,/HTML/);
  assert.match(m.extDescription.message,/ChatGPT/);
  assert(m.extDescription.message.length<=132,locale+' description exceeds Chrome metadata limit');
 }
 assert.equal(JSON.parse(read('extension/manifest.json')).homepage_url,root);
 assert.match(read('extension/local-html.html'),/<title>PageCraft Editor<\/title>/);
 assert.match(read('extension/html-export.js'),/name="generator" content="PageCraft Editor/);
});
test('Current public readmes lead to PageCraft downloads, not upstream downloads',()=>{
 const guides=fs.readdirSync(path.join(__dirname,'../docs/readme')).map(x=>'docs/readme/'+x);
 for(const f of ['README.md','README.en.md',...guides]){
  const source=read(f);
  assert.match(source,/^# PageCraft Editor$/m,f);
  assert(source.includes(root+'/releases/latest'),f);
  assert.doesNotMatch(source.replaceAll(upstream,''),/chat-intelligent-ui-exporter|docs\.google\.com\/forms/i,f);
 }
});
