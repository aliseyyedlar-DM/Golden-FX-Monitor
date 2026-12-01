import test from 'node:test';
import assert from 'node:assert/strict';
import {INTERVAL, parseLocalMinuteBars, parseGlobalMinuteBars, historicalRates} from '../historical.mjs';
import {withInitialHistory} from '../initial-history.mjs';

const MINUTE = 60000;
const start = Date.UTC(2026, 10, 1);
const end = start + INTERVAL;

test('local 1-minute bars keep only minutes inside the requested range', () => {
  const bars = parseLocalMinuteBars({
    s: 'ok',
    t: [start / 1000, (start + MINUTE) / 1000, end / 1000],
    o: ['1', '2', '3'], h: ['1', '2', '3'], l: ['1', '2', '3'], c: ['1', '300000', '2']
  }, start + MINUTE, end);
  assert.deepEqual([...bars], [[start + MINUTE, {open: 2, high: 2, low: 2, close: 300000}]]);
  assert.equal(parseLocalMinuteBars({s: 'no_data'}, start, end).size, 0);
  assert.throws(() => parseLocalMinuteBars({s: 'ok', t: [1], o: [], h: [], l: [], c: []}, start, end));
});

test('global 1-minute klines check minute boundaries, candle completion and price format', () => {
  const candle = [start, '4000', '4010', '3990', '4005', '1', start + MINUTE - 1];
  const bars = parseGlobalMinuteBars([candle], start, end);
  assert.deepEqual([...bars], [[start, {open: 4000, high: 4010, low: 3990, close: 4005}]]);
  assert.equal(parseGlobalMinuteBars([candle], start + MINUTE, end).size, 0);
  assert.throws(() => parseGlobalMinuteBars([[start, '1', '1', '1', '1', '1', start + MINUTE]], start, end));
});

test('USDT direct candles aggregate native minute candles into one 30-minute candle', () => {
  const locals = {
    usdt_direct: new Map([
      [start, {open: 299000, high: 300500, low: 298500, close: 300000}],
      [start + MINUTE, {open: 300000, high: 300200, low: 299900, close: 299950}]
    ]),
    gold: new Map(), eth_implied: new Map(), btc_implied: new Map()
  };
  const rows = historicalRates(locals, {gold: new Map(), eth_implied: new Map(), btc_implied: new Map()});
  assert.equal(rows.length, 1);
  assert.deepEqual(
    {open: rows[0].open_rate, high: rows[0].high_rate, low: rows[0].low_rate, close: rows[0].rate},
    {open: 299000, high: 300500, low: 298500, close: 299950}
  );
  assert.equal(rows[0].slot_ms, start);
});

test('implied candles divide minute by minute and widen high and low to the extremes', () => {
  const locals = {
    gold: new Map([
      [start, {open: 1200000000, high: 1210000000, low: 1190000000, close: 1200000000}],
      [start + MINUTE, {open: 1200000000, high: 1206000000, low: 1200000000, close: 1206000000}]
    ]),
    usdt_direct: new Map(), eth_implied: new Map(), btc_implied: new Map()
  };
  const globals = {
    gold: new Map([
      [start, {open: 4000, high: 4010, low: 3990, close: 4000}],
      [start + MINUTE, {open: 4000, high: 4000, low: 4000, close: 4000}]
    ]),
    eth_implied: new Map(), btc_implied: new Map()
  };
  const [gold] = historicalRates(locals, globals).filter(row => row.series === 'gold');
  assert.equal(gold.open_rate, 300000);
  assert.equal(gold.rate, 301500);
  assert.ok(gold.high_rate > 303000 && gold.high_rate < 304000, `high ${gold.high_rate}`);
  assert.ok(gold.low_rate > 296000 && gold.low_rate < 297000, `low ${gold.low_rate}`);
  assert.equal(gold.local_close, 1206000000);
  assert.equal(gold.global_close, 4000);
});

test('minutes in the next half-hour start a new candle', () => {
  const locals = {
    usdt_direct: new Map([
      [start, {open: 1, high: 1, low: 1, close: 1}],
      [end, {open: 2, high: 2, low: 2, close: 2}]
    ]),
    gold: new Map(), eth_implied: new Map(), btc_implied: new Map()
  };
  const rows = historicalRates(locals, {gold: new Map(), eth_implied: new Map(), btc_implied: new Map()});
  assert.deepEqual(rows.map(row => row.slot_ms), [start, end]);
});

test('backfilled rows retain provenance and real observations take precedence', () => {
  const result = withInitialHistory({
    now: end, duration: INTERVAL, latest: null, additionalLatest: [],
    history: [{slot_ms: start, rate: 301000}],
    additionalHistory: [],
    historicalHistory: [
      {slot_ms: start, series: 'gold', rate: 300000},
      {slot_ms: start, series: 'btc_implied', rate: 300000}
    ]
  });
  assert.equal(result.history[0].rate, 301000);
  assert.equal(result.history[0].data_origin, 'database');
  assert.equal(result.additionalHistory[0].data_origin, 'historical_candle');
});
