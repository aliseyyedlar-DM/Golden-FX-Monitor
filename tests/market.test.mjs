import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WINDOW, positiveDecimal, utcTime, validateQuote,
  parseBinance, parseWallex, calculate
} from '../market.mjs';

const now = Date.parse('2026-11-30T10:00:00Z');
const globalQuote = {price: '4000', time: now, unit: 'USDT'};

test('normalizes toman and rial exactly once before calculation', () => {
  assert.equal(calculate({price: '1200000000', time: now, unit: 'IRT'}, globalQuote, now).rate, 300000);
  assert.equal(calculate({price: '12000000000', time: now, unit: 'IRR'}, globalQuote, now).rate, 300000);
});

test('rejects invalid prices and unsupported units', () => {
  for (const value of [0, -1, NaN, Infinity, '', '4e3', '1,000', null, true]) {
    assert.throws(() => positiveDecimal(value));
  }
  assert.throws(() => calculate({price: 100, time: now, unit: 'USD'}, globalQuote, now));
});

test('rejects expired, future and seconds-based timestamps', () => {
  for (const time of [now - WINDOW - 1, now + 1, now / 1000]) {
    assert.throws(() => validateQuote({price: 100, time, unit: 'IRT'}, ['IRT'], now));
  }
  assert.equal(validateQuote({price: 100, time: now - WINDOW, unit: 'IRT'}, ['IRT'], now).price, 100);
  assert.throws(() => utcTime('2026-02-30T10:00:00Z'));
  assert.throws(() => utcTime('2026-11-30T10:00:00'));
});

test('checks the exact local symbol and market response format', () => {
  const payload = {success: true, result: {latestTrades: [{
    symbol: 'XAUTTMN', price: '1200000000', timestamp: new Date(now).toISOString()
  }]}};
  assert.equal(parseWallex(payload, now).unit, 'IRT');
  payload.result.latestTrades[0].symbol = 'PAXGTMN';
  assert.throws(() => parseWallex(payload, now));
  assert.throws(() => parseBinance({price: '4000'}, now));
  assert.equal(parseBinance([{price: '4000', time: now}], now).price, 4000);
});


test('last-trade mode accepts old quotes while retaining units and original timestamps', () => {
  const options = {allowStale: true};
  const oldTime = now - 12 * 3600000;
  const local = {price: '1200000000', time: oldTime, unit: 'IRT'};
  assert.equal(validateQuote(local, ['IRT'], now, options).time, oldTime);
  assert.equal(calculate(local, globalQuote, now, options).rate, 300000);
  assert.equal(parseBinance([{price: '4000', time: oldTime}], now, options).time, oldTime);
  assert.throws(() => validateQuote({...local, time: now + 1}, ['IRT'], now, options));
  assert.throws(() => validateQuote({...local, unit: 'USD'}, ['IRT'], now, options));
  assert.throws(() => validateQuote({...local, price: 'NaN'}, ['IRT'], now, options));
});
