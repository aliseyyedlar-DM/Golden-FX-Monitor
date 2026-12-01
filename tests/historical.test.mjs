import test from 'node:test';
import assert from 'node:assert/strict';
import {INTERVAL, parseMinuteCloses, parseGlobalCloses, historicalRates} from '../historical.mjs';
import {withInitialHistory} from '../initial-history.mjs';

const start = Date.UTC(2026, 10, 1);
const end = start + INTERVAL;

test('only the final minute of a completed half-hour supplies a local closing price', () => {
  const values = parseMinuteCloses({
    s: 'ok',
    t: [start / 1000, (end - 60000) / 1000, end / 1000],
    c: ['1', '300000', '2']
  }, start, end);
  assert.deepEqual([...values], [[start, 300000]]);
  assert.equal(parseMinuteCloses({s: 'ok', t: [start / 1000], c: ['1']}, start, end).size, 0);
  assert.throws(() => parseMinuteCloses({s: 'ok', t: [1], c: []}, start, end));
});

test('global history checks interval boundaries, candle completion and price format', () => {
  const candle = [start, '', '', '', '4000', '', end - 1];
  assert.deepEqual([...parseGlobalCloses([candle], start, end)], [[start, 4000]]);
  assert.equal(parseGlobalCloses([candle], start, end - 1).size, 0);
  assert.throws(() => parseGlobalCloses([[start, '', '', '', '4000', '', end]], start, end));
});

test('implied historical rates use independent closes at matching timestamps', () => {
  const locals = {
    usdt_direct: new Map([[start, 299000]]),
    gold: new Map([[start, 1200000000], [end, 1200000000]]),
    eth_implied: new Map([[start, 600000000]]),
    btc_implied: new Map([[start, 18000000000]])
  };
  const globals = {
    gold: new Map([[start, 4000]]),
    eth_implied: new Map([[start, 2000]]),
    btc_implied: new Map([[start, 60000]])
  };
  const rows = historicalRates(locals, globals);
  assert.equal(rows.length, 4);
  assert.equal(rows.find(row => row.series === 'usdt_direct').rate, 299000);
  assert.equal(rows.find(row => row.series === 'gold').rate, 300000);
  assert.ok(rows.every(row => row.slot_ms === start));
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
