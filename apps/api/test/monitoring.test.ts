import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startApi, type TestApi } from './setup.ts';

let api: TestApi;
before(async () => {
  api = await startApi();
});
after(async () => api?.close());

test('the website and app can report an error without signing in; bad reports are refused', async () => {
  const ok = await api.call('POST', '/client-errors', {
    body: { source: 'web', message: 'TypeError: x is undefined', stack: 'at main.js:1:2', url: 'https://basma.app/reset-password?token=secret' },
  });
  assert.equal(ok.status, 204, ok.text);
  assert.equal((await api.call('POST', '/client-errors', { body: { source: 'server', message: 'x' } })).status, 400);
  assert.equal((await api.call('POST', '/client-errors', { body: { source: 'web', message: 'x'.repeat(501) } })).status, 400);
});

test('reports never carry query strings (reset links hold tokens)', async () => {
  const { stripQuery } = await import('../dist/monitoring/monitoring.js');
  assert.equal(stripQuery('https://basma.app/reset-password?token=abc#x'), 'https://basma.app/reset-password');
});
