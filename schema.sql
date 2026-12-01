PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS samples (
 slot_ms INTEGER PRIMARY KEY, collected_ms INTEGER NOT NULL,
 local_ms INTEGER NOT NULL, global_ms INTEGER NOT NULL,
 local_irt REAL NOT NULL CHECK(local_irt>0),
 global_usdt REAL NOT NULL CHECK(global_usdt>0),
 rate REAL NOT NULL CHECK(rate>0),
 local_source TEXT NOT NULL CHECK(local_source IN ('wallex','manual'))
);
CREATE TABLE IF NOT EXISTS collector_status (
 id INTEGER PRIMARY KEY CHECK(id=1), slot_ms INTEGER NOT NULL,
 attempted_ms INTEGER NOT NULL, status TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS manual_quotes (
 observed_ms INTEGER PRIMARY KEY, price REAL NOT NULL CHECK(price>0),
 unit TEXT NOT NULL CHECK(unit IN ('IRT','IRR'))
);
CREATE TABLE IF NOT EXISTS additional_rates (
 slot_ms INTEGER NOT NULL,
 series TEXT NOT NULL CHECK(series IN ('usdt_direct','eth_implied','btc_implied')),
 collected_ms INTEGER NOT NULL, local_ms INTEGER NOT NULL, global_ms INTEGER,
 local_price REAL NOT NULL CHECK(local_price>0),
 global_price REAL CHECK(global_price>0), rate REAL NOT NULL CHECK(rate>0),
 PRIMARY KEY(slot_ms,series)
);


CREATE TABLE IF NOT EXISTS historical_rates (
  slot_ms INTEGER NOT NULL,
  series TEXT NOT NULL CHECK(series IN ('gold','usdt_direct','eth_implied','btc_implied')),
  local_close REAL NOT NULL CHECK(local_close > 0),
  global_close REAL CHECK(global_close > 0),
  rate REAL NOT NULL CHECK(rate > 0),
  imported_ms INTEGER NOT NULL,
  PRIMARY KEY(slot_ms,series)
);
