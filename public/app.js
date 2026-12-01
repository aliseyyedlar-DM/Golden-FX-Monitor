const $ = id => document.getElementById(id);
const format = new Intl.NumberFormat('fa-IR', {maximumFractionDigits:0});
const time = new Intl.DateTimeFormat('fa-IR', {
 timeZone:'Asia/Tehran',month:'short',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'
});
const HOUR = 3600000;
const INTERVAL = 1800000;
const FRESHNESS = 300000;
const ranges = {day: 'روزانه', week: 'هفتگی', month: 'ماهانه', year: 'سالانه'};
const axisTime = new Intl.DateTimeFormat('fa-IR', {
 timeZone: 'Asia/Tehran', year: 'numeric', month: 'short', day: 'numeric',
 hour: '2-digit', minute: '2-digit'
});
let selectedRange = 'day';
let requestId = 0;
let snapshot, receivedAt=0, unreachable=false;
let chartState;
let hoveredSlot;
const legend = $('rate-list');
function lines() {
 const extra=snapshot?.additionalHistory ?? [];
 return [
  {name:'قیمت مستقیم تتر',symbol:'USDT/IRT',color:'#ffffff',points:extra.filter(p=>p.series==='usdt_direct'),
   latest:snapshot?.additionalLatest?.find(p=>p.series==='usdt_direct')},
  {name:'قیمت تخمینی تتر بر اساس طلا',symbol:'USDT/XAUT/IRT',color:'#f0cf83',points:snapshot?.history ?? [],latest:snapshot?.latest},
  {name:'قیمت تخمینی تتر بر اساس اتریوم',symbol:'USDT/ETH/IRT',color:'#b7a0ff',points:extra.filter(p=>p.series==='eth_implied'),
   latest:snapshot?.additionalLatest?.find(p=>p.series==='eth_implied')},
  {name:'قیمت تخمینی تتر بر اساس بیت کوین',symbol:'USDT/BTC/IRT',color:'#ffad72',points:extra.filter(p=>p.series==='btc_implied'),
   latest:snapshot?.additionalLatest?.find(p=>p.series==='btc_implied')}
 ];
}
function renderStatus() {
 $('export-json').disabled = !snapshot || snapshot.range !== selectedRange;
 const now = snapshot ? snapshot.now + performance.now() - receivedAt : 0;
 const initialVisible = [
  ...(snapshot?.history ?? []),
  ...(snapshot?.additionalHistory ?? []),
  ...lines().map(line => line.latest).filter(Boolean)
 ].some(row => row.data_origin === 'initial');
 $('initial-data-note').hidden = !initialVisible;
 legend.replaceChildren();

 for (const line of lines()) {
  const item = document.createElement('div');
  item.className = 'rate-item';
  const heading = document.createElement('div');
  heading.className = 'rate-label';
  heading.style.color = line.color;
  const name = document.createElement('span');
  name.textContent = line.name;
  const symbol = document.createElement('bdi');
  symbol.dir = 'ltr';
  symbol.textContent = line.symbol;
  heading.append(name, ' ', symbol);

  const detail = document.createElement('div');
  detail.className = 'rate-detail';
  const value = document.createElement('span');
  value.className = 'rate-number';
  const ageLabel = document.createElement('span');
  ageLabel.className = 'meta';
  const quote = line.latest;

  if (quote) {
   const observed = Math.min(quote.local_ms, quote.global_ms ?? quote.local_ms);
   const age = Math.max(0, now - observed);
   value.textContent = format.format(quote.rate) + ' تومان';
   ageLabel.textContent = unreachable || age > FRESHNESS || quote.data_origin === 'initial'
    ? 'آخرین قیمت معتبر'
    : age < 60000 ? 'لحظاتی پیش' : format.format(Math.floor(age / 60000)) + ' دقیقه پیش';
   item.title = 'زمان آخرین معامله: ' + axisTime.format(observed);
  } else {
   value.textContent = '—';
   ageLabel.textContent = 'در انتظار دادهٔ معتبر';
  }

  detail.append(value, ' · ', ageLabel);
  item.append(heading, detail);
  legend.append(item);
 }
 $('status').textContent = unreachable ? 'ارتباط با داشبورد برقرار نیست؛ تلاش دوباره…' : '';
 $('status').hidden = !unreachable;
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
 $('historical-data-note').hidden = !points.some(point => point.data_origin === 'historical_candle');
 const canvas=$('chart');
 canvas.hidden=$('axis').hidden=!points.length;
 $('empty').hidden=!!points.length;
 chartState = undefined;
 hideChartHover();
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
 const slots = [...new Set(points.map(point => point.slot_ms))].sort((a, b) => a - b);
 chartState = {
  left, plotWidth, start: end - duration, duration, slots,
  series: all.map(line => ({
   name: line.name,
   color: line.color,
   values: new Map(line.points.map(point => [point.slot_ms, point.rate])),
   origins: new Map(line.points.map(point => [point.slot_ms, point.data_origin]))
  }))
 };
 for(const line of [...all].reverse()) {
  ctx.strokeStyle=ctx.fillStyle=line.color;ctx.lineWidth=1.2;ctx.beginPath();
  let previous;
  for(const point of line.points) {
   const [x,y]=position(point);
   if(previous!=null && point.slot_ms > previous && point.slot_ms - previous <= HOUR)ctx.lineTo(x,y);
   else ctx.moveTo(x,y);
   previous=point.slot_ms;
  }
  ctx.stroke();
  // A short line keeps a single recorded sample visible.
  for (let index = 0; index < line.points.length; index++) {
   const point = line.points[index];
   const previousPoint = line.points[index - 1];
   const nextPoint = line.points[index + 1];
   const connectedBefore = previousPoint && point.slot_ms - previousPoint.slot_ms <= HOUR;
   const connectedAfter = nextPoint && nextPoint.slot_ms - point.slot_ms <= HOUR;
   if (!connectedBefore && !connectedAfter) {
    const [x, y] = position(point);
    ctx.beginPath();
    ctx.moveTo(Math.max(left, x - 4), y);
    ctx.lineTo(Math.min(left + plotWidth, x + 4), y);
    ctx.stroke();
   }
  }
 }
}

