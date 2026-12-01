import { writeFile } from 'node:fs/promises';
import { run, transaction } from './db.mjs';
import { INTERVAL, parseLocalMinuteBars, parseGlobalMinuteBars, historicalRates } from './historical.mjs';
import { DAY, LOCAL_SYMBOLS, GLOBAL_SYMBOLS } from './market.mjs';
import { getJson as fetchJson } from './http.mjs';

const MINUTE = 60000;
const getJson = url => fetchJson(url, {attempts: 3, timeoutMs: 20000, retryDelayMs: 1000});

const args = process.argv.slice(2);
if (args.length && !(args.length === 2 && args[0] === '--download-only')) {
  throw new Error('روش اجرا: node backfill.mjs یا node backfill.mjs --download-only مسیر.json');
}
const end = Math.floor(Date.now() / INTERVAL) * INTERVAL;
const start = end - 30 * DAY;
const locals = Object.fromEntries(Object.keys(LOCAL_SYMBOLS).map(series => [series, new Map()]));
const globals = Object.fromEntries(Object.keys(GLOBAL_SYMBOLS).map(series => [series, new Map()]));

for (let day = 0; day < 30; day++) {
  const from = start + day * DAY;
  const to = from + DAY;
  await Promise.all(Object.entries(LOCAL_SYMBOLS).map(async ([series, symbol]) => {
    const params = new URLSearchParams({
      symbol, resolution: '1', from: String(from / 1000), to: String(to / 1000 - 1)
    });
    const payload = await getJson('https://api.wallex.ir/v1/udf/history?' + params);
    for (const [minute, bar] of parseLocalMinuteBars(payload, from, to)) locals[series].set(minute, bar);
  }));
  console.log('تاریخچه بازار ایران: ' + (day + 1) + ' از 30 روز');
}

await Promise.all(Object.entries(GLOBAL_SYMBOLS).map(async ([series, symbol]) => {
  let cursor = start;
  while (cursor < end) {
    const params = new URLSearchParams({
      symbol, interval: '1m', startTime: String(cursor), endTime: String(end - 1), limit: '1000'
    });
    const payload = await getJson('https://data-api.binance.vision/api/v3/klines?' + params);
    const bars = parseGlobalMinuteBars(payload, cursor, end);
    if (!bars.size) break;
    for (const [minute, bar] of bars) globals[series].set(minute, bar);
    const next = Math.max(...bars.keys()) + MINUTE;
    if (next <= cursor) throw new Error('صفحه‌بندی تاریخچه پیشرفت نکرد');
    cursor = next;
  }
}));

const rows = historicalRates(locals, globals);
const counts = Object.fromEntries(Object.keys(LOCAL_SYMBOLS).map(series => [
  series, rows.filter(row => row.series === series).length
]));
if (Object.values(counts).some(count => count === 0)) throw new Error('برای یکی از چهار نرخ، تاریخچهٔ مشترک موجود نیست');
const result = {
  start_ms: start, end_ms: end, interval_ms: INTERVAL,
  kind: 'historical_candle', candle: '30m', source_candle: '1m', unit: 'toman_per_usdt', counts, rows
};
if (args[0] === '--download-only') {
  await writeFile(args[1], JSON.stringify(result));
} else {
  const imported = Date.now();
  transaction(() => {
    for (const row of rows) {
      run(`INSERT INTO historical_rates (slot_ms, series, local_close, global_close, rate, imported_ms, open_rate, high_rate, low_rate)
        VALUES (?,?,?,?,?,?,?,?,?)
        ON CONFLICT(slot_ms,series) DO UPDATE SET local_close=excluded.local_close, global_close=excluded.global_close,
          rate=excluded.rate, imported_ms=excluded.imported_ms, open_rate=excluded.open_rate,
          high_rate=excluded.high_rate, low_rate=excluded.low_rate`,
      [row.slot_ms, row.series, row.local_close, row.global_close ?? null, row.rate, imported,
        row.open_rate, row.high_rate, row.low_rate]);
    }
  });
}
console.log(JSON.stringify({start: new Date(start).toISOString(), end: new Date(end).toISOString(), counts}));
