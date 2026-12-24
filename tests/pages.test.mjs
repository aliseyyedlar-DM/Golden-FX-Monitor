import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {
  emptyStore, validateStore, applyObservation, addReconstructed, compact, missingSlots, buildDashboard, SLOT, DAY
} from '../pages/store.mjs';
import {refresh, loadPrevious} from '../pages/refresh.mjs';

const seedPath = new URL('../pages/seed-store.json', import.meta.url);
const seed = async () => validateStore(JSON.parse(await readFile(seedPath, 'utf8')));
const NOW = Date.UTC(2026, 11, 12, 9, 7, 0);
const SLOT_NOW = Math.floor(NOW / SLOT) * SLOT;

test('observed slots widen, reconstructed slots are replaced by observations', () => {
  const store = emptyStore();
  addReconstructed(store, [{series: 'gold', slot_ms: SLOT_NOW, open_rate: 1, high_rate: 9, low_rate: 1, rate: 5}]);
  applyObservation(store, 'gold', SLOT_NOW, 100);
  applyObservation(store, 'gold', SLOT_NOW, 120);
  applyObservation(store, 'gold', SLOT_NOW, 90);
  assert.deepEqual(store.rows, [['gold', SLOT_NOW, 100, 120, 90, 90, 1, 0]]);
  assert.equal(addReconstructed(store, [{series: 'gold', slot_ms: SLOT_NOW, open_rate: 1, high_rate: 1, low_rate: 1, rate: 1}]), 0);
  assert.throws(() => applyObservation(store, 'gold', SLOT_NOW, NaN));
});

test('compaction keeps totals, is idempotent and bounds retention', () => {
  const store = emptyStore();
  const old = Math.floor((NOW - 60 * DAY) / DAY) * DAY;
  for (let i = 0; i < 4; i++) applyObservation(store, 'gold', old + i * SLOT, 10 + i);
  applyObservation(store, 'gold', SLOT_NOW, 50);
  applyObservation(store, 'gold', NOW - 500 * DAY, 7);
  compact(store, NOW);
  const once = JSON.stringify(store.rows);
  compact(store, NOW);
  assert.equal(JSON.stringify(store.rows), once);
  assert.deepEqual(store.rows, [['gold', old, 10, 13, 10, 13, 4, 0], ['gold', SLOT_NOW, 50, 50, 50, 50, 1, 0]]);
});

test('missingSlots lists only complete slots inside the lookback', () => {
  const store = emptyStore();
  applyObservation(store, 'gold', SLOT_NOW - 3 * SLOT, 1);
  applyObservation(store, 'gold', SLOT_NOW - SLOT, 1);
  const missing = missingSlots(store, NOW, 10 * SLOT);
  assert.deepEqual(missing.gold, [SLOT_NOW - 2 * SLOT]);
  assert.ok(!missing.gold.includes(SLOT_NOW));
});

test('bootstrap seed is valid and reproduces all four ranges with numeric values', async () => {
  const store = await seed();
  for (const range of ['day', 'week', 'month', 'year']) {
    const data = buildDashboard(store, range, store.updated_ms);
    assert.ok(data.history.length > 10, range);
    for (const p of [...data.history, ...data.additionalHistory]) {
      for (const key of ['open_rate', 'high_rate', 'low_rate', 'rate']) assert.equal(typeof p[key], 'number');
      assert.ok(p.low_rate <= Math.min(p.open_rate, p.rate) && p.high_rate >= Math.max(p.open_rate, p.rate));
    }
  }
});

const wallex = (symbol, price, ms) => ({success: true, result: {latestTrades: [{symbol, price: String(price), timestamp: new Date(ms).toISOString()}]}});
function fakeJson({fail = () => false, drop = []} = {}) {
  return async url => {
    if (fail(url)) throw new Error('blocked');
    if (url.includes('/udf/history')) return {s: 'no_data'};
    if (url.includes('/klines')) return [];
    if (url.includes('wallex.ir/v1/trades')) {
      const symbol = new URL(url).searchParams.get('symbol');
      const prices = {XAUTTMN: 1_100_000_000, USDTTMN: 300_000, ETHTMN: 430_000_000, BTCTMN: 14_000_000_000};
      return wallex(symbol, prices[symbol], NOW - 20_000);
    }
    const symbol = new URL(url).searchParams.get('symbol');
    const prices = {XAUTUSDT: 3700, ETHUSDT: 1460, BTCUSDT: 47500};
    return [{price: String(prices[symbol]), time: NOW - 10_000}];
  };
}

