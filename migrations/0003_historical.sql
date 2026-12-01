CREATE TABLE IF NOT EXISTS historical_rates (
  slot_ms INTEGER NOT NULL,
  series TEXT NOT NULL CHECK(series IN ('gold','usdt_direct','eth_implied','btc_implied')),
  local_close REAL NOT NULL CHECK(local_close > 0),
  global_close REAL CHECK(global_close > 0),
  rate REAL NOT NULL CHECK(rate > 0),
  imported_ms INTEGER NOT NULL,
  PRIMARY KEY(slot_ms,series)
);
