import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import childProcess from 'node:child_process';
import http from 'node:http';
import {syncBuiltinESMExports} from 'node:module';

test('SQLite history, half-hour collection, retries, manual fallback and API ranges', async () => {
  const database = new DatabaseSync(':memory:');
  const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
  database.exec(schema.replace("'usdt_direct','eth_implied','btc_implied'", "'usdt_direct','eth_implied'"));
  database.exec("INSERT INTO additional_rates VALUES(1,'eth_implied',1,1,1,600000000,2000,300000)");
  const migration = readFileSync(new URL('../migrations/0002_btc.sql', import.meta.url), 'utf8');
  database.exec(migration);
  database.exec(migration);
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM additional_rates').get().count, 1);
  database.exec('DELETE FROM additional_rates');

  const originalExecute = childProcess.execFileSync;
  const originalServer = http.createServer;
  const originalFetch = globalThis.fetch;
  const now = Date.now();
  const hour = 1800000;
  const slot = Math.floor(now / hour) * hour;
  let handler;
  let queryOptions;
  childProcess.execFileSync = (_file, args, options) => {
    assert.ok(args.includes('-bail'));
    queryOptions = options;
    const statement = options.input;
    if (statement.trim().startsWith('SELECT')) {
      return JSON.stringify(database.prepare(statement).all());
    }
    database.exec(statement);
    return '';
  };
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
    const insert = database.prepare("INSERT INTO samples VALUES(?,?,?,?,?,?,?,'wallex')");
    for (const [timestamp, rate] of [
      [slot - 300000, 300100], [slot - 600000, 300000],
      [slot - 3 * 86400000, 299000], [slot - 40 * 86400000, 298000]
    ]) {
      insert.run(timestamp, timestamp, timestamp, timestamp, 1200000000, 4000, rate);
      database.prepare("INSERT INTO additional_rates VALUES(?,'btc_implied',?,?,?,?,?,?)")
        .run(timestamp, timestamp, timestamp, timestamp, 18000000000, 60000, rate);
    }

    await import('../server.mjs');
    for (const [range, count] of [['day', 1], ['week', 2], ['month', 2], ['year', 3]]) {
      const result = await request(range);
      assert.equal(result.status, 200);
      const rows = result.data.history.filter(row => row.data_origin === 'database');
      assert.equal(rows.length, count);
      assert.equal(rows.at(-1).rate, 300100);
    }
    assert.equal((await request('invalid')).status, 400);
    assert.equal((await request('day', 'POST')).status, 405);

    // Three hourly series over a full year exceed the default subprocess buffer.
    const largeRows = Array.from({length: 8760 * 3}, (_, index) => ({
      slot_ms: now - index * hour,
      series: 'btc_implied',
      rate: 300000.123456789
    }));
    assert.ok(Buffer.byteLength(JSON.stringify(largeRows)) > 1024 * 1024);
    assert.ok(queryOptions.maxBuffer > Buffer.byteLength(JSON.stringify(largeRows)));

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
    assert.ok(oldDirect.collected_ms - oldDirect.local_ms > 11 * 3600000);
    assert.equal(oldDirect.rate, 300000);
    assert.equal(oldGold.rate, 300000);

  } finally {
    childProcess.execFileSync = originalExecute;
    http.createServer = originalServer;
    globalThis.fetch = originalFetch;
    syncBuiltinESMExports();
    database.close();
  }
});