function hideChartHover() {
 $('chart-cursor').hidden = true;
 $('chart-tooltip').hidden = true;
 hoveredSlot = undefined;
}
function showChartHover(slot) {
 if (!chartState) return;
 hoveredSlot = slot;
 const {left, plotWidth, start, duration, series} = chartState;
 const x = left + (slot - start) / duration * plotWidth;
 const cursor = $('chart-cursor');
 cursor.style.left = x + 'px';
 cursor.hidden = false;

 const tooltip = $('chart-tooltip');
 tooltip.replaceChildren();
 const title = document.createElement('strong');
 title.textContent = axisTime.format(slot) + ' · تومان برای هر تتر';
 tooltip.append(title);
 for (const line of series) {
  const row = document.createElement('div');
  row.className = 'tooltip-row';
  const label = document.createElement('span');
  label.style.color = line.color;
  label.textContent = line.name;
  const value = document.createElement('span');
  const rate = line.values.get(slot);
  value.textContent = rate === undefined ? 'داده ثبت نشده' : format.format(rate);
  if (line.origins.get(slot) === 'initial') value.textContent += ' · اولیه';
  if (line.origins.get(slot) === 'historical_candle') value.textContent += ' · پایانی';
  row.append(label, value);
  tooltip.append(row);
 }
 tooltip.hidden = false;
 const width = $('chart-wrap').getBoundingClientRect().width;
 const tooltipWidth = tooltip.getBoundingClientRect().width;
 tooltip.style.left = Math.max(0, Math.min(width - tooltipWidth, x + 12)) + 'px';
}
function hoverAtPointer(event) {
 if (!chartState) return;
 const canvas = $('chart').getBoundingClientRect();
 const x = event.clientX - canvas.left;
 const {left, plotWidth, start, duration, slots} = chartState;
 if (x < left || x > left + plotWidth) {
  hideChartHover();
  return;
 }
 const target = start + (x - left) / plotWidth * duration;
 const nearest = slots.reduce((best, slot) =>
  Math.abs(slot - target) < Math.abs(best - target) ? slot : best
 );
 showChartHover(nearest);
}
$('chart').addEventListener('pointermove', hoverAtPointer);
$('chart').addEventListener('pointerdown', hoverAtPointer);
$('chart').addEventListener('pointerleave', hideChartHover);
$('chart').addEventListener('pointercancel', hideChartHover);
$('chart').addEventListener('blur', hideChartHover);
$('chart').addEventListener('keydown', event => {
 if (!chartState) return;
 if (event.key === 'Escape') {
  hideChartHover();
  return;
 }
 if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
 event.preventDefault();
 const {slots} = chartState;
 const current = hoveredSlot === undefined ? slots.length - 1 : slots.indexOf(hoveredSlot);
 const offset = event.key === 'ArrowRight' ? 1 : -1;
 const index = hoveredSlot === undefined ? current : Math.max(0, Math.min(slots.length - 1, current + offset));
 showChartHover(slots[index]);
});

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
setInterval(refresh,INTERVAL);
setInterval(renderStatus,10000);
window.addEventListener('resize',draw);
window.addEventListener('online',refresh);
navigator.serviceWorker?.register('./sw.js').catch(console.warn);

