import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import http from 'node:http';
import {syncBuiltinESMExports} from 'node:module';

const dir = mkdtempSync(join(tmpdir(), 'gold-fx-test-'));
process.env.GOLD_FX_DB = join(dir, 'history.db');

test('SQLite history, half-hour collection, retries, manual fallback and API ranges', async () => {
  // Opening the production DB module creates and migrates the file through the same code path as the services.
  await import('../db.mjs');
  const database = new DatabaseSync(process.env.GOLD_FX_DB);
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM additional_rates').get().count, 0);

  const originalServer = http.createServer;
  const originalFetch = globalThis.fetch;
  const now = Date.now();
  const hour = 1800000;
  const slot = Math.floor(now / hour) * hour;
  let handler;
  http.createServer = callback => {
    handler = callback;
    return {listen() {}};
  };
  syncBuiltinESMExports();

  async function request(range, method = 'GET') {
    const response = {
      setHeader() {},
      writeHead(status) { this.status = status; },
      end(body) { this.body = body; }
    };
    await handler({method, url: '/api/dashboard?range=' + range}, response);
    return {status: response.status, data: response.body ? JSON.parse(response.body) : null};
  }

  try {
    const insert = database.prepare(
      "INSERT INTO samples (slot_ms, collected_ms, local_ms, global_ms, local_irt, global_usdt, rate, local_source) VALUES(?,?,?,?,?,?,?,'wallex')"
    );
    for (const [timestamp, rate] of [
      [slot - 300000, 300100], [slot - 600000, 300000],
      [slot - 3 * 86400000, 299000], [slot - 40 * 86400000, 298000]
    ]) {
      insert.run(timestamp, timestamp, timestamp, timestamp, 1200000000, 4000, rate);
      database.prepare(`INSERT INTO additional_rates (slot_ms, series, collected_ms, local_ms, global_ms, local_price, global_price, rate)
        VALUES(?,'btc_implied',?,?,?,?,?,?)`)
        .run(timestamp, timestamp, timestamp, timestamp, 18000000000, 60000, rate);
    }

    await import('../server.mjs');
    // Expected candle counts: distinct buckets of the stored samples that overlap each range.
    const day = 86400000;
    const ranges = {
      day: {window: day, candle: 1800000},
      week: {window: 7 * day, candle: 7200000},
      month: {window: 30 * day, candle: 43200000},
      year: {window: 52 * 7 * day, candle: 7 * day}
    };
    const stored = [slot - 300000, slot - 600000, slot - 3 * day, slot - 40 * day];
    for (const [range, {window, candle}] of Object.entries(ranges)) {
      const result = await request(range);
      assert.equal(result.status, 200);
      const rows = result.data.history.filter(row => row.data_origin === 'database');
      const buckets = new Set(stored
        .map(time => Math.floor(time / candle) * candle)
        .filter(bucket => bucket + candle > now - window && bucket <= now));
      assert.equal(rows.length, buckets.size, range);
      assert.equal(rows.at(-1).rate, 300100);
      assert.equal(result.data.candle_ms, candle);
    }
    assert.equal((await request('invalid')).status, 400);
    assert.equal((await request('day', 'POST')).status, 405);

    let localGoldFails = false;
    let oldTrade = false;
    globalThis.fetch = async url => {
      const symbol = new URL(url).searchParams.get('symbol');
      if (localGoldFails && symbol === 'XAUTTMN') throw new Error('local source unavailable');
      const prices = {
        XAUTUSDT: '4000', XAUTTMN: '1200000000', USDTTMN: '300000',
        ETHTMN: '600000000', ETHUSDT: '2000', BTCTMN: '18000000000', BTCUSDT: '60000'
      };
      const observed = oldTrade && symbol.endsWith('TMN') ? Date.now() - 12 * 3600000 : Date.now() - 1000;
      return {
        ok: true,
        json: async () => symbol.endsWith('TMN') ?
          {success: true, result: {latestTrades: [{
            symbol, price: prices[symbol], timestamp: new Date(observed).toISOString()
          }]}} :
          [{price: prices[symbol], time: observed}]
      };
    };

    await import('../collect.mjs?first');
    await import('../collect.mjs?retry');
    assert.equal(database.prepare('SELECT COUNT(*) AS count FROM samples WHERE slot_ms=?').get(slot).count, 1);
    const fresh = database.prepare('SELECT * FROM samples WHERE slot_ms=?').get(slot);
    assert.ok(fresh.skew_ms < 60000);
    assert.equal(database.prepare("SELECT rate FROM additional_rates WHERE slot_ms=? AND series='btc_implied'").get(slot).rate, 300000);

    database.prepare('DELETE FROM samples WHERE slot_ms=?').run(slot);
    database.prepare("INSERT INTO manual_quotes VALUES(?,12000000000,'IRR')").run(Date.now());
    localGoldFails = true;
    await import('../collect.mjs?fallback');
    const manual = database.prepare('SELECT * FROM samples WHERE slot_ms=?').get(slot);
    assert.equal(manual.local_source, 'manual');
    assert.equal(manual.rate, 300000);

    database.prepare('DELETE FROM samples WHERE slot_ms=?').run(slot);
    database.prepare('DELETE FROM additional_rates WHERE slot_ms=?').run(slot);
    localGoldFails = false;
    oldTrade = true;
    await import('../collect.mjs?old-trades');
    const oldGold = database.prepare('SELECT * FROM samples WHERE slot_ms=?').get(slot);
    const oldDirect = database.prepare("SELECT * FROM additional_rates WHERE slot_ms=? AND series='usdt_direct'").get(slot);
    assert.ok(oldGold.collected_ms - oldGold.local_ms > 11 * 3600000);
    assert.ok(oldGold.skew_ms > 11 * 3600000);
    assert.ok(oldDirect.collected_ms - oldDirect.local_ms > 11 * 3600000);
    assert.equal(oldDirect.rate, 300000);
    assert.equal(oldGold.rate, 300000);
  } finally {
    http.createServer = originalServer;
    globalThis.fetch = originalFetch;
    syncBuiltinESMExports();
    database.close();
    rmSync(dir, {recursive: true, force: true});
  }
});
