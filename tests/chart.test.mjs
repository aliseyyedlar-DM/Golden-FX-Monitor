import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
test('BTC single sample, four-rate tooltip and keyboard navigation', async () => {
const now=Date.now(), hour=1800000, slot=Math.floor(now/hour)*hour;
const nodes=new Map(), strokes=[], rects=[]; const intervals=[];
const paint = [];
const ctx={
 path:[], scale(){}, measureText(){return {width:65}}, fillText(){},fillRect(x,y,w,h){paint.push(this.fillStyle);rects.push({color:this.fillStyle,x,y,w,h})}, strokeRect(){},
 beginPath(){this.path=[]},moveTo(x,y){this.path.push([x,y])},
 lineTo(x,y){this.path.push([x,y])},
 stroke(){paint.push(this.strokeStyle);strokes.push({color:this.strokeStyle,path:[...this.path]})}
};
function element() {
 return {
  style:{},children:[],hidden:false,textContent:'',
  after(){},append(...children){this.children.push(...children)},
  replaceChildren(){this.children=[]},setAttribute(){},
  addEventListener(type,callback){this[type]=callback},
  getBoundingClientRect(){return {left:0,width:640,height:210}},
  getContext(){return ctx}
 };
}
const document={
 getElementById(id){
  if(!nodes.has(id)) {
   const node=element();
   if(id==='resolution') Object.assign(node,{options:[{value:'0'}],selectedOptions:[{disabled:false}],value:'0'});
   if(id==='axis')node.children=[element(),element(),element()];
   nodes.set(id,node);
  }
  return nodes.get(id);
 },
 createElement:element
};
const history=[{slot_ms:slot-hour,rate:300000},{slot_ms:slot,rate:300100}];
const latest={slot_ms:slot,rate:300100,local_ms:now,global_ms:now,collected_ms:now};
const fixture={
 now,range:'day',duration:86400000,latest,history,
 additionalHistory:[
  ...history.map(p=>({...p,series:'usdt_direct'})),
  ...history.map(p=>({...p,series:'eth_implied',rate:p.rate+100})),
  {slot_ms:slot,series:'btc_implied',rate:302000,data_origin:'initial'}
 ],
 additionalLatest:['usdt_direct','eth_implied','btc_implied'].map(series=>({
  ...latest, series,
  local_ms: series === 'usdt_direct' ? now - 12 * 3600000 : now - 2 * 60000,
  global_ms: series === 'usdt_direct' ? null : now - 2 * 60000,
  data_origin:series==='btc_implied'?'initial':'database'
 }))
};
const context={
 document,Intl,Date,performance,devicePixelRatio:1,console,AbortSignal,
 navigator:{},setInterval(callback,delay){intervals.push(delay);},window:{addEventListener(){}},
 fetch:async()=>({ok:true,json:async()=>fixture})
};
vm.createContext(context);
vm.runInContext(fs.readFileSync('public/app.js','utf8'),context);
await new Promise(resolve=>setImmediate(resolve));
const candleColors = () => [...new Set(strokes.filter(s => s.path.length === 2 && s.path[0][0] === s.path[1][0]).map(s=>s.color))].sort();
assert.deepEqual(candleColors(), ['#000000']);
for (const color of ['#e6b800','#14803c','#d5222a']) {
 assert.ok(paint.indexOf(color) > paint.lastIndexOf('#000000'), 'USDT candles below ' + color);
}
for (const [mode, expected] of [['candle',['#000000','#14803c','#d5222a','#e6b800']], ['line',[]]]) {
 strokes.length = 0;
 nodes.get('chart-type').value = mode;
 nodes.get('chart-type').change();
 assert.deepEqual(candleColors(),expected);
}
const aggregated = vm.runInContext("sampleAtInterval([{slot_ms:1,open_rate:10,high_rate:17,low_rate:8,rate:12},{slot_ms:2,open_rate:12,high_rate:14,low_rate:7,rate:13}], 10)[0]",context);
assert.deepEqual([aggregated.open_rate, aggregated.high_rate, aggregated.low_rate, aggregated.rate],[10,17,7,13]);
assert.ok(rects.some(r=>r.color==='#d5222a' && r.w===4),'isolated BTC drawn as a point');
vm.runInContext('showChartHover('+slot+')',context);
let tooltip=nodes.get('chart-tooltip');
assert.equal(tooltip.hidden,false);
assert.equal(tooltip.children[5].textContent,'تومان · قیمت پایانی · اولیه');
assert.ok(!tooltip.children[0].textContent.includes('تومان'));
assert.equal(nodes.get('initial-data-note').hidden,false);
assert.equal(tooltip.children.length,6);
assert.equal(tooltip.children[4].children[0].textContent,'قیمت تخمینی بر اساس بیت کوین');
assert.equal(tooltip.children[4].children[1].textContent,new Intl.NumberFormat('fa-IR',{maximumFractionDigits:0}).format(302000));
vm.runInContext('showChartHover('+(slot-hour)+')',context);
assert.equal(tooltip.children[4].children[1].textContent,'—');
const chart=nodes.get('chart');
chart.keydown({key:'ArrowRight',preventDefault(){}});
assert.equal(vm.runInContext('hoveredSlot',context),slot);
chart.pointerleave();
assert.equal(nodes.get('chart-tooltip').hidden,true);
assert.equal(nodes.get('chart-cursor').hidden,true);

const rateList = nodes.get('rate-list');
assert.equal(rateList.children.length, 4);
const directDetail = rateList.children[0].children[1];
assert.equal(directDetail.children[2].textContent, 'آخرین قیمت معتبر');
const ethDetail = rateList.children[2].children[1];
assert.equal(ethDetail.children[2].textContent, '۲ دقیقه پیش');
assert.ok(intervals.includes(300000));
const rateList2 = nodes.get('rate-list');
const before = strokes.length;
rateList2.children[3].click();
assert.ok(rateList2.children[3].className.includes('is-hidden'));
assert.ok(strokes.slice(before).length > 0, 'remaining series still drawn');
assert.ok(!strokes.slice(before).some(s=>s.color==='#d5222a'), 'hidden BTC line not drawn');
console.log('PASS: line rendering, tooltip with four series, legend toggle, keyboard navigation and pointer cleanup.');


});


