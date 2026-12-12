// Fetches the latest trades and fills missed 30-minute slots from the public 1-minute candles.
// Sources are the same official public endpoints the project already used: Wallex and Binance market data.
import {
  LOCAL_SYMBOLS, GLOBAL_SYMBOLS, wallexTradesUrl, binanceTradesUrl, parseBinance, parseWallex, calculate
} from '../market.mjs';
import {parseLocalMinuteBars, parseGlobalMinuteBars, historicalRates} from '../historical.mjs';
import {SERIES, SLOT, DAY, missingSlots} from './store.mjs';

const LAST_TRADE = {allowStale: true};
const MINUTE = 60_000;

// Returns {gold, usdt_direct, eth_implied, btc_implied} entries ({slot-less quote record} or null) and an errors map.
// `clock` is read after the responses arrive, so trade timestamps are never ahead of it.
export async function collectQuotes(getJson, clock) {
  const jobs = [];
  for (const [name, symbol] of Object.entries(LOCAL_SYMBOLS)) jobs.push(['local:' + name, getJson(wallexTradesUrl(symbol))]);
  for (const [name, symbol] of Object.entries(GLOBAL_SYMBOLS)) jobs.push(['global:' + name, getJson(binanceTradesUrl(symbol))]);
  const settled = await Promise.allSettled(jobs.map(job => job[1]));
  const now = typeof clock === 'function' ? clock() : clock;
  const responses = new Map(jobs.map((job, i) => [job[0], settled[i]]));
  const take = key => {
    const r = responses.get(key);
    if (r.status === 'rejected') throw r.reason;
    return r.value;
  };
  const quotes = {};
  const errors = {};
  for (const name of SERIES) {
    try {
      const local = parseWallex(take('local:' + name), now, LAST_TRADE, LOCAL_SYMBOLS[name]);
      if (name === 'usdt_direct') {
        quotes[name] = {collected_ms: now, local_ms: local.time, global_ms: null, local_price: local.price, global_price: null, rate: local.price};
        continue;
      }
      const global = parseBinance(take('global:' + name), now, LAST_TRADE);
      const {localIrt, rate} = calculate(local, global, now, LAST_TRADE);
      quotes[name] = name === 'gold'
        ? {collected_ms: now, local_ms: local.time, global_ms: global.time, local_irt: localIrt, global_usdt: global.price, rate,
          local_source: 'wallex', skew_ms: Math.abs(local.time - global.time)}
        : {collected_ms: now, local_ms: local.time, global_ms: global.time, local_price: local.price, global_price: global.price, rate};
    } catch (error) {
      errors[name] = String(error.message).slice(0, 120);
    }
  }
  return {quotes, errors, now};
}

// Reconstructs complete 30-minute candles for slots the scheduled runs missed (bounded lookback).
export async function reconstructMissing(store, getJson, now, lookbackMs = 3 * DAY) {
  const missing = missingSlots(store, now, lookbackMs);
  const wanted = Object.values(missing).flat();
  if (!wanted.length) return [];
  const start = Math.min(...wanted);
  const end = Math.floor(now / SLOT) * SLOT;
  const locals = {};
  const globals = {};
  for (const [series, symbol] of Object.entries(LOCAL_SYMBOLS)) {
    locals[series] = new Map();
    for (let from = Math.floor(start / DAY) * DAY; from < end; from += DAY) {
      const params = new URLSearchParams({symbol, resolution: '1', from: String(from / 1000), to: String(Math.min(from + DAY, end) / 1000 - 1)});
      const payload = await getJson('https://api.wallex.ir/v1/udf/history?' + params);
      for (const [minute, bar] of parseLocalMinuteBars(payload, Math.max(from, start), Math.min(from + DAY, end))) locals[series].set(minute, bar);
    }
  }
  for (const [series, symbol] of Object.entries(GLOBAL_SYMBOLS)) {
    globals[series] = new Map();
    for (let cursor = start; cursor < end;) {
      const params = new URLSearchParams({symbol, interval: '1m', startTime: String(cursor), endTime: String(end - 1), limit: '1000'});
      const bars = parseGlobalMinuteBars(await getJson('https://data-api.binance.vision/api/v3/klines?' + params), cursor, end);
      if (!bars.size) break;
      for (const [minute, bar] of bars) globals[series].set(minute, bar);
      cursor = Math.max(...bars.keys()) + MINUTE;
    }
  }
  const wantedKeys = new Set(Object.entries(missing).flatMap(([series, slots]) => slots.map(slot => series + ':' + slot)));
  return historicalRates(locals, globals).filter(row => wantedKeys.has(row.series + ':' + row.slot_ms) && row.slot_ms + SLOT <= end);
}
