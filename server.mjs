import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { query } from './db.mjs';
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
  const path = new URL(request.url,'http://localhost').pathname;
  if(path === '/api/dashboard') {
   const now = Date.now();
   const latest = query('SELECT * FROM samples ORDER BY slot_ms DESC LIMIT 1;')[0] ?? null;
   const history = query(`SELECT slot_ms,rate FROM samples WHERE slot_ms BETWEEN ${now-86400000} AND ${now} ORDER BY slot_ms;`);
   const collector = query('SELECT attempted_ms,status FROM collector_status WHERE id=1;')[0] ?? null;
   const additionalHistory = query(`SELECT slot_ms,series,rate FROM additional_rates WHERE slot_ms BETWEEN ${now-86400000} AND ${now} ORDER BY slot_ms,series;`);
   const additionalLatest = query('SELECT a.* FROM additional_rates a WHERE a.slot_ms=(SELECT MAX(b.slot_ms) FROM additional_rates b WHERE b.series=a.series);');
   response.writeHead(200,{'Content-Type':'application/json'});
   response.end(JSON.stringify({now,latest,history,collector,additionalHistory,additionalLatest}));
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
