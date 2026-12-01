import { positiveDecimal } from './market.mjs';

export const INTERVAL = 1800000;
const MINUTE = 60000;

function bar(open, high, low, close) {
  return {open: positiveDecimal(open), high: positiveDecimal(high), low: positiveDecimal(low), close: positiveDecimal(close)};
}

// Wallex 1-minute bars (TradingView UDF format) inside [start, end), keyed by minute open time in ms.
export function parseLocalMinuteBars(payload, start, end) {
  if (payload?.s === 'no_data') return new Map();
  const columns = ['t', 'o', 'h', 'l', 'c'].map(key => payload?.[key]);
  if (payload?.s !== 'ok' || columns.some(values => !Array.isArray(values)) ||
      columns.some(values => values.length !== columns[0].length)) {
    throw new Error('پاسخ تاریخچهٔ والکس نامعتبر است');
  }
  const [times, opens, highs, lows, closes] = columns;
  const bars = new Map();
  times.forEach((seconds, index) => {
    const time = seconds * 1000;
    if (!Number.isSafeInteger(time) || time % MINUTE !== 0) throw new Error('زمان کندل والکس نامعتبر است');
    if (time < start || time >= end) return;
    bars.set(time, bar(opens[index], highs[index], lows[index], closes[index]));
  });
  return bars;
}

// Binance 1-minute klines inside [start, end), keyed by minute open time in ms.
export function parseGlobalMinuteBars(payload, start, end) {
  if (!Array.isArray(payload)) throw new Error('پاسخ تاریخچهٔ بایننس نامعتبر است');
  const bars = new Map();
  for (const candle of payload) {
    const time = candle[0];
    if (!Number.isSafeInteger(time) || time % MINUTE !== 0 || candle[6] !== time + MINUTE - 1) {
      throw new Error('بازهٔ کندل بایننس نامعتبر است');
    }
    if (time < start || time >= end) continue;
    bars.set(time, bar(candle[1], candle[2], candle[3], candle[4]));
  }
  return bars;
}

function ratio(numerator, denominator) {
  return positiveDecimal(numerator / denominator);
}

// Groups per-minute candles into 30-minute candles keyed by the candle's opening time.
function aggregate(minuteCandles) {
  const candles = new Map();
  for (const minute of [...minuteCandles.keys()].sort((a, b) => a - b)) {
    const minuteCandle = minuteCandles.get(minute);
    const slot = Math.floor(minute / INTERVAL) * INTERVAL;
    const current = candles.get(slot);
    if (!current) {
      candles.set(slot, {...minuteCandle});
    } else {
      current.high = Math.max(current.high, minuteCandle.high);
      current.low = Math.min(current.low, minuteCandle.low);
      current.close = minuteCandle.close;
      current.localClose = minuteCandle.localClose;
      current.globalClose = minuteCandle.globalClose;
    }
  }
  return candles;
}

// localMarkets and globalMarkets map a series name to its minute bars.
// usdt_direct is already a rate in toman per USDT; the implied series divide Wallex toman by the global USD price
// minute by minute. An implied minute's high and low use the widest bound from the local and global extremes.
export function historicalRates(localMarkets, globalMarkets) {
  const rows = [];
  for (const [series, minutes] of Object.entries(localMarkets)) {
    const perMinute = new Map();
    for (const [minute, local] of minutes) {
      if (series === 'usdt_direct') {
        perMinute.set(minute, {
          open: local.open, high: local.high, low: local.low, close: local.close,
          localClose: local.close, globalClose: null
        });
        continue;
      }
      const global = globalMarkets[series]?.get(minute);
      if (!global) continue;
      const points = [
        ratio(local.open, global.open), ratio(local.high, global.low),
        ratio(local.low, global.high), ratio(local.close, global.close)
      ];
      perMinute.set(minute, {
        open: points[0], high: Math.max(...points), low: Math.min(...points), close: points[3],
        localClose: local.close, globalClose: global.close
      });
    }
    for (const [slot, candle] of aggregate(perMinute)) {
      rows.push({
        slot_ms: slot, series,
        open_rate: candle.open, high_rate: candle.high, low_rate: candle.low, rate: candle.close,
        local_close: candle.localClose, global_close: candle.globalClose
      });
    }
  }
  return rows.sort((a, b) => a.slot_ms - b.slot_ms || a.series.localeCompare(b.series));
}
