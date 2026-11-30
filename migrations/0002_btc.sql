BEGIN IMMEDIATE;
CREATE TABLE additional_rates_updated (
 slot_ms INTEGER NOT NULL,
 series TEXT NOT NULL CHECK(series IN ('usdt_direct','eth_implied','btc_implied')),
 collected_ms INTEGER NOT NULL, local_ms INTEGER NOT NULL, global_ms INTEGER,
 local_price REAL NOT NULL CHECK(local_price>0),
 global_price REAL CHECK(global_price>0), rate REAL NOT NULL CHECK(rate>0),
 PRIMARY KEY(slot_ms,series)
);
INSERT INTO additional_rates_updated
 SELECT slot_ms,series,collected_ms,local_ms,global_ms,local_price,global_price,rate
 FROM additional_rates;
DROP TABLE additional_rates;
ALTER TABLE additional_rates_updated RENAME TO additional_rates;
COMMIT;
