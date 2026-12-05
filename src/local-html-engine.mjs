import {parse, parseFragment, serialize} from 'parse5';
import {diffChars} from 'diff';

const options={sourceCodeLocationInfo:true, scriptingEnabled:false};
const children=n=>n.childNodes||[];
const all=function*(n){ yield n; for(const c of children(n)) yield* all(c); };
const attr=(n,k)=>n.attrs?.find(a=>a.name===k)?.value;
const htmlNS='http://www.w3.org/1999/xhtml', svgNS='http://www.w3.org/2000/svg';
const textTags=new Set('h1 h2 h3 h4 h5 h6 p li dt dd blockquote figcaption td th caption summary pre label button span a strong em b i u small s del ins code sup sub mark div section article main aside header footer'.split(' '));
export const blocks=new Set('h1 h2 h3 h4 h5 h6 p li dt dd blockquote figcaption td th caption summary pre div section article main aside header footer ul ol dl table thead tbody tfoot tr figure details br hr'.split(' '));
const allowedHTML=new Set('html head body title style h1 h2 h3 h4 h5 h6 p b i u em strong s del ins span div section article main header footer nav aside small mark sup sub br hr pre code kbd samp var time abbr dfn wbr figure figcaption img picture ul ol li dl dt dd table thead tbody tfoot tr th td caption col colgroup details summary blockquote q a button label progress meter ruby rt rp bdi bdo'.split(' '));
const allowedSVG = new Set('svg g path rect circle ellipse line polyline polygon text tspan title desc defs linearGradient radialGradient stop clipPath mask pattern symbol'.split(' '));
const urlAttributes=new Set('href xlink:href src srcset imagesrcset background action formaction ping poster data cite longdesc manifest usemap'.split(' '));
const previewData=s=>/^data:image\/(?:png|jpeg|jpg|gif|webp|avif|svg\+xml)(?:;[^,]*)?,/i.test(s||'');
export const replacementImage=s=>/^data:image\/(?:png|jpeg|gif|webp|avif);base64,[A-Za-z0-9+/=]+$/.test(s||'');
const loc = n=>n?.sourceCodeLocation;
export const safeText=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
export function splice(s,a,b,v){if(a<0||a>b||b>s.length)throw Error('无法定位原文件');return s.slice(0,a)+v+s.slice(b);}
export function patches(source,changes){let end=source.length; for(const p of changes.sort((a,b)=>b.a-a.a)){if(p.b>end)throw Error('编辑范围重叠'); source=splice(source,p.a,p.b,p.v);end=p.a;}return source;}
export function inspect(source) {
  const tree=parse(source,options);
  const hn=[...all(tree)].filter(n=>n.tagName==='script'&&attr(n,'id')==='handbook-data'&&attr(n,'type')==='application/json');
  if(hn.length===1&&loc(hn[0])?.endTag){
    const a=loc(hn[0]).startTag.endOffset,b=loc(hn[0]).endTag.startOffset;
    try{const data=JSON.parse(source.slice(a,b)); if(data.global&&typeof data.global==='object'&&Array.isArray(data.projects)&&Array.isArray(data.companies))return {mode:'handbook',data,a,b,styles:[...all(tree)].filter(n=>n.tagName==='style').map(n=>children(n).map(c=>c.value).join('')).join('\n')};}catch{}
  }
  return {mode:'static',scripted:[...all(tree)].some(n=>n.tagName==='script'&&!['application/json','application/ld+json'].includes(attr(n,'type'))),tree};
}
function getJSON(source,a,path) {
  let i=a,out;
  const ws=()=>{while(/[ \t\r\n]/.test(source[i]||''))i++;};
  const string=()=>{const j=i++;while(i<source.length){const c=source[i++];if(c==='"')return source.slice(j,i);if(c==='\\')i++;}throw Error('JSON 字段不完整');};
  function node(depth,match) {
    if(depth>200)throw Error('数据层级过深');
    ws();const start=i, ch=source[i];
    if(ch==='{'||ch==='['){
      i++;ws();let idx=0,prevComma=null;const close=ch==='{'?'}':']';
      while(source[i]!==close){
        const key=ch==='{'?JSON.parse(string()):idx++;
        if(ch==='{'){ws();i++;ws();}
        const selected=match&&depth<path.length&&key===path[depth];
        const child=node(depth+1,selected);ws();const comma=source[i]===','?i:null;
        if(selected&&ch==='['&&depth+1===path.length&&out){out.prevComma=prevComma;out.nextComma=comma;}
        if(comma===null)break;
        prevComma=i++;ws();
      }
      if(source[i++]!==close)throw Error('数据结构无法定位');
    } else if(ch==='"')string();
    else{while(i<source.length&&/[^ \t\r\n,\]}]/.test(source[i]))i++;}
    const v={a:start,b:i};if(match&&depth===path.length)out=v;return v;
  }
  node(0,true);
  if(!out)throw Error('这个字段在原文件中不存在');
  return out;
}
export function field(source,a,path,value){
  const q=getJSON(source,a,path);
  const v=JSON.stringify(value).replace(/</g,'\\u003c');
  return splice(source,q.a,q.b,v);
}
export function dropArrayItem(source,a,path){
  const q=getJSON(source,a,path);
  return splice(source,q.nextComma==null?(q.prevComma??q.a):q.a,q.nextComma==null?q.b:q.nextComma+1,'');
}
export function component(source,{fragment=false,tree}={}) {
  const doc=tree||(fragment?parseFragment(source,options):parse(source,options));
  const entries=[];
  const pictureByImage=new Map();
  for(const n of all(doc))if(n.tagName==='picture'){
    const variants=children(n).filter(c=>c.tagName==='source'&&loc(c)?.attrs?.srcset).map(c=>loc(c).attrs.srcset);
    for(const img of children(n).filter(c=>c.tagName==='img'))pictureByImage.set(img,variants);
  }
  function clean(parent){
    parent.childNodes=children(parent).filter(n=>{
      if(n.nodeName==='#text')return true;
      if(!n.tagName)return false;
      if(n.namespaceURI===htmlNS&&!allowedHTML.has(n.tagName)||n.namespaceURI===svgNS&&!allowedSVG.has(n.tagName)||![htmlNS,svgNS].includes(n.namespaceURI))return false;
      n.attrs=n.attrs.filter(a=>!a.prefix&&!a.name.startsWith('on')&&!['id','nonce','http-equiv','contenteditable','autofocus','target','download','data-lh-node'].includes(a.name)&&(a.name!=='style'||!/[\\]|url\s*\(|@import/i.test(a.value))&&(!urlAttributes.has(a.name)||(n.tagName==='img'&&a.name==='src'&&previewData(a.value))));
      // Keep original IDs for CSS, not for navigation or code.
      const raw=loc(n)?.attrs?.id;
      if(raw){const segment=source.slice(raw.startOffset,raw.endOffset), m=segment.match(/^id\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);if(m)n.attrs.push({name:'id',value:m[1]??m[2]??m[3]});}
      clean(n);
      const at=loc(n);
      if(at?.startTag&&(n.tagName==='img'||textTags.has(n.tagName)||['table','figure','details','ul','ol','svg'].includes(n.tagName))){
        n.attrs.push({name:'data-lh-node',value:String(entries.length)});
        entries.push({node:n,loc:at,tag:n.tagName,variants:pictureByImage.get(n)||[],text:textRanges(n)});
      }
      return true;
    });
  }
  clean(doc);
  const root=fragment?doc:[...all(doc)].find(n=>n.tagName==='body');
  return {html:serialize(doc),entries,rootText:textRanges(root||doc)};

}
function textRanges(node){
  let value='',ranges=[];
  function br(){if(value&&!value.endsWith('\n'))value+='\n';}
  function walk(n){
    if(n.nodeName==='#text'){
      if(loc(n)&&n.value.length){const i=value.length;value+=n.value;let pre=false;for(let p=n.parentNode;p;p=p.parentNode)if(p.tagName==='pre'){pre=true;break;}ranges.push({i,j:value.length,a:loc(n).startOffset,b:loc(n).endOffset,value:n.value,pre});}
      return;
    }
    if(['style','img','svg','hr'].includes(n.tagName))return;
    if(n.tagName==='br'){
      if(!loc(n))return;
      const i=value.length;value+='\n';
      ranges.push({i,j:value.length,a:loc(n).startOffset,b:loc(n).endOffset,value:'\n',linebreak:true});
      return;
    }
    const b=n!==node&&blocks.has(n.tagName);
    if(b)br();
    for(const c of children(n))walk(c);
    if(b)br();
  }
  walk(node);return {value,ranges};
}
export function editText(source,entry,newValue,{inline=false,changesOnly=false}={}) {
  const {value,ranges}=entry.text;if(value===newValue)return changesOnly?[]:source;
  const plan=diffChars(value,newValue,{timeout:150,maxEditLength:16000});
  if(!plan)throw Error('这次改动较大。请分成几段应用。');
  let at=0,current=null;const hunks=[];
  for(const p of plan){
    if(!p.added&&!p.removed){current=null;at+=p.value.length;continue;}
    if(!current){current={a:at,b:at,v:''};hunks.push(current);}
    if(p.removed){at+=p.value.length;current.b=at;}
    if(p.added)current.v+=p.value;
  }
  const edits=new Map();
  for(const h of hunks){
    const found=h.a===h.b?[ranges.find(q=>q.i<=h.a&&q.j>h.a)||ranges.find(q=>q.j===h.a)].filter(Boolean):ranges.filter(q=>q.j>h.a&&q.i<h.b);
    if(!found.length){
      if(inline&&!h.v)continue;
      if(inline&&ranges.length){
        const before=ranges.findLast(q=>q.j<=h.a);
        const q=before||ranges[0],i=before?q.value.length:0;
        if(!edits.has(q))edits.set(q,[]);
        edits.get(q).push({a:i,b:i,v:h.v});
        continue;
      }
      throw Error('请选中含正文的段落；只改段落间的空行无法写回。');
    }
    for(let i=0;i<found.length;i++){
      const q=found[i];if(!edits.has(q))edits.set(q,[]);
      edits.get(q).push({a:Math.max(0,h.a-q.i),b:Math.min(q.value.length,h.b-q.i),v:i===0?h.v:''});
    }
  }
  const changes=[...edits].map(([q,changes])=>{
    let raw='';let pos=0;
    const encode=(str)=>inline&&!q.pre?safeText(str).replace(/\n/g,'<br>'):safeText(str);
    if(q.linebreak)return {a:q.a,b:q.b,v:encode(patches(q.value,changes))};
    for(const p of changes.sort((a,b)=>a.a-b.a||a.b-b.b)){
      raw+=safeText(q.value.slice(pos,p.a))+encode(p.v);pos=p.b;
    }
    return {a:q.a,b:q.b,v:raw+safeText(q.value.slice(pos))};
  });
  return changesOnly?changes:patches(source,changes);
}
export function swapImage(source,entry,data,{changesOnly=false}={}){
  if(entry.tag!=='img'||!replacementImage(data))throw Error('请选择 PNG、JPG、WebP、GIF 或 AVIF 图片。');
  const l=entry.loc, ps=[];
  if(l.attrs?.src){const x=l.attrs.src;ps.push({a:x.startOffset,b:x.endOffset,v:'src="'+data+'"'});}
  else ps.push({a:l.startTag.startOffset+4,b:l.startTag.startOffset+4,v:' src="'+data+'"'});
  for(const k of ['srcset','loading'])if(l.attrs?.[k]){const x=l.attrs[k];ps.push({a:x.startOffset,b:x.endOffset,v:''});}
  for(const a of entry.variants||[])ps.push({a:a.startOffset,b:a.endOffset,v:'srcset="'+data+'"'});
  return changesOnly?ps:patches(source,ps);
}
export function removeBlock(source,entry){
  const l=entry.loc;if(!l.endTag&&!['img'].includes(entry.tag))throw Error('该元素没有明确结束标签，不能安全删除。');
  return splice(source,l.startOffset,l.endOffset,'');
}
