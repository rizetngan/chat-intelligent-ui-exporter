import {test} from 'node:test';
import assert from 'node:assert/strict';
import {anchoredPosition,visibleAnchor,insertionAnchor,selectionAnchor} from '../src/local-html-anchors.mjs';
const viewport={left:0,top:0,right:1440,bottom:920};
test('insertion grid stays by source insertion line after the gutter button goes away',()=>{
 const rect={left:622,top:310,right:1250,bottom:340};
 const el={isConnected:true,getClientRects:()=>[rect],getBoundingClientRect:()=>rect};
 const source=insertionAnchor({ref:{el},after:true});
 const a=visibleAnchor(source,viewport);
 assert.equal(a.top,338);
 assert.deepEqual(anchoredPosition(a,234,335,viewport,['left','right','bottom','top']),{left:379,top:338,side:'left',delta:0});
 rect.bottom-=95;
 assert.equal(visibleAnchor(source,viewport).top,243);
 el.isConnected=false;
 assert.equal(visibleAnchor(source,viewport),null);
});
test('context menus approach the opposite edge when preferred placement will clip',()=>{
 const anchor={left:24,right:28,top:392,bottom:408};
 const view={left:0,top:0,right:400,bottom:430};
 assert.deepEqual(anchoredPosition(anchor,226,175,view,['left','right','bottom','top']),{left:36,top:247,side:'right',delta:0});
 assert.equal(anchoredPosition(anchor,225,140,view,['bottom','top']).side,'top');
 assert.equal(visibleAnchor({left:0,right:0,top:0,bottom:0},view),null);
});
test('a long selection anchors to a visible line; a scrolled-away selection has no anchor',()=>{
 const win={innerWidth:800,innerHeight:500};
 const lines=[{left:120,right:448,top:-50,bottom:-25},{left:120,right:299,top:60,bottom:80}];
 const fn=selectionAnchor({getClientRects:()=>lines},win);
 assert.equal(fn(),lines[1]);lines.pop();assert.equal(fn(),null);
});
