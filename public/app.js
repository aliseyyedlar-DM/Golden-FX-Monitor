const $ = id => document.getElementById(id);
const format = new Intl.NumberFormat('en', {maximumFractionDigits:2});
const time = new Intl.DateTimeFormat('en-GB', {
 timeZone:'Asia/Tehran',month:'short',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'
});
const WINDOW=300000, DAY=86400000;
let snapshot, receivedAt=0, unreachable=false;
const legend=document.createElement('div');
legend.style.cssText='display:grid;gap:10px;margin-top:18px;font-size:14px';
$('axis').after(legend);
function lines() {
 const extra=snapshot?.additionalHistory ?? [];
 return [
  {name:'XAUT implied',color:'#f0cf83',points:snapshot?.history ?? [],latest:snapshot?.latest},
  {name:'USDT direct · Wallex',color:'#72d8c5',points:extra.filter(p=>p.series==='usdt_direct'),
   latest:snapshot?.additionalLatest?.find(p=>p.series==='usdt_direct')},
  {name:'ETH implied',color:'#b7a0ff',points:extra.filter(p=>p.series==='eth_implied'),
   latest:snapshot?.additionalLatest?.find(p=>p.series==='eth_implied')}
 ];
}
function renderStatus() {
 const now=snapshot ? snapshot.now+performance.now()-receivedAt : 0;
 legend.replaceChildren();
 for(const line of lines()) {
  const row=document.createElement('div');
  const label=document.createElement('span');
  label.style.color=line.color;
  label.textContent='● '+line.name;
  row.append(label);
  const quote=line.latest;
  if(quote) {
   const observed=Math.min(quote.local_ms,quote.global_ms ?? quote.local_ms);
   row.append(' · '+format.format(quote.rate)+' toman/USDT · '+time.format(observed)+
    (unreachable || now-observed>WINDOW ? ' · Last valid estimate' : ''));
  } else row.append(' · Waiting for valid data');
  legend.append(row);
 }
 const row=snapshot?.latest;
 const reasons={
  global_unavailable:'Binance quote unavailable or expired.',
  local_unavailable:'Wallex and fresh manual quote unavailable.',
  quotes_invalid:'Quote validation failed.'
 };
 const reason=reasons[snapshot?.collector?.status] ?? '';
 if(!row) {
  $('status').textContent=unreachable ? 'Dashboard unavailable. Reconnecting…' :
   reason || 'Waiting for the first valid sample.';
  return;
 }
 const expired=now-Math.min(row.local_ms,row.global_ms)>WINDOW;
 const label=expired || unreachable || reason ? 'Last valid estimate' : 'Collected';
 $('status').textContent=[label+' · '+time.format(row.collected_ms),
  unreachable ? 'Connection unavailable.' : reason].filter(Boolean).join(' · ');
}
function draw() {
 const all=lines();
 const points=all.flatMap(line=>line.points);
 const canvas=$('chart');
 canvas.hidden=$('axis').hidden=!points.length;
 $('empty').hidden=!!points.length;
 if(!points.length)return;
 const {width,height}=canvas.getBoundingClientRect();
 const scale=devicePixelRatio || 1;
 canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
 const ctx=canvas.getContext('2d');
 ctx.scale(scale,scale);ctx.font='11px system-ui';
 const min=Math.min(...points.map(p=>p.rate));
 const max=Math.max(...points.map(p=>p.rate));
 const padding=Math.max((max-min)*.12,max*.002);
 const lo=Math.max(0,min-padding), hi=max+padding;
 const left=Math.max(ctx.measureText(format.format(hi)).width,
  ctx.measureText(format.format(lo)).width)+10;
 const plotWidth=Math.max(1,width-left-5);
 const position=p=>[
  left+(p.slot_ms-(snapshot.now-DAY))/DAY*plotWidth,
  10+(hi-p.rate)/(hi-lo)*(height-20)
 ];
 canvas.setAttribute('aria-label','24-hour rates in toman per USDT. '+
  all.map(line=>line.name+': '+line.points.length+' samples').join('. '));
 for(const fraction of [0,.5,1]) {
  const y=10+fraction*(height-20);
  ctx.fillStyle='#b8c4b7';ctx.fillText(format.format(hi-fraction*(hi-lo)),0,y+4);
  ctx.fillStyle='#344136';ctx.fillRect(left,y,plotWidth,1);
 }
 for(const line of all) {
  ctx.strokeStyle=ctx.fillStyle=line.color;ctx.lineWidth=2;ctx.beginPath();
  let previous;
  for(const point of line.points) {
   const [x,y]=position(point);
   if(previous!=null && point.slot_ms-previous===WINDOW)ctx.lineTo(x,y);
   else ctx.moveTo(x,y);
   previous=point.slot_ms;
  }
  ctx.stroke();
  for(const point of line.points) {
   const [x,y]=position(point);
   ctx.beginPath();ctx.arc(x,y,2.5,0,Math.PI*2);ctx.fill();
  }
 }
}
async function refresh() {
 try {
  const response=await fetch('/api/dashboard',{cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error('Dashboard unavailable');
  snapshot=await response.json();receivedAt=performance.now();unreachable=false;
  const row=snapshot.latest;
  $('rate').textContent=row ? format.format(row.rate) : '—';
  $('local').textContent=row ? format.format(row.local_irt) : '—';
  $('global').textContent=row ? format.format(row.global_usdt) : '—';
  $('local-meta').textContent=row ?
   (row.local_source==='manual' ? 'Manual quote' : 'Wallex')+' · '+time.format(row.local_ms) : '';
  $('global-meta').textContent=row ? 'Binance · '+time.format(row.global_ms) : '';
  draw();
 } catch {unreachable=true;}
 renderStatus();
}
refresh();
setInterval(refresh,60000);
setInterval(renderStatus,10000);
window.addEventListener('resize',draw);
window.addEventListener('online',refresh);
navigator.serviceWorker?.register('/sw.js').catch(console.warn);
