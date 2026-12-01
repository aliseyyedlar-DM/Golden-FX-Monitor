import { sql, query } from './db.mjs';
import { WINDOW, BINANCE, WALLEX, utcTime, validateQuote, parseBinance, parseWallex, calculate } from './market.mjs';

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000), redirect: 'error' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}
const INTERVAL = 1800000;
const LAST_TRADE = {allowStale: true};
const slot = Math.floor(Date.now() / INTERVAL) * INTERVAL;
const responses = await Promise.allSettled([
  get(BINANCE), get(WALLEX),
  get('https://api.wallex.ir/v1/trades?symbol=USDTTMN'),
  get('https://api.wallex.ir/v1/trades?symbol=ETHTMN'),
  get('https://data-api.binance.vision/api/v3/trades?symbol=ETHUSDT&limit=1'),
  get('https://api.wallex.ir/v1/trades?symbol=BTCTMN'),
  get('https://data-api.binance.vision/api/v3/trades?symbol=BTCUSDT&limit=1')
]);
function result(index) {
  const response = responses[index];
  if (response.status === 'rejected') throw response.reason;
  return response.value;
}
function localTrade(index, symbol) {
  const payload = result(index);
  const trade = payload?.result?.latestTrades?.[0];
  if (payload?.success !== true || trade?.symbol !== symbol) throw new Error('نماد بازار والکس نامعتبر است');
  return validateQuote({ price: trade.price, time: utcTime(trade.timestamp), unit: 'IRT' }, ['IRT'], Date.now(), LAST_TRADE);
}

let status = 'ok';
let global, local, sample;
let source = 'wallex';
try {
  global = parseBinance(result(0), Date.now(), LAST_TRADE);
} catch (error) {
  status = 'global_unavailable';
  console.error('تترگلد بایننس', error.message);
}
if (global) {
  try {
    local = parseWallex(result(1), Date.now(), LAST_TRADE);
  } catch (error) {
    console.error('تترگلد والکس', error.message);
    source = 'manual';
    const now = Date.now();
    const manual = query(`SELECT price, observed_ms AS time, unit FROM manual_quotes
      WHERE observed_ms BETWEEN ${now - WINDOW} AND ${now} ORDER BY observed_ms DESC LIMIT 1;`)[0];
    try {
      local = validateQuote(manual ?? {}, ['IRT','IRR'], Date.now());
    } catch { status = 'local_unavailable'; }
  }
  if (local) {
    try { sample = calculate(local, global, Date.now(), LAST_TRADE); }
    catch { status = 'quotes_invalid'; }
  }
}
const now = Date.now();
const insert = sample ? `INSERT INTO samples VALUES (
  ${slot},${now},${local.time},${global.time},${sample.localIrt},${global.price},${sample.rate},'${source}'
) ON CONFLICT(slot_ms) DO NOTHING;` : '';
sql(`BEGIN IMMEDIATE;
  ${insert}
  INSERT INTO collector_status VALUES(1,${slot},${now},'${status}')
  ON CONFLICT(id) DO UPDATE SET slot_ms=excluded.slot_ms,
    attempted_ms=excluded.attempted_ms,status=excluded.status
  WHERE excluded.attempted_ms>=collector_status.attempted_ms;
  COMMIT;`);
console.log(JSON.stringify({ series: 'gold', status, rate: sample?.rate ?? null }));

function save(series, local, global, rate) {
  sql(`INSERT INTO additional_rates VALUES(
    ${slot},'${series}',${Date.now()},${local.time},${global?.time ?? 'NULL'},
    ${local.price},${global?.price ?? 'NULL'},${rate}
  ) ON CONFLICT(slot_ms,series) DO NOTHING;`);
  console.log(JSON.stringify({ series, status: 'ok', rate }));
}
try {
  const direct = localTrade(2, 'USDTTMN');
  save('usdt_direct', direct, null, direct.price);
} catch (error) { console.error('usdt_direct:', error.message); }
try {
  const eth = localTrade(3, 'ETHTMN');
  const globalEth = parseBinance(result(4), Date.now(), LAST_TRADE);
  const { rate } = calculate(eth, globalEth, Date.now(), LAST_TRADE);
  save('eth_implied', eth, globalEth, rate);
} catch (error) { console.error('eth_implied:', error.message); }

try {
  const btc = localTrade(5, 'BTCTMN');
  const globalBtc = parseBinance(result(6), Date.now(), LAST_TRADE);
  const { rate } = calculate(btc, globalBtc, Date.now(), LAST_TRADE);
  save('btc_implied', btc, globalBtc, rate);
} catch (error) {
  console.error('نرخ ضمنی بیت‌کوین', error.message);
}

