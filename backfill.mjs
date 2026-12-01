import { readFile, writeFile } from 'node:fs/promises';
import { sql } from './db.mjs';
import { INTERVAL, parseMinuteCloses, parseGlobalCloses, historicalRates } from './historical.mjs';

const DAY = 86400000;
const localSymbols = {gold: 'XAUTTMN', usdt_direct: 'USDTTMN', eth_implied: 'ETHTMN', btc_implied: 'BTCTMN'};
const globalSymbols = {gold: 'XAUTUSDT', eth_implied: 'ETHUSDT', btc_implied: 'BTCUSDT'};

async function getJson(url) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, {signal: AbortSignal.timeout(20000), redirect: 'error'});
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }
  throw lastError;
}

const args = process.argv.slice(2);
if (args.length && !(args.length === 2 && args[0] === '--download-only')) {
  throw new Error('روش اجرا: node backfill.mjs یا node backfill.mjs --download-only مسیر.json');
}
const end = Math.floor(Date.now() / INTERVAL) * INTERVAL;
const start = end - 30 * DAY;
const locals = Object.fromEntries(Object.keys(localSymbols).map(series => [series, new Map()]));
const globals = Object.fromEntries(Object.keys(globalSymbols).map(series => [series, new Map()]));

for (let day = 0; day < 30; day++) {
  const from = start + day * DAY;
  const to = from + DAY;
  await Promise.all(Object.entries(localSymbols).map(async ([series, symbol]) => {
    const params = new URLSearchParams({
      symbol, resolution: '1', from: String(from / 1000), to: String(to / 1000 - 1)
    });
    const payload = await getJson('https://api.wallex.ir/v1/udf/history?' + params);
    for (const [slot, close] of parseMinuteCloses(payload, from, to)) locals[series].set(slot, close);
  }));
  console.log('تاریخچهٔ بازار ایران: ' + (day + 1) + ' از ۳۰ روز');
}

await Promise.all(Object.entries(globalSymbols).map(async ([series, symbol]) => {
  let cursor = start;
  while (cursor < end) {
    const params = new URLSearchParams({
      symbol, interval: '30m', startTime: String(cursor), endTime: String(end - 1), limit: '1000'
    });
    const payload = await getJson('https://data-api.binance.vision/api/v3/klines?' + params);
    const closes = parseGlobalCloses(payload, cursor, end);
    if (!closes.size) break;
    for (const [slot, close] of closes) globals[series].set(slot, close);
    const next = Math.max(...closes.keys()) + INTERVAL;
    if (next <= cursor) throw new Error('صفحه‌بندی تاریخچه پیشرفت نکرد');
    cursor = next;
  }
}));

const rows = historicalRates(locals, globals);
const counts = Object.fromEntries(Object.keys(localSymbols).map(series => [
  series, rows.filter(row => row.series === series).length
]));
if (Object.values(counts).some(count => count === 0)) throw new Error('برای یکی از چهار نرخ، تاریخچهٔ مشترک موجود نیست');
const result = {
  start_ms: start, end_ms: end, interval_ms: INTERVAL,
  kind: 'historical_candle_close', unit: 'toman_per_usdt', counts, rows
};
if (args[0] === '--download-only') {
  await writeFile(args[1], JSON.stringify(result));
} else {
  const schema = await readFile(new URL('./migrations/0003_historical.sql', import.meta.url), 'utf8');
  const imported = Date.now();
  const inserts = rows.map(row =>
    'INSERT INTO historical_rates VALUES (' +
    [row.slot_ms, "'" + row.series + "'", row.local_close, row.global_close ?? 'NULL', row.rate, imported].join(',') +
    ') ON CONFLICT(slot_ms,series) DO NOTHING;'
  ).join('\n');
  sql('BEGIN IMMEDIATE;\n' + schema + '\n' + inserts + '\nCOMMIT;');
}
console.log(JSON.stringify({start: new Date(start).toISOString(), end: new Date(end).toISOString(), counts}));
