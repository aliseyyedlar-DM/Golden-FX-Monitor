import test from 'node:test';
import assert from 'node:assert/strict';
import {getJson} from '../http.mjs';

test('getJson retries transient failures and reports the last error', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  try {
    globalThis.fetch = async () => {
      calls++;
      if (calls < 3) return {ok: false, status: 503};
      return {ok: true, json: async () => ({ok: true})};
    };
    assert.deepEqual(await getJson('https://example.test/x', {attempts: 3, retryDelayMs: 1}), {ok: true});
    assert.equal(calls, 3);

    calls = 0;
    globalThis.fetch = async () => {
      calls++;
      throw new Error('down');
    };
    await assert.rejects(getJson('https://example.test/x', {attempts: 2, retryDelayMs: 1}), /down/);
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = original;
  }
});
