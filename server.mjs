import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { query } from './db.mjs';
import { withInitialHistory } from './initial-history.mjs';
import { INTERVAL } from './market.mjs';
import { bucketCandles } from './candles.mjs';

const DAY = 86400000;
const HOUR = 3600000;
// duration: how far back the chart goes; candle: size of each candle in that range.
const RANGES = {
  day: {duration: DAY, candle: 30 * 60000},
  week: {duration: 7 * DAY, candle: 2 * HOUR},
  month: {duration: 30 * DAY, candle: 12 * HOUR},
  year: {duration: 52 * 7 * DAY, candle: 7 * DAY}
};
const CACHE_MS = 60000;
const cache = new Map();
const JSON_HEADERS = {'Content-Type': 'application/json', 'Cache-Control': 'no-store'};

// Static files: [path inside public/, content type, cache policy].
const assets = {
 '/fonts/Vazirmatn-Regular.ttf': ['fonts/Vazirmatn-Regular.ttf', 'font/ttf', 'public, max-age=604800'],
 '/fonts/Vazirmatn-Bold.ttf': ['fonts/Vazirmatn-Bold.ttf', 'font/ttf', 'public, max-age=604800'],
 '/': ['index.html', 'text/html; charset=utf-8', 'no-cache'],
 '/style.css': ['style.css', 'text/css; charset=utf-8', 'no-cache'],
 '/app.js': ['app.js', 'text/javascript; charset=utf-8', 'no-cache'],
 '/sw.js': ['sw.js', 'text/javascript; charset=utf-8', 'no-cache'],
 '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json', 'no-cache'],
 '/icon-192.png': ['icon-192.png', 'image/png', 'public, max-age=604800'],
 '/icon-512.png': ['icon-512.png', 'image/png', 'public, max-age=604800']
};
const assetCache = new Map();
async function loadAsset(file) {
  if (!assetCache.has(file)) assetCache.set(file, await readFile(new URL('./public/' + file, import.meta.url)));
  return assetCache.get(file);
}

// Candle columns; rows written before the OHLC migration fall back to their closing rate.
const ohlc = prefix => `COALESCE(${prefix}open_rate, ${prefix}rate) AS open_rate,
    COALESCE(${prefix}high_rate, ${prefix}rate) AS high_rate,
    COALESCE(${prefix}low_rate, ${prefix}rate) AS low_rate`;

function buildDashboard(range, now) {
  const {duration, candle} = RANGES[range];
  const start = now - duration;
  // Include the candle that straddles the start of the range; it is trimmed after grouping.
  const from = start - candle;
  const latest = query(`SELECT slot_ms, collected_ms, local_ms, global_ms, local_irt, global_usdt, rate, local_source, skew_ms,
    ${ohlc('')} FROM samples ORDER BY slot_ms DESC LIMIT 1`)[0] ?? null;
  const history = query(`SELECT slot_ms, rate, ${ohlc('')} FROM samples
    WHERE slot_ms BETWEEN ? AND ? ORDER BY slot_ms`, [from, now]);
  const collector = query('SELECT attempted_ms, status FROM collector_status WHERE id = 1')[0] ?? null;
  const additionalHistory = query(`SELECT slot_ms, series, rate, ${ohlc('')} FROM additional_rates
    WHERE slot_ms BETWEEN ? AND ? ORDER BY slot_ms, series`, [from, now]);
  const additionalLatest = query(`SELECT a.slot_ms, a.series, a.collected_ms, a.local_ms, a.global_ms, a.local_price,
    a.global_price, a.rate, ${ohlc('a.')} FROM additional_rates a
    WHERE a.slot_ms = (SELECT MAX(b.slot_ms) FROM additional_rates b WHERE b.series = a.series)`);
  const historicalHistory = query(`SELECT slot_ms, series, rate, ${ohlc('')} FROM historical_rates
    WHERE slot_ms BETWEEN ? AND ? ORDER BY slot_ms, series`, [from, now]);
  const merged = withInitialHistory({
    now, range, duration: duration + candle, latest, history, collector,
    additionalHistory, additionalLatest, historicalHistory
  });
  return {
    ...merged,
    range,
    duration,
    candle_ms: candle,
    history: bucketCandles(merged.history, candle, start),
    additionalHistory: bucketCandles(merged.additionalHistory, candle, start, true)
  };
}

function sendDashboard(url, response) {
  const range = url.searchParams.get('range') || 'day';
  if (!Object.hasOwn(RANGES, range)) {
    response.writeHead(400, JSON_HEADERS);
    response.end(JSON.stringify({error: 'بازهٔ زمانی نامعتبر است'}));
    return;
  }
  const cached = cache.get(range);
  if (!cached || cached.expires <= Date.now()) {
    cache.set(range, {
      body: JSON.stringify(buildDashboard(range, Date.now())),
      expires: Date.now() + CACHE_MS
    });
  }
  response.writeHead(200, JSON_HEADERS);
  response.end(cache.get(range).body);
}

const server = http.createServer(async (request, response) => {
 if(request.method !== 'GET') {
  response.writeHead(405,{Allow:'GET', 'Cache-Control': 'no-store'}); response.end(); return;
 }
 try {
  const url = new URL(request.url,'http://localhost');
  if(url.pathname === '/api/dashboard') {
   sendDashboard(url, response);
   return;
  }
  const asset = assets[url.pathname];
  if(!asset) {response.writeHead(404);response.end('صفحه پیدا نشد');return;}
  const body = await loadAsset(asset[0]);
  response.writeHead(200,{'Content-Type': asset[1], 'Cache-Control': asset[2]});
  response.end(body);
 } catch(error) {
  console.error(error.message);
  response.writeHead(503, JSON_HEADERS);
  response.end(JSON.stringify({error:'داشبورد در دسترس نیست'}));
 }
});
server.listen(3080,process.env.GOLD_FX_HOST || '127.0.0.1',()=>console.log('داشبورد روی پورت داخلی ۳۰۸۰ آماده است'));
