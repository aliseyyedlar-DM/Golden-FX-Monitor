import test from 'node:test';
import assert from 'node:assert/strict';
import {bucketCandles} from '../candles.mjs';

const HALF = 1800000;
const HOUR = 3600000;
const base = Date.UTC(2026, 10, 1);

test('30-minute candles group into 2-hour candles with first open, extremes and last close', () => {
  const rows = [0, 1, 2, 3].map(index => ({
    slot_ms: base + index * HALF,
    open_rate: 100 + index, high_rate: 110 + index, low_rate: 90 + index, rate: 101 + index,
    data_origin: index === 3 ? 'database' : 'historical_candle'
  }));
  const [bucket] = bucketCandles(rows, 2 * HOUR, base);
  assert.equal(bucket.slot_ms, base);
  assert.equal(bucket.open_rate, 100);
  assert.equal(bucket.high_rate, 113);
  assert.equal(bucket.low_rate, 90);
  assert.equal(bucket.rate, 104);
  assert.equal(bucket.data_origin, 'database');
});

test('series stay separate and buckets that end before the range start are dropped', () => {
  const rows = [
    {series: 'btc_implied', slot_ms: base, open_rate: 1, high_rate: 1, low_rate: 1, rate: 1, data_origin: 'initial'},
    {series: 'eth_implied', slot_ms: base, open_rate: 2, high_rate: 2, low_rate: 2, rate: 2, data_origin: 'initial'},
    {series: 'eth_implied', slot_ms: base - HOUR * 3, open_rate: 3, high_rate: 3, low_rate: 3, rate: 3, data_origin: 'initial'}
  ];
  const result = bucketCandles(rows, 2 * HOUR, base, true);
  assert.deepEqual(result.map(row => [row.series, row.slot_ms]), [['btc_implied', base], ['eth_implied', base]]);
});
