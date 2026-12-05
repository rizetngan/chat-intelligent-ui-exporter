const {test}=require('node:test');
const {strict:A}=require('node:assert');
const fs=require('node:fs');
const engine=import('../src/local-html-engine.mjs');
test('static edits keep scripts, links and formatting outside selected text',async()=>{
  const e=await engine;
  const s='<!doctype html>\r\n<html><head><style>.x { color:red }</style></head><body><p class=x>Hello <b>bold</b> &amp; world</p><script>void 0</script></body></html>\r\n';
  const i=e.inspect(s), v=e.component(s,{tree:i.tree});
  A(!v.html.includes('<script'));A(v.html.includes('<style>'));
  const p=v.entries.find(k=>k.tag==='p');
  A.equal(e.editText(s,p,'Hello bold & world'),s);
  A.equal(e.editText(s,p,'Hello new & world'),s.replace('>bold<','>new<'));
  A.equal(e.removeBlock(s,p),s.replace('<p class=x>Hello <b>bold</b> &amp; world</p>',''));
});
test('two edits across lines do not destructively flatten the unedited markup',async()=>{
  const e=await engine; const s='<article><p>First alpha <strong>bold</strong></p><p>Second beta <em>still italic</em></p></article>';
  const p=e.component(s).entries.find(n=>n.tag==='article');
  const v=p.text.value.replace('alpha','omega').replace('beta','gamma');
  A.equal(e.editText(s,p,v),s.replace('alpha','omega').replace('beta','gamma'));
});
test('escaped script text stays inert; deleting first, middle or last item keeps neighbor bytes',async()=>{
  const e=await engine;
  const s='<!doctype html><script id=handbook-data type=application/json>{"global":{"title":"Hi","globalQa":[ {"q":"A"}, {"q":"B"}, {"q":"C"} ]},"companies":[],"projects":[]}</script><script>void 1</script>';
  const q=e.inspect(s);const path=['global','globalQa'];
  const newSrc=e.field(s,q.a,['global','title'],'</script><b>🐣</b>');
  A.equal(e.inspect(newSrc).data.global.title,'</script><b>🐣</b>');
  A(newSrc.endsWith('</script><script>void 1</script>'));
  for(let i=0;i<3;i++){
    const v=e.dropArrayItem(s,q.a,[...path,i]);
    A.deepEqual(e.inspect(v).data.global.globalQa.map(x=>x.q),['A','B','C'].filter((_,j)=>j!==i));
  }
});
test('preview drops executable content and removes navigation in frames',async()=>{
  const e=await engine;
  const s='<base href="https://example.org/"><meta http-equiv=refresh content=0><img src="https://example.org/a" onerror="alert(1)"><iframe src="https://example.org"></iframe><svg><foreignObject><script>void 1</script></foreignObject><use href="external.svg#foo"></use></svg><a href="https://example.org/">link</a>';
  const v=e.component(s);
  A(!/example|alert|foreignObject|<iframe|<use|refresh/.test(v.html));
});
test('real handbook edit roundtrip leaves nonedited data and application source intact', {skip:!process.env.HANDBOOK_FILE},async()=>{
  const e=await engine;const s=fs.readFileSync(process.env.HANDBOOK_FILE,'utf8');
  const q=e.inspect(s);
  A.equal(q.mode,'handbook');A.equal(q.data.projects.length,13);A.equal(q.data.companies.length,4);
  const path=['projects',0,'tabs','bizHtml'];const p=q.data.projects[0].tabs.bizHtml;
  const p2=e.editText(p,e.component(p,{fragment:true}).entries.find(k=>k.tag==='p'&&k.text.ranges.length), '可搜索的验收段落');
  const h2=e.field(s,q.a,path,p2),d2=e.inspect(h2);
  A.equal(d2.data.projects[0].tabs.bizHtml,p2);
  A.deepEqual(d2.data.projects.slice(1),q.data.projects.slice(1));
  A.equal(s.slice(q.b),h2.slice(d2.b));A.equal(s.slice(0,q.a),h2.slice(0,d2.a));
  const h3=e.dropArrayItem(h2,d2.a,['projects',0,'tabs','qa',0]),d3=e.inspect(h3);
  A.deepEqual(d3.data.projects[0].tabs.qa,q.data.projects[0].tabs.qa.slice(1));
  A.equal(s.slice(q.b),h3.slice(d3.b));
  const picture=d3.data.projects.flatMap((x,i)=>['bizHtml','techHtml'].flatMap(k=>x.tabs[k]?.includes('<img')?[{i,k,v:x.tabs[k]}]:[]))[0];
  A(picture);
  const image=e.component(picture.v,{fragment:true}).entries.find(t=>t.tag==='img');
  const alt='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0QEAAAAASUVORK5CYII=';
  const replaced=e.swapImage(picture.v,image,alt);
  const out=e.field(h3,d3.a,['projects',picture.i,'tabs',picture.k],replaced),fin=e.inspect(out);
  A(fin.data.projects[picture.i].tabs[picture.k].includes(alt));
  A.equal(out.slice(fin.b),s.slice(q.b));
});
