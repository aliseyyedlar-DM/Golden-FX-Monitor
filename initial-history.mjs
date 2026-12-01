import { readFile } from 'node:fs/promises';

const initial = JSON.parse(await readFile(
  new URL('./data/default-history.json', import.meta.url), 'utf8'
));
const INTERVAL = 1800000;

export function withInitialHistory(data) {
  const {historicalHistory = [], ...currentData} = data;
  const start = data.now - data.duration;
  function mergeHistory(initialRows, historicalRows, currentRows, additional) {
    const rows = new Map();
    for (const row of [
      ...initialRows.map(row => ({...row, data_origin: 'initial'})),
      ...historicalRows.map(row => ({...row, data_origin: 'historical_candle'})),
      ...currentRows.map(row => ({...row, data_origin: 'database'}))
    ]) {
      const slot = Math.floor(row.slot_ms / INTERVAL) * INTERVAL;
      if (slot < start || slot > data.now) continue;
      const key = additional ? slot + ':' + row.series : slot;
      rows.set(key, { ...row, slot_ms: slot });
    }
    return [...rows.values()].sort((a, b) =>
      a.slot_ms - b.slot_ms || (a.series ?? '').localeCompare(b.series ?? '')
    );
  }
  const latestBySeries = new Map();
  for (const row of [
    ...initial.additionalLatest.map(row => ({...row, data_origin: 'initial'})),
    ...data.additionalLatest.map(row => ({...row, data_origin: 'database'}))
  ]) {
    latestBySeries.set(row.series, row);
  }
  // Initial data stores only closing rates, so each point is a flat candle.
  const flat = row => ({...row, open_rate: row.rate, high_rate: row.rate, low_rate: row.rate});
  const initialGold = [
    ...initial.history.map(flat),
    flat({slot_ms: initial.latest.slot_ms, rate: initial.latest.rate})
  ];
  const initialAdditional = [
    ...initial.additionalHistory.map(flat),
    ...initial.additionalLatest.map(row => flat({
      slot_ms: row.slot_ms, series: row.series, rate: row.rate
    }))
  ];
  return {
    ...currentData,
    latest: data.latest ? {...data.latest, data_origin: 'database'} : {...initial.latest, data_origin: 'initial'},
    history: mergeHistory(initialGold, historicalHistory.filter(row => row.series === 'gold'), data.history, false),
    additionalHistory: mergeHistory(initialAdditional, historicalHistory.filter(row => row.series !== 'gold'), data.additionalHistory, true),
    additionalLatest: [...latestBySeries.values()],
    initial_data_exported_at: initial.exported_at
  };
}

