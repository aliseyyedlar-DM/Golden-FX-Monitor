const ORIGIN_PRIORITY = ['database', 'historical_candle', 'initial'];

// Groups 30-minute candles into larger candles aligned to multiples of `size` (UTC).
// Buckets that end at or before `start` are dropped. With byKey, buckets are kept separate per series.
export function bucketCandles(rows, size, start, byKey = false) {
  const groups = new Map();
  for (const row of [...rows].sort((a, b) => a.slot_ms - b.slot_ms)) {
    const bucket = Math.floor(row.slot_ms / size) * size;
    if (bucket + size <= start) continue;
    const key = (byKey ? row.series : '') + '|' + bucket;
    const group = groups.get(key);
    if (!group) {
      groups.set(key, {
        series: row.series, slot_ms: bucket,
        open_rate: row.open_rate, high_rate: row.high_rate, low_rate: row.low_rate, rate: row.rate,
        origins: [row.data_origin]
      });
    } else {
      group.high_rate = Math.max(group.high_rate, row.high_rate);
      group.low_rate = Math.min(group.low_rate, row.low_rate);
      group.rate = row.rate;
      group.origins.push(row.data_origin);
    }
  }
  return [...groups.values()].map(group => {
    const origin = ORIGIN_PRIORITY.find(name => group.origins.includes(name)) ?? group.origins[0];
    const candle = {
      slot_ms: group.slot_ms, open_rate: group.open_rate, high_rate: group.high_rate,
      low_rate: group.low_rate, rate: group.rate, data_origin: origin
    };
    if (byKey) candle.series = group.series;
    return candle;
  }).sort((a, b) => a.slot_ms - b.slot_ms || (a.series ?? '').localeCompare(b.series ?? ''));
}
