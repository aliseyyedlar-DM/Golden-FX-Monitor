import { positiveDecimal } from './market.mjs';

export const INTERVAL = 1800000;
const MINUTE = 60000;

export function parseMinuteCloses(payload, start, end) {
  if (payload?.s === 'no_data') return new Map();
  if (payload?.s !== 'ok' || !Array.isArray(payload.t) ||
      !Array.isArray(payload.c) || payload.t.length !== payload.c.length) {
    throw new Error('پاسخ تاریخچهٔ والکس نامعتبر است');
  }
  const closes = new Map();
  for (let index = 0; index < payload.t.length; index++) {
    const time = payload.t[index] * 1000;
    if (!Number.isSafeInteger(time) || time % MINUTE !== 0) {
      throw new Error('زمان کندل والکس نامعتبر است');
    }
    if (time < start || time >= end || (time + MINUTE) % INTERVAL !== 0) continue;
    const slot = time + MINUTE - INTERVAL;
    closes.set(slot, positiveDecimal(payload.c[index]));
  }
  return closes;
}

export function parseGlobalCloses(payload, start, end) {
  if (!Array.isArray(payload)) throw new Error('پاسخ تاریخچهٔ بایننس نامعتبر است');
  const closes = new Map();
  for (const candle of payload) {
    const time = candle[0];
    if (!Number.isSafeInteger(time) || time % INTERVAL !== 0 ||
        candle[6] !== time + INTERVAL - 1) {
      throw new Error('بازهٔ کندل بایننس نامعتبر است');
    }
    if (time < start || time + INTERVAL > end) continue;
    closes.set(time, positiveDecimal(candle[4]));
  }
  return closes;
}

export function historicalRates(localMarkets, globalMarkets) {
  const rows = [];
  for (const [slot, price] of localMarkets.usdt_direct) {
    rows.push({slot_ms: slot, series: 'usdt_direct', local_close: price, global_close: null, rate: price});
  }
  for (const series of ['gold', 'eth_implied', 'btc_implied']) {
    for (const [slot, price] of localMarkets[series]) {
      const globalPrice = globalMarkets[series].get(slot);
      if (globalPrice === undefined) continue;
      const rate = positiveDecimal(price / globalPrice);
      rows.push({slot_ms: slot, series, local_close: price, global_close: globalPrice, rate});
    }
  }
  return rows.sort((a, b) => a.slot_ms - b.slot_ms || a.series.localeCompare(b.series));
}
