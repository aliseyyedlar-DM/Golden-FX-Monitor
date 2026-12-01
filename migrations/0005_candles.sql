-- Open/high/low per 30-minute candle. `rate` stays the close. Existing rows become flat candles
-- (open = high = low = close) until the backfill re-imports the last 30 days with real candles.
ALTER TABLE samples ADD COLUMN open_rate REAL;
ALTER TABLE samples ADD COLUMN high_rate REAL;
ALTER TABLE samples ADD COLUMN low_rate REAL;
ALTER TABLE additional_rates ADD COLUMN open_rate REAL;
ALTER TABLE additional_rates ADD COLUMN high_rate REAL;
ALTER TABLE additional_rates ADD COLUMN low_rate REAL;
ALTER TABLE historical_rates ADD COLUMN open_rate REAL;
ALTER TABLE historical_rates ADD COLUMN high_rate REAL;
ALTER TABLE historical_rates ADD COLUMN low_rate REAL;
UPDATE samples SET open_rate = rate, high_rate = rate, low_rate = rate WHERE open_rate IS NULL;
UPDATE additional_rates SET open_rate = rate, high_rate = rate, low_rate = rate WHERE open_rate IS NULL;
UPDATE historical_rates SET open_rate = rate, high_rate = rate, low_rate = rate WHERE open_rate IS NULL;
