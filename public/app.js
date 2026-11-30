const $ = id => document.getElementById(id);
const format = new Intl.NumberFormat('fa-IR', {maximumFractionDigits:0});
const time = new Intl.DateTimeFormat('fa-IR', {
 timeZone:'Asia/Tehran',month:'short',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'
});
const HOUR = 3600000;
const FRESHNESS = HOUR + 300000;
const ranges = {day: 'روزانه', week: 'هفتگی', month: 'ماهانه', year: 'سالانه'};
const axisTime = new Intl.DateTimeFormat('fa-IR', {
 timeZone: 'Asia/Tehran', year: 'numeric', month: 'short', day: 'numeric',
 hour: '2-digit', minute: '2-digit'
});
let selectedRange = 'day';
let requestId = 0;
let snapshot, receivedAt=0, unreachable=false;
const legend=document.createElement('div');
legend.style.cssText='display:grid;gap:10px;margin-top:18px;font-size:14px';
$('axis').after(legend);
function lines() {
 const extra=snapshot?.additionalHistory ?? [];
 return [
  {name:'قیمت مستقیم تتر',color:'#ffffff',points:extra.filter(p=>p.series==='usdt_direct'),
   latest:snapshot?.additionalLatest?.find(p=>p.series==='usdt_direct')},
  {name:'نرخ ضمنی تترگلد',color:'#f0cf83',points:snapshot?.history ?? [],latest:snapshot?.latest},
  {name:'نرخ ضمنی اتریوم',color:'#b7a0ff',points:extra.filter(p=>p.series==='eth_implied'),
   latest:snapshot?.additionalLatest?.find(p=>p.series==='eth_implied')},
  {name:'نرخ ضمنی بیت‌کوین',color:'#ffad72',points:extra.filter(p=>p.series==='btc_implied'),
   latest:snapshot?.additionalLatest?.find(p=>p.series==='btc_implied')}
 ];
}
function renderStatus() {
 $('export-json').disabled = !snapshot || snapshot.range !== selectedRange;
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
    (unreachable || now-observed>FRESHNESS ? ' · آخرین برآورد معتبر' : ''));
  } else row.append(' · در انتظار دادهٔ معتبر');
  legend.append(row);
 }

 const direct = snapshot?.additionalLatest?.find(point => point.series === 'usdt_direct');
 if (!direct) {
  $('status').textContent = unreachable
   ? 'ارتباط با داشبورد برقرار نیست؛ تلاش دوباره…'
   : 'در انتظار اولین قیمت معتبر تتر.';
  return;
 }
 const expired = now - direct.local_ms > FRESHNESS;
 const label = expired || unreachable ? 'آخرین قیمت معتبر' : 'ثبت‌شده';
 $('status').textContent = label + ' · ' + time.format(direct.local_ms) +
  (unreachable ? ' · ارتباط برقرار نیست.' : '');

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
 const duration = snapshot?.duration ?? 86400000;
 const end = snapshot?.now ?? Date.now();
 const all = lines().map(line => ({
  ...line,
  points: line.points.filter(point => point.slot_ms >= end - duration && point.slot_ms <= end)
 }));
 $('history-title').textContent = 'نمودار ' + ranges[snapshot?.range ?? selectedRange];
 const axisLabels = $('axis').children;
 axisLabels[0].textContent = axisTime.format(end - duration);
 axisLabels[1].textContent = axisTime.format(end - duration / 2);
 $('empty').textContent = 'در این بازه دادهٔ معتبر ثبت نشده است.';
 const points=all.flatMap(line=>line.points);
 const canvas=$('chart');
 canvas.hidden=$('axis').hidden=!points.length;
 $('empty').hidden=!!points.length;
 if(!points.length)return;
 const {width,height}=canvas.getBoundingClientRect();
 const scale=devicePixelRatio || 1;
 canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
 const ctx=canvas.getContext('2d');
 ctx.scale(scale,scale);ctx.font='12px Vazirmatn, Tahoma, sans-serif';
 const min=Math.min(...points.map(p=>p.rate));
 const max=Math.max(...points.map(p=>p.rate));
 const {lo, hi, ticks} = chartScale(min, max);
 const left=Math.max(ctx.measureText(format.format(hi)).width,
  ctx.measureText(format.format(lo)).width)+10;
 const plotWidth=Math.max(1,width-left-5);
 const position=p=>[
  left+(p.slot_ms-(end-duration))/duration*plotWidth,
  10+(hi-p.rate)/(hi-lo)*(height-20)
 ];
 canvas.setAttribute('aria-label','نرخ‌های بازهٔ ' + ranges[snapshot?.range ?? selectedRange] + ' به تومان برای هر تتر. '+
  all.map(line=>line.name+': '+format.format(line.points.length)+' نمونه').join('. '));
 for(const tick of ticks) {
  const y=10+(hi-tick)/(hi-lo)*(height-20);
  ctx.fillStyle='#b8c4b7';ctx.fillText(format.format(tick),0,y+4);
  ctx.fillStyle='#344136';ctx.fillRect(left,y,plotWidth,1);
 }
 for(const line of [...all].reverse()) {
  ctx.strokeStyle=ctx.fillStyle=line.color;ctx.lineWidth=1.2;ctx.beginPath();
  let previous;
  for(const point of line.points) {
   const [x,y]=position(point);
   if(previous!=null && point.slot_ms-previous===HOUR)ctx.lineTo(x,y);
   else ctx.moveTo(x,y);
   previous=point.slot_ms;
  }
  ctx.stroke();

 }
}
async function refresh() {
 const currentRequest = ++requestId;
 try {
  const response=await fetch('./api/dashboard?range=' + selectedRange,{cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error('داشبورد در دسترس نیست');
  const data = await response.json();
  if (currentRequest !== requestId) return;
  snapshot = data;
  receivedAt = performance.now();
  unreachable = false;
  const direct = snapshot.additionalLatest?.find(point => point.series === 'usdt_direct');
  $('rate').textContent = direct ? format.format(direct.rate) : '—';
  draw();
 } catch {
  if (currentRequest !== requestId) return;
  unreachable = true;
 }
 renderStatus();
}
$('export-json').addEventListener('click', () => {
 if (!snapshot || snapshot.range !== selectedRange) return;
 const link = document.createElement('a');
 let downloadUrl;
 try {
  const exportedAt = new Date().toISOString();
  const payload = {
   project: 'Golden-FX-Monitor',
   exported_at: exportedAt,
   unit: 'toman_per_usdt',
   timestamp_unit: 'unix_milliseconds',
   ...snapshot
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
   type: 'application/json;charset=utf-8'
  });
  downloadUrl = URL.createObjectURL(blob);
  link.href = downloadUrl;
  link.download = 'Golden-FX-Monitor-' + snapshot.range + '-' +
   exportedAt.replace(/[:.]/g, '-') + '.json';
  document.body.append(link);
  link.click();
  $('export-status').textContent = 'فایل خروجی آمادهٔ دانلود شد.';
 } catch {
  $('export-status').textContent = 'ساخت فایل خروجی ناموفق بود؛ دوباره تلاش کنید.';
 } finally {
  link.remove();
  if (downloadUrl) setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
 }
});
$('time-range').addEventListener('change', event => {
 selectedRange = event.target.value;
 $('export-json').disabled = true;
 $('export-status').textContent = '';
 refresh();
});
document.fonts?.ready.then(draw);
refresh();
setInterval(refresh,60000);
setInterval(renderStatus,10000);
window.addEventListener('resize',draw);
window.addEventListener('online',refresh);
navigator.serviceWorker?.register('./sw.js').catch(console.warn);
