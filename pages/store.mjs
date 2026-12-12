// Pure data logic for the GitHub Pages deployment: a bounded history store and the dashboard JSON built from it.
// Row layout: [series, slot_ms, open, high, low, close, observed_slots, reconstructed_slots].
// A 30-minute row has one of the two counts set to 1; rows older than COMPACT_AFTER_DAYS are merged into UTC-day rows.
export const SERIES = ['gold', 'usdt_direct', 'eth_implied', 'btc_implied'];
export const EXTRA_SERIES = SERIES.slice(1);
export const SLOT = 1_800_000;
export const DAY = 86_400_000;
export const COMPACT_AFTER_DAYS = 45;
export const RETAIN_DAYS = 400;
export const RANGES = {
  day: {duration: DAY, candle: SLOT},
  week: {duration: 7 * DAY, candle: 2 * 3_600_000},
  month: {duration: 30 * DAY, candle: 12 * 3_600_000},
  year: {duration: 52 * 7 * DAY, candle: 7 * DAY}
};

const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;

export function emptyStore() {
  return {version: 1, updated_ms: 0, rows: [], latest: {}, collector: null, recovery: null, initial_data_exported_at: null};
}

export function validateStore(store) {
  if (!store || store.version !== 1 || !Array.isArray(store.rows)) throw new Error('invalid store');
  for (const row of store.rows) {
    const [series, slot, open, high, low, close, observed, reconstructed] = row ?? [];
    if (!SERIES.includes(series) || !Number.isSafeInteger(slot) || slot <= 0 ||
        ![open, high, low, close].every(positive) || high < low ||
        !Number.isInteger(observed) || !Number.isInteger(reconstructed) || observed < 0 || reconstructed < 0 ||
        observed + reconstructed < 1) throw new Error('invalid store row');
  }
  return store;
}

const keyOf = (series, slot) => series + ':' + slot;
function index(store) {
  return new Map(store.rows.map(row => [keyOf(row[0], row[1]), row]));
}
function sortRows(rows) {
  rows.sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
}

// Records one observed rate in its 30-minute slot. An observed slot is widened; a reconstructed one is replaced.
export function applyObservation(store, series, slot, rate) {
  if (!positive(rate)) throw new Error('invalid rate');
  const rows = index(store);
  const row = rows.get(keyOf(series, slot));
  if (row && row[6] > 0) {
    row[3] = Math.max(row[3], rate);
    row[4] = Math.min(row[4], rate);
    row[5] = rate;
    return row;
  }
  const fresh = [series, slot, rate, rate, rate, rate, 1, 0];
  if (row) store.rows[store.rows.indexOf(row)] = fresh;
  else {
    store.rows.push(fresh);
    sortRows(store.rows);
  }
  return fresh;
}

// Adds reconstructed 30-minute candles only where no row exists; returns how many were added.
export function addReconstructed(store, candles) {
  const rows = index(store);
  let added = 0;
  for (const c of candles) {
    if (rows.has(keyOf(c.series, c.slot_ms))) continue;
    store.rows.push([c.series, c.slot_ms, c.open_rate, c.high_rate, c.low_rate, c.rate, 0, 1]);
    added++;
  }
  if (added) sortRows(store.rows);
  return added;
}

// Missing complete 30-minute slots per series within the lookback window.
export function missingSlots(store, now, lookbackMs) {
  const end = Math.floor(now / SLOT) * SLOT;
  const first = Math.max(end - lookbackMs, store.rows.length ? Math.min(...store.rows.map(r => r[1])) : end);
  const rows = index(store);
  const missing = {};
  for (const series of SERIES) {
    for (let slot = Math.ceil(first / SLOT) * SLOT; slot < end; slot += SLOT) {
      if (!rows.has(keyOf(series, slot))) (missing[series] ??= []).push(slot);
    }
  }
  return missing;
}

// Merges 30-minute rows older than the cutoff into UTC-day rows and drops rows past the retention limit.
export function compact(store, now) {
  const cutoff = Math.floor((now - COMPACT_AFTER_DAYS * DAY) / DAY) * DAY;
  const drop = now - RETAIN_DAYS * DAY;
  const keep = [];
  const days = new Map();
  for (const row of [...store.rows].sort((a, b) => a[1] - b[1])) {
    if (row[1] < drop) continue;
    if (row[1] >= cutoff) { keep.push(row); continue; }
    const key = keyOf(row[0], Math.floor(row[1] / DAY) * DAY);
    const day = days.get(key);
    if (!day) days.set(key, [row[0], Math.floor(row[1] / DAY) * DAY, row[2], row[3], row[4], row[5], row[6], row[7]]);
    else {
      day[3] = Math.max(day[3], row[3]);
      day[4] = Math.min(day[4], row[4]);
      day[5] = row[5];
      day[6] += row[6];
      day[7] += row[7];
    }
  }
  store.rows = [...days.values(), ...keep];
  sortRows(store.rows);
  return store;
}

function aggregate(rows, series, candle, start, end) {
  const buckets = new Map();
  for (const row of rows) {
    if (row[0] !== series || row[1] < start || row[1] > end) continue;
    const slot = Math.floor(row[1] / candle) * candle;
    const bucket = buckets.get(slot);
    if (!bucket) buckets.set(slot, {slot_ms: slot, open_rate: row[2], high_rate: row[3], low_rate: row[4], rate: row[5], obs: row[6], rec: row[7]});
    else {
      bucket.high_rate = Math.max(bucket.high_rate, row[3]);
      bucket.low_rate = Math.min(bucket.low_rate, row[4]);
      bucket.rate = row[5];
      bucket.obs += row[6];
      bucket.rec += row[7];
    }
  }
  return [...buckets.values()].map(b => ({
    slot_ms: b.slot_ms, open_rate: b.open_rate, high_rate: b.high_rate, low_rate: b.low_rate, rate: b.rate,
    data_origin: b.rec ? 'historical_candle' : 'database', observed_slots: b.obs, reconstructed_slots: b.rec
  }));
}

export function buildDashboard(store, range, now) {
  const {duration, candle} = RANGES[range];
  const start = now - duration;
  const rows = [...store.rows].sort((a, b) => a[1] - b[1]);
  const withCandle = (quote, series) => {
    if (!quote) return null;
    const row = store.rows.find(r => r[0] === series && r[1] === quote.slot_ms);
    return {...quote, series: series === 'gold' ? undefined : series,
      open_rate: row?.[2] ?? quote.rate, high_rate: row?.[3] ?? quote.rate, low_rate: row?.[4] ?? quote.rate,
      data_origin: 'database'};
  };
  const history = aggregate(rows, 'gold', candle, start, now);
  const additionalHistory = [];
  for (const series of EXTRA_SERIES) for (const p of aggregate(rows, series, candle, start, now)) additionalHistory.push({...p, series});
  additionalHistory.sort((a, b) => a.slot_ms - b.slot_ms || a.series.localeCompare(b.series));
  return {
    now, range, duration,
    latest: withCandle(store.latest.gold, 'gold'),
    collector: store.collector ? {attempted_ms: store.collector.attempted_ms, status: store.collector.status} : null,
    additionalLatest: EXTRA_SERIES.map(series => withCandle(store.latest[series], series)).filter(Boolean),
    initial_data_exported_at: store.initial_data_exported_at,
    candle_ms: candle,
    history, additionalHistory,
    recovery: store.recovery,
    refresh: store.refresh ?? null
  };
}