test('refresh writes observed rows, keeps last good values and reports partial failures', async () => {
  const store = await seed();
  const before = store.rows.length;
  await refresh(store, {now: NOW, fetchJson: fakeJson()});
  assert.equal(store.refresh.status, 'ok');
  assert.equal(store.refresh.schedule_minutes, 5);
  assert.ok(store.rows.some(r => r[0] === 'gold' && r[1] === SLOT_NOW && r[6] === 1));
  assert.ok(store.rows.length >= before);
  const goldRate = store.latest.gold.rate;
  await refresh(store, {now: NOW + 15 * 60_000, fetchJson: fakeJson({fail: url => url.includes('ETH')})});
  assert.equal(store.refresh.status, 'partial');
  assert.equal(store.refresh.series.eth_implied, 'failed');
  assert.ok(store.latest.eth_implied.collected_ms === NOW, 'last good eth quote is kept');
  assert.ok(store.latest.gold.rate > 0 && goldRate > 0);
  const day = buildDashboard(store, 'day', store.updated_ms);
  assert.equal(day.refresh.status, 'partial');
  assert.equal(day.latest.slot_ms, SLOT_NOW);
});

test('refresh throws and leaves the store untouched when no source answers', async () => {
  const store = await seed();
  const snapshot = JSON.stringify(store);
  await assert.rejects(refresh(store, {now: NOW, fetchJson: fakeJson({fail: () => true})}), /no source answered/);
  assert.equal(JSON.stringify(store), snapshot);
});

test('previous store: only a 404 may bootstrap from the seed', async () => {
  const seedPathText = new URL('../pages/seed-store.json', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  const reply = (status, body) => async () => ({status, ok: status < 300, json: async () => body});
  assert.equal((await loadPrevious({url: 'https://x.test/s.json', seedPath: seedPathText}, reply(404))).from, 'seed');
  await assert.rejects(loadPrevious({url: 'https://x.test/s.json', seedPath: seedPathText}, reply(503)), /HTTP 503/);
  await assert.rejects(loadPrevious({url: 'https://x.test/s.json', seedPath: seedPathText}, async () => { throw new Error('net'); }), /unreachable/);
  await assert.rejects(loadPrevious({url: 'https://x.test/s.json', seedPath: seedPathText}, reply(200, {version: 1, rows: [['bad']]})), /invalid/);
  await assert.rejects(loadPrevious({url: 'https://x.test/s.json', seedPath: seedPathText, allowSeed: false}, reply(404)), /refusing to reset/);
  assert.equal((await loadPrevious({url: 'https://x.test/s.json', seedPath: seedPathText}, reply(200, emptyStore()))).from, 'deployed');
});

test('404 after earlier deployment can restore a nonempty validated artifact without resetting history', async () => {
  const prior = emptyStore();
  applyObservation(prior, 'gold', SLOT_NOW, 100);
  prior.updated_ms = NOW;
  const reply = (status, body) => async () => ({status, ok: status < 300, json: async () => body});
  let calls = 0;
  const options = {url: 'https://x.test/s.json', allowSeed: false, recoverPrevious: async () => { calls++; return prior; }};
  const recovered = await loadPrevious(options, reply(404));
  assert.equal(recovered.from, 'previous successful artifact');
  assert.deepEqual(recovered.store, prior);
  assert.equal(calls, 1);
  assert.equal((await loadPrevious(options, reply(200, prior))).from, 'deployed');
  assert.equal(calls, 1);
  await assert.rejects(loadPrevious(options, reply(503)), /HTTP 503/);
  assert.equal(calls, 1);
  await assert.rejects(loadPrevious({...options, recoverPrevious: async () => emptyStore()}, reply(404)), /refusing to reset history/);
  await assert.rejects(loadPrevious({...options, recoverPrevious: async () => { throw new Error('expired'); }}, reply(404)), /refusing to reset history/);
});

test('missed slots are reconstructed from 1-minute candles and marked as reconstructed', async () => {
  const {reconstructMissing} = await import('../pages/sources.mjs');
  const store = emptyStore();
  for (const series of ['gold', 'usdt_direct', 'eth_implied', 'btc_implied']) {
    applyObservation(store, series, SLOT_NOW - 3 * SLOT, 100);
    applyObservation(store, series, SLOT_NOW - SLOT, 100);
  }
  const gapStart = SLOT_NOW - 2 * SLOT;
  const minutes = Array.from({length: 30}, (_, i) => gapStart + i * 60_000);
  const getJson = async url => {
    if (url.includes('/udf/history')) {
      return {s: 'ok', t: minutes.map(m => m / 1000), o: minutes.map(() => '200'), h: minutes.map(() => '210'),
        l: minutes.map(() => '190'), c: minutes.map(() => '205')};
    }
    return minutes.map(m => [m, '2', '2.1', '1.9', '2.05', '0', m + 59_999]);
  };
  const candles = await reconstructMissing(store, getJson, NOW);
  assert.equal(candles.length, 4);
  assert.ok(candles.every(c => c.slot_ms === gapStart));
  const gold = candles.find(c => c.series === 'gold');
  assert.equal(gold.open_rate, 100);
  assert.equal(addReconstructed(store, candles), 4);
  const rows = store.rows.filter(r => r[1] === gapStart);
  assert.ok(rows.every(r => r[6] === 0 && r[7] === 1));
  assert.equal(buildDashboard(store, 'day', NOW).history.find(p => p.slot_ms === gapStart).data_origin, 'historical_candle');
});
