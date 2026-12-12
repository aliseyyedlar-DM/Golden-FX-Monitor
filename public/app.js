const $ = id => document.getElementById(id);
const format = new Intl.NumberFormat('fa-IR', {maximumFractionDigits:0});
const time = new Intl.DateTimeFormat('fa-IR', {
 timeZone:'Asia/Tehran',month:'short',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'
});
const HOUR = 3600000;
const CANDLE = 1800000;
const REFRESH = 300000;
const STATIC = document.querySelector?.('meta[name="data-source"]')?.content === 'static';
const FRESHNESS = STATIC ? 3000000 : 300000;
const STALE_REFRESH = 3000000;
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
const hiddenSeries = new Set();
const legend = $('rate-list');
function lines() {
 const extra=snapshot?.additionalHistory ?? [];
 return [
  {name:'قیمت مستقیم تتر',shortName:'قیمت مستقیم تتر',symbol:'USDT/IRT',color:'#ffffff',mode:'candle',points:extra.filter(p=>p.series==='usdt_direct'),
   latest:snapshot?.additionalLatest?.find(p=>p.series==='usdt_direct')},
  {name:'قیمت تخمینی تتر بر اساس طلا',shortName:'قیمت تخمینی بر اساس طلا',symbol:'USDT/XAUT/IRT',color:'#FFEB3B',mode:'line',points:snapshot?.history ?? [],latest:snapshot?.latest},
  {name:'قیمت تخمینی تتر بر اساس اتریوم',shortName:'قیمت تخمینی بر اساس اتریوم',symbol:'USDT/ETH/IRT',color:'#4CAF50',mode:'line',points:extra.filter(p=>p.series==='eth_implied'),
   latest:snapshot?.additionalLatest?.find(p=>p.series==='eth_implied')},
  {name:'قیمت تخمینی تتر بر اساس بیت کوین',shortName:'قیمت تخمینی بر اساس بیت کوین',symbol:'USDT/BTC/IRT',color:'#ff5722',mode:'line',points:extra.filter(p=>p.series==='btc_implied'),
   latest:snapshot?.additionalLatest?.find(p=>p.series==='btc_implied')}
 ];
}
// Static (GitHub Pages) mode: say when the data was last refreshed and whether it is stale or partial.
function renderFreshness(now) {
 const note = $('freshness');
 const refreshInfo = snapshot?.refresh;
 if (!STATIC || !refreshInfo) { note.hidden = true; return; }
 const age = Math.max(0, now - refreshInfo.updated_ms);
 const minutes = Math.floor(age / 60000);
 const parts = ['آخرین به‌روزرسانی داده: ' + axisTime.format(refreshInfo.updated_ms) +
  (minutes < 1 ? ' (لحظاتی پیش)' : ' (' + format.format(minutes) + ' دقیقه پیش)')];
 const failed = Object.entries(refreshInfo.series ?? {}).filter(([, state]) => state !== 'ok').length;
 if (age > STALE_REFRESH) parts.push('هشدار: به‌روزرسانی خودکار با تأخیر یا خطا مواجه شده و داده‌ها قدیمی‌اند.');
 if (refreshInfo.status !== 'ok' || failed) parts.push('در آخرین اجرا ' + format.format(failed) + ' منبع در دسترس نبود؛ آخرین مقدار معتبر نگه داشته شده است.');
 note.textContent = parts.join(' · ');
 note.hidden = false;
}
function renderStatus() {
 $('export-json').disabled = !snapshot || snapshot.range !== selectedRange;
 const now = snapshot ? (STATIC ? Date.now() : snapshot.now + performance.now() - receivedAt) : 0;
 const initialVisible = [
  ...(snapshot?.history ?? []),
  ...(snapshot?.additionalHistory ?? []),
  ...lines().map(line => line.latest).filter(Boolean)
 ].some(row => row.data_origin === 'initial');
 $('initial-data-note').hidden = !initialVisible;
 legend.replaceChildren();

 for (const line of lines()) {
  const item = document.createElement('div');
  const hidden = hiddenSeries.has(line.name);
  item.className = 'rate-item' + (hidden ? ' is-hidden' : '');
  item.setAttribute('role', 'button');
  item.setAttribute('aria-pressed', String(!hidden));
  item.tabIndex = 0;
  const toggle = () => toggleSeries(line.name);
  item.addEventListener('click', toggle);
  item.addEventListener('keydown', event => {
   if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    toggle();
   }
  });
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
 renderFreshness(now);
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
function toggleSeries(name) {
 if (hiddenSeries.has(name)) hiddenSeries.delete(name);
 else hiddenSeries.add(name);
 renderStatus();
 draw();
}
function draw() {
 const duration = snapshot?.duration ?? 86400000;
 const end = snapshot?.now ?? Date.now();
 const start = end - duration;
 const candleMs = snapshot?.candle_ms ?? CANDLE;
 const all = lines().map(line => ({
  ...line,
  points: line.points.filter(point => point.slot_ms + candleMs > start && point.slot_ms <= end)
 }));
 const visible = all.filter(line => !hiddenSeries.has(line.name));
 $('history-title').textContent = 'نمودار ' + ranges[snapshot?.range ?? selectedRange];
 const axisLabels = $('axis').children;
 axisLabels[0].textContent = axisTime.format(start);
 axisLabels[1].textContent = axisTime.format(end - duration / 2);
 $('empty').textContent = visible.length
  ? 'در این بازه دادهٔ معتبر ثبت نشده است.'
  : 'همهٔ نرخ‌ها از نمودار پنهان شده‌اند.';
 const points = visible.flatMap(line => line.points);
 $('historical-data-note').hidden = !all.some(line => line.points.some(point => point.data_origin === 'historical_candle'));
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
 // Candles fall back to the closing rate for rows that predate open/high/low.
 const openOf = point => point.open_rate ?? point.rate;
 const highOf = point => point.high_rate ?? point.rate;
 const lowOf = point => point.low_rate ?? point.rate;
 // Candles span their low to high; lines use their closing rate only.
 const extents = visible.flatMap(line => line.points.map(point =>
  line.mode === 'candle' ? [lowOf(point), highOf(point)] : [point.rate, point.rate]));
 const min=Math.min(...extents.map(extent => extent[0]));
 const max=Math.max(...extents.map(extent => extent[1]));
 const {lo, hi, ticks} = chartScale(min, max);
 const left=Math.max(ctx.measureText(format.format(hi)).width,
  ctx.measureText(format.format(lo)).width)+10;
 const plotWidth=Math.max(1,width-left-5);
 const xOf = slot => left + (slot - start) / duration * plotWidth;
 const yOf = value => 10 + (hi-value)/(hi-lo)*(height-20);
 const candleWidth = Math.max(1, plotWidth * candleMs / duration);
 const bodyWidth = Math.max(1, candleWidth * 0.6);
 canvas.setAttribute('aria-label','نرخ‌های بازهٔ ' + ranges[snapshot?.range ?? selectedRange] + ' به تومان برای هر تتر. '+
  visible.map(line=>line.name+': '+format.format(line.points.length)+' کندل').join('. '));
 for(const tick of ticks) {
  const y=yOf(tick);
  ctx.fillStyle='#b8c4b7';ctx.fillText(format.format(tick),0,y+4);
  ctx.fillStyle='#344136';ctx.fillRect(left,y,plotWidth,1);
 }
 const slots = [...new Set(points.map(point => point.slot_ms))].sort((a, b) => a - b);
 chartState = {
  left, plotWidth, start, duration, candleWidth, slots,
  series: all.map(line => ({
   name: line.name,
   shortName: line.shortName,
   color: line.color,
   values: new Map(line.points.map(point => [point.slot_ms, point.rate])),
   origins: new Map(line.points.map(point => [point.slot_ms, point.data_origin]))
  }))
 };
 // Candle series: a wick from high to low and a body from open to close. Rising candles are filled, falling ones outlined.
 // Other series: a line through closing rates; an isolated sample is drawn as a short tick.
 for(const line of [...visible].reverse()) {
  ctx.strokeStyle=ctx.fillStyle=line.color;
  if (line.mode === 'candle') {
   ctx.lineWidth=1;
   for(const point of line.points) {
    const x = xOf(point.slot_ms) + candleWidth / 2;
    ctx.beginPath();
    ctx.moveTo(x, yOf(highOf(point)));
    ctx.lineTo(x, yOf(lowOf(point)));
    ctx.stroke();
    const openY = yOf(openOf(point)), closeY = yOf(point.rate);
    const bodyTop = Math.min(openY, closeY);
    const bodyHeight = Math.max(1, Math.abs(closeY - openY));
    if (point.rate >= openOf(point)) ctx.fillRect(x - bodyWidth / 2, bodyTop, bodyWidth, bodyHeight);
    else ctx.strokeRect(x - bodyWidth / 2 + 0.5, bodyTop + 0.5, bodyWidth, bodyHeight);
   }
   continue;
  }
  ctx.lineWidth=1.5;
  const gap = candleMs * 2;
  ctx.beginPath();
  let previous;
  for(const point of line.points) {
   const x = xOf(point.slot_ms) + candleWidth / 2;
   const y = yOf(point.rate);
   if (previous != null && point.slot_ms - previous <= gap) ctx.lineTo(x, y);
   else ctx.moveTo(x, y);
   previous = point.slot_ms;
  }
  ctx.stroke();
  for (let index = 0; index < line.points.length; index++) {
   const point = line.points[index];
   const connectedBefore = index > 0 && point.slot_ms - line.points[index - 1].slot_ms <= gap;
   const connectedAfter = index + 1 < line.points.length && line.points[index + 1].slot_ms - point.slot_ms <= gap;
   if (!connectedBefore && !connectedAfter) {
    const x = xOf(point.slot_ms) + candleWidth / 2;
    const y = yOf(point.rate);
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
 const {left, plotWidth, start, duration, candleWidth, series} = chartState;
 const x = left + (slot - start) / duration * plotWidth + candleWidth / 2;
 const cursor = $('chart-cursor');
 cursor.style.left = x + 'px';
 cursor.hidden = false;

 const tooltip = $('chart-tooltip');
 tooltip.replaceChildren();
 const title = document.createElement('strong');
 title.textContent = axisTime.format(slot);
 tooltip.append(title);
 for (const line of series) {
  const row = document.createElement('div');
  row.className = 'tooltip-row';
  const label = document.createElement('span');
  label.style.color = line.color;
  label.textContent = line.shortName;
  const value = document.createElement('span');
  const rate = line.values.get(slot);
  value.dir = 'ltr';
  value.textContent = rate === undefined ? '—' : format.format(rate);
  if (rate === undefined) value.setAttribute('aria-label', 'داده ثبت نشده');
  row.append(label, value);
  tooltip.append(row);
 }
 const note = document.createElement('div');
 note.className = 'tooltip-note';
 const origins = new Set(series.filter(line => line.values.has(slot)).map(line => line.origins.get(slot)));
 const descriptions = [];
 if (origins.has('initial')) descriptions.push('اولیه');
 if (origins.has('historical_candle')) descriptions.push('تاریخی');
 note.textContent = 'تومان · قیمت پایانی' +
  (descriptions.length ? ' · ' + descriptions.join(' و ') : '');
 tooltip.append(note);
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
  const response=await fetch(STATIC ? './data/' + selectedRange + '.json' : './api/dashboard?range=' + selectedRange,{cache:'no-store',signal:AbortSignal.timeout(10000)});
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
setInterval(refresh,REFRESH);
setInterval(renderStatus,10000);
window.addEventListener('resize',draw);
window.addEventListener('online',refresh);
navigator.serviceWorker?.register('./sw.js').catch(console.warn);

