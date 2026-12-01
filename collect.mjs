import { query, run, transaction } from './db.mjs';
import {
  INTERVAL, WINDOW, LOCAL_SYMBOLS, GLOBAL_SYMBOLS, wallexTradesUrl, binanceTradesUrl,
  validateQuote, parseBinance, parseWallex, calculate
} from './market.mjs';
import { getJson } from './http.mjs';

const LAST_TRADE = {allowStale: true};
const slot = Math.floor(Date.now() / INTERVAL) * INTERVAL;

// All requests start together and retry independently, so one failing source only affects its own series.
const requests = new Map();
for (const [name, symbol] of Object.entries(LOCAL_SYMBOLS)) requests.set(`local:${name}`, getJson(wallexTradesUrl(symbol)));
for (const [name, symbol] of Object.entries(GLOBAL_SYMBOLS)) requests.set(`global:${name}`, getJson(binanceTradesUrl(symbol)));
const keys = [...requests.keys()];
const settled = await Promise.allSettled([...requests.values()]);
const responses = new Map(keys.map((key, index) => [key, settled[index]]));

function take(key) {
  const response = responses.get(key);
  if (response.status === 'rejected') throw response.reason;
  return response.value;
}

function manualQuote() {
  const now = Date.now();
  const row = query(
    'SELECT price, observed_ms AS time, unit FROM manual_quotes WHERE observed_ms BETWEEN ? AND ? ORDER BY observed_ms DESC LIMIT 1',
    [now - WINDOW, now]
  )[0];
  try {
    return validateQuote(row ?? {}, ['IRT', 'IRR'], now);
  } catch {
    return null;
  }
}

let status = 'ok';
let source = 'wallex';
let global;
let local;
let sample;
try {
  global = parseBinance(take('global:gold'), Date.now(), LAST_TRADE);
} catch (error) {
  status = 'global_unavailable';
  console.error('تترگلد بایننس', error.message);
}
if (global) {
  try {
    local = parseWallex(take('local:gold'), Date.now(), LAST_TRADE, LOCAL_SYMBOLS.gold);
  } catch (error) {
    console.error('تترگلد والکس', error.message);
    source = 'manual';
    local = manualQuote();
    if (!local) status = 'local_unavailable';
  }
  if (local) {
    try {
      sample = calculate(local, global, Date.now(), LAST_TRADE);
    } catch {
      status = 'quotes_invalid';
    }
  }
}

function impliedRate(name) {
  try {
    const localQuote = parseWallex(take(`local:${name}`), Date.now(), LAST_TRADE, LOCAL_SYMBOLS[name]);
    if (name === 'usdt_direct') return {name, local: localQuote, global: null, rate: localQuote.price};
    const globalQuote = parseBinance(take(`global:${name}`), Date.now(), LAST_TRADE);
    const {rate} = calculate(localQuote, globalQuote, Date.now(), LAST_TRADE);
    return {name, local: localQuote, global: globalQuote, rate};
  } catch (error) {
    console.error(`${name}:`, error.message);
    return null;
  }
}
const extras = ['usdt_direct', 'eth_implied', 'btc_implied'].map(impliedRate).filter(Boolean);

const now = Date.now();
transaction(() => {
  if (sample) {
    // A slot receives several runs (every 5 minutes): the first run sets the open, later runs widen high and low.
    run(`INSERT INTO samples (slot_ms, collected_ms, local_ms, global_ms, local_irt, global_usdt, rate, local_source, skew_ms,
        open_rate, high_rate, low_rate)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(slot_ms) DO UPDATE SET collected_ms=excluded.collected_ms, local_ms=excluded.local_ms,
        global_ms=excluded.global_ms, local_irt=excluded.local_irt, global_usdt=excluded.global_usdt,
        rate=excluded.rate, local_source=excluded.local_source, skew_ms=excluded.skew_ms,
        high_rate=MAX(samples.high_rate, excluded.high_rate), low_rate=MIN(samples.low_rate, excluded.low_rate)`,
    [slot, now, local.time, global.time, sample.localIrt, global.price, sample.rate, source,
      Math.abs(local.time - global.time), sample.rate, sample.rate, sample.rate]);
  }
  run(`INSERT INTO collector_status (id, slot_ms, attempted_ms, status) VALUES (1,?,?,?)
    ON CONFLICT(id) DO UPDATE SET slot_ms=excluded.slot_ms, attempted_ms=excluded.attempted_ms, status=excluded.status
    WHERE excluded.attempted_ms >= collector_status.attempted_ms`, [slot, now, status]);
  for (const series of extras) {
    run(`INSERT INTO additional_rates (slot_ms, series, collected_ms, local_ms, global_ms, local_price, global_price, rate,
        open_rate, high_rate, low_rate)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(slot_ms, series) DO UPDATE SET collected_ms=excluded.collected_ms, local_ms=excluded.local_ms,
        global_ms=excluded.global_ms, local_price=excluded.local_price, global_price=excluded.global_price,
        rate=excluded.rate, high_rate=MAX(additional_rates.high_rate, excluded.high_rate),
        low_rate=MIN(additional_rates.low_rate, excluded.low_rate)`,
    [slot, series.name, now, series.local.time, series.global?.time ?? null, series.local.price,
      series.global?.price ?? null, series.rate, series.rate, series.rate, series.rate]);
  }
});

console.log(JSON.stringify({series: 'gold', status, rate: sample?.rate ?? null}));
for (const series of extras) console.log(JSON.stringify({series: series.name, status: 'ok', rate: series.rate}));
