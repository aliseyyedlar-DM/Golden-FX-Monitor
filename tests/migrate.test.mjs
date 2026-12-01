import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {migrate} from '../migrate.mjs';

test('migrations apply once and add the sample skew column', () => {
  const db = new DatabaseSync(':memory:');
  migrate(db);
  migrate(db);
  const applied = db.prepare('SELECT name FROM schema_migrations ORDER BY name').all().map(row => row.name);
  assert.deepEqual(applied, ['0002_btc.sql', '0003_historical.sql', '0004_sample_skew.sql', '0005_candles.sql']);
  const columns = db.prepare('PRAGMA table_info(samples)').all().map(row => row.name);
  assert.ok(columns.includes('skew_ms'));
  assert.ok(db.prepare('PRAGMA table_info(historical_rates)').all().some(row => row.name === 'open_rate'));
  db.close();
});
