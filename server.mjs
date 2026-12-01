import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { query } from './db.mjs';
import { withInitialHistory } from './initial-history.mjs';
const assets = {
 '/fonts/Vazirmatn-Regular.ttf':['fonts/Vazirmatn-Regular.ttf','font/ttf'],
 '/fonts/Vazirmatn-Bold.ttf':['fonts/Vazirmatn-Bold.ttf','font/ttf'],
 '/':['index.html','text/html; charset=utf-8'],
 '/style.css':['style.css','text/css; charset=utf-8'],
 '/app.js':['app.js','text/javascript; charset=utf-8'],
 '/sw.js':['sw.js','text/javascript; charset=utf-8'],
 '/manifest.webmanifest':['manifest.webmanifest','application/manifest+json'],
 '/icon-192.png':['icon-192.png','image/png'],
 '/icon-512.png':['icon-512.png','image/png']
};
const server = http.createServer(async (request,response) => {
 response.setHeader('Cache-Control','no-store');
 if(request.method !== 'GET') {
  response.writeHead(405,{Allow:'GET'}); response.end(); return;
 }
 try {
  const url = new URL(request.url,'http://localhost');
  const path = url.pathname;
  if(path === '/api/dashboard') {
   const ranges = { day: 1, week: 7, month: 30, year: 365 };
   const range = url.searchParams.get('range') || 'day';
   if (!Object.hasOwn(ranges, range)) {
    response.writeHead(400, {'Content-Type': 'application/json'});
    response.end(JSON.stringify({error: 'بازهٔ زمانی نامعتبر است'}));
    return;
   }
   const now = Date.now();
   const duration = ranges[range] * 86400000;
   const start = now - duration;
   const latest = query('SELECT * FROM samples ORDER BY slot_ms DESC LIMIT 1;')[0] ?? null;
   const history = query(`SELECT CAST(slot_ms / 1800000 AS INTEGER) * 1800000 AS slot_ms, rate
    FROM samples WHERE slot_ms IN (
     SELECT MAX(slot_ms) FROM samples WHERE slot_ms BETWEEN ${start} AND ${now}
     GROUP BY CAST(slot_ms / 1800000 AS INTEGER)
    ) ORDER BY slot_ms;`);
   const collector = query('SELECT attempted_ms,status FROM collector_status WHERE id=1;')[0] ?? null;
   const additionalHistory = query(`SELECT CAST(a.slot_ms / 1800000 AS INTEGER) * 1800000 AS slot_ms, a.series, a.rate
    FROM additional_rates a JOIN (
     SELECT series, MAX(slot_ms) AS last_slot FROM additional_rates
     WHERE slot_ms BETWEEN ${start} AND ${now}
     GROUP BY series, CAST(slot_ms / 1800000 AS INTEGER)
    ) b ON a.series = b.series AND a.slot_ms = b.last_slot
    ORDER BY slot_ms, a.series;`);
   const additionalLatest = query('SELECT a.* FROM additional_rates a WHERE a.slot_ms=(SELECT MAX(b.slot_ms) FROM additional_rates b WHERE b.series=a.series);');
   const hasHistorical = query("SELECT name FROM sqlite_master WHERE type='table' AND name='historical_rates';").length > 0;
   const historicalHistory = hasHistorical
    ? query(`SELECT slot_ms,series,rate FROM historical_rates WHERE slot_ms BETWEEN ${start} AND ${now} ORDER BY slot_ms,series;`)
    : [];
   response.writeHead(200,{'Content-Type':'application/json'});
   response.end(JSON.stringify(withInitialHistory({now,range,duration,latest,history,collector,additionalHistory,additionalLatest,historicalHistory})));
   return;
  }
  const asset=assets[path];
  if(!asset) {response.writeHead(404);response.end('صفحه پیدا نشد');return;}
  const body=await readFile(new URL('./public/'+asset[0],import.meta.url));
  response.writeHead(200,{'Content-Type':asset[1]});response.end(body);
 } catch(error) {
  console.error(error.message);
  response.writeHead(503,{'Content-Type':'application/json'});
  response.end(JSON.stringify({error:'داشبورد در دسترس نیست'}));
 }
});
server.listen(3080,process.env.GOLD_FX_HOST || '127.0.0.1',()=>console.log('داشبورد روی پورت داخلی ۳۰۸۰ آماده است'));

