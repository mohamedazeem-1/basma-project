import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { pg, resetDatabase, startApi, type TestApi } from './setup.ts';

const { TERMS_VERSION } = await import('../dist/auth/auth.service.js');

let api: TestApi;
const body = { companyName: 'Terms Co', ownerName: 'Owner', email: 'owner@terms.test', password: 'correct-horse-battery' };

before(async () => {
  await resetDatabase();
  api = await startApi();
});
after(async () => api?.close());

describe('sign-up consent', () => {
  test('a company cannot sign up without accepting the terms', async () => {
    for (const extra of [{}, { acceptTerms: false }, { acceptTerms: 'yes' }]) {
      const r = await api.call('POST', '/auth/register', { body: { ...body, ...extra } });
      assert.equal(r.status, 400, JSON.stringify(extra));
    }
  });

  test('the accepted version and time are kept with the company', async () => {
    const r = await api.call('POST', '/auth/register', { body: { ...body, acceptTerms: true } });
    assert.equal(r.status, 201, r.text);
    const c = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
    await c.connect();
    try {
      const row = (await c.query('select terms_version, terms_accepted_at from companies where id = $1', [r.body.user.companyId])).rows[0];
      assert.equal(row.terms_version, TERMS_VERSION);
      assert.ok(row.terms_accepted_at instanceof Date);
    } finally {
      await c.end();
    }
  });
});
