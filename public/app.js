const $ = id => document.getElementById(id);
const format = new Intl.NumberFormat('fa-IR', {maximumFractionDigits:0});
const time = new Intl.DateTimeFormat('fa-IR', {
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
  {name:'نرخ ضمنی تترگلد',color:'#f0cf83',points:snapshot?.history ?? [],latest:snapshot?.latest},
  {name:'تتر مستقیم والکس',color:'#72d8c5',points:extra.filter(p=>p.series==='usdt_direct'),
   latest:snapshot?.additionalLatest?.find(p=>p.series==='usdt_direct')},
  {name:'نرخ ضمنی اتریوم',color:'#b7a0ff',points:extra.filter(p=>p.series==='eth_implied'),
   latest:snapshot?.additionalLatest?.find(p=>p.series==='eth_implied')},
  {name:'نرخ ضمنی بیت‌کوین',color:'#ffad72',points:extra.filter(p=>p.series==='btc_implied'),
   latest:snapshot?.additionalLatest?.find(p=>p.series==='btc_implied')}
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
   row.append(' · '+format.format(quote.rate)+' تومان برای هر تتر · '+time.format(observed)+
    (unreachable || now-observed>WINDOW ? ' · آخرین برآورد معتبر' : ''));
  } else row.append(' · در انتظار دادهٔ معتبر');
  legend.append(row);
 }
 const row=snapshot?.latest;
 const reasons={
  global_unavailable:'قیمت بایننس در دسترس نیست یا منقضی شده است.',
  local_unavailable:'قیمت معتبر والکس یا ورودی دستی تازه موجود نیست.',
  quotes_invalid:'اعتبارسنجی قیمت‌ها ناموفق بود.'
 };
 const reason=reasons[snapshot?.collector?.status] ?? '';
 if(!row) {
  $('status').textContent=unreachable ? 'ارتباط با داشبورد برقرار نیست؛ تلاش دوباره…' :
   reason || 'در انتظار اولین نمونهٔ معتبر.';
  return;
 }
 const expired=now-Math.min(row.local_ms,row.global_ms)>WINDOW;
 const label=expired || unreachable || reason ? 'آخرین برآورد معتبر' : 'ثبت‌شده';
 $('status').textContent=[label+' · '+time.format(row.collected_ms),
  unreachable ? 'ارتباط برقرار نیست.' : reason].filter(Boolean).join(' · ');
}
function chartScale(min, max) {
 const targetStep = Math.max(1, (max - min) / 3);
 const magnitude = 10 ** Math.floor(Math.log10(targetStep));
 const fraction = targetStep / magnitude;
 const multiplier = [1, 2, 5, 10].find(value => value >= fraction);
 const step = multiplier * magnitude;
 const lo = Math.max(0, Math.floor(min / step) * step);
 const hi = Math.max(lo + step, Math.ceil(max / step) * step);
 const count = Math.round((hi - lo) / step);
 const ticks = Array.from({length: count + 1}, (_, index) => lo + index * step);
 return {lo, hi, ticks};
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
 const {lo, hi, ticks} = chartScale(min, max);
 const left=Math.max(ctx.measureText(format.format(hi)).width,
  ctx.measureText(format.format(lo)).width)+10;
 const plotWidth=Math.max(1,width-left-5);
 const position=p=>[
  left+(p.slot_ms-(snapshot.now-DAY))/DAY*plotWidth,
  10+(hi-p.rate)/(hi-lo)*(height-20)
 ];
 canvas.setAttribute('aria-label','نرخ‌های ۲۴ ساعت گذشته به تومان برای هر تتر. '+
  all.map(line=>line.name+': '+format.format(line.points.length)+' نمونه').join('. '));
 for(const tick of ticks) {
  const y=10+(hi-tick)/(hi-lo)*(height-20);
  ctx.fillStyle='#b8c4b7';ctx.fillText(format.format(tick),0,y+4);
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
  const response=await fetch('./api/dashboard',{cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error('داشبورد در دسترس نیست');
  snapshot=await response.json();receivedAt=performance.now();unreachable=false;
  const row=snapshot.latest;
  $('rate').textContent=row ? format.format(row.rate) : '—';
  $('local').textContent=row ? format.format(row.local_irt) : '—';
  $('global').textContent=row ? format.format(row.global_usdt) : '—';
  $('local-meta').textContent=row ?
   (row.local_source==='manual' ? 'ورودی دستی' : 'والکس')+' · '+time.format(row.local_ms) : '';
  $('global-meta').textContent=row ? 'بایننس · '+time.format(row.global_ms) : '';
  draw();
 } catch {unreachable=true;}
 renderStatus();
}
refresh();
setInterval(refresh,60000);
setInterval(renderStatus,10000);
window.addEventListener('resize',draw);
window.addEventListener('online',refresh);
navigator.serviceWorker?.register('./sw.js').catch(console.warn);
