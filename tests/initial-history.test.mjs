import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {withInitialHistory} from '../initial-history.mjs';

const initial = JSON.parse(readFileSync(new URL('../data/default-history.json', import.meta.url), 'utf8'));
const base = {
  now: initial.now, duration: 86400000, latest: null, history: [],
  additionalLatest: [], additionalHistory: [], collector: null
};

test('identifies initial data and retains its original source timestamps', () => {
  const result = withInitialHistory(base);
  assert.equal(result.latest.local_ms, initial.latest.local_ms);
  assert.equal(result.latest.data_origin, 'initial');
  assert.ok(result.history.every(row => row.data_origin === 'initial'));
  assert.equal(result.collector, null);
});

test('database data takes precedence at shared hours and remains identifiable', () => {
  const row = {slot_ms: initial.history[0].slot_ms, rate: 123456};
  const direct = {...initial.additionalLatest[0], rate: 123456};
  const result = withInitialHistory({
    ...base, history: [row], latest: initial.latest, additionalLatest: [direct]
  });
  assert.equal(result.history.find(point => point.slot_ms === row.slot_ms).rate, 123456);
  assert.equal(result.history.find(point => point.slot_ms === row.slot_ms).data_origin, 'database');
  assert.equal(result.additionalLatest.find(point => point.series === direct.series).data_origin, 'database');
  assert.equal(result.latest.data_origin, 'database');
});

test('expired initial history leaves the chosen chart window without shifting dates', () => {
  const result = withInitialHistory({...base, now: initial.now + 2 * 86400000});
  assert.equal(result.history.length, 0);
  assert.equal(result.additionalHistory.length, 0);
  assert.equal(result.latest.collected_ms, initial.latest.collected_ms);
});

test('initial closing rates become flat candles', () => {
  const result = withInitialHistory(base);
  const point = result.history[0];
  assert.equal(point.open_rate, point.rate);
  assert.equal(point.high_rate, point.rate);
  assert.equal(point.low_rate, point.rate);
});
