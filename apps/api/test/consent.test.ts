import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { pg, resetDatabase, startApi, type TestApi } from './setup.ts';

let api: TestApi;
let owner: string;
let mgr: string;
let staff: string;
let other: string;
let outsider: string;
const PASSWORD = 'correct-horse-battery';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);
const OFFICE = { lat: 30.0445, lng: 31.2358 };

async function login(email: string): Promise<string> {
  const r = await api.call('POST', '/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(r.status, 200, r.text);
  return r.body.accessToken;
}

async function hire(token: string, code: string, email: string, role: string, managerId?: string): Promise<string> {
  const r = await api.call('POST', '/employees', {
    token,
    body: { code, fullName: `Person ${code}`, hireDate: '2024-01-01', basicSalary: 9000, ...(managerId ? { managerId } : {}), login: { email, password: PASSWORD, role } },
  });
  assert.equal(r.status, 201, r.text);
  return r.body.id;
}

async function sendSelfie(token: string, clientRef: string, photo: Buffer = JPEG) {
  const form = new FormData();
  form.append('clientRef', clientRef);
  form.append('photo', new Blob([photo], { type: 'image/jpeg' }), 'selfie.jpg');
  const res = await fetch(`${api.url}/api/v1/attendance/selfie`, { method: 'POST', body: form, headers: { authorization: `Bearer ${token}` } });
  return { status: res.status, body: await res.json().catch(() => null) };
}

async function getSelfie(token: string, id: string) {
  const res = await fetch(`${api.url}/api/v1/attendance/selfies/${id}`, { headers: { authorization: `Bearer ${token}` } });
  return { status: res.status, type: res.headers.get('content-type'), bytes: Buffer.from(await res.arrayBuffer()) };
}

before(async () => {
  await resetDatabase();
  api = await startApi();
  owner = (await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Consent Co', ownerName: 'Owner', email: 'owner@consent.test', password: PASSWORD } })).body.accessToken;
  await api.call('PATCH', '/company', { token: owner, body: { settings: { geofence: { lat: 30.0444, lng: 31.2357, radiusM: 200 }, requireGeofence: true } } });
  const mgrId = await hire(owner, 'C-1', 'mgr@consent.test', 'manager');
  await hire(owner, 'C-2', 'staff@consent.test', 'employee', mgrId);
  await hire(owner, 'C-3', 'other@consent.test', 'employee');
  mgr = await login('mgr@consent.test');
  staff = await login('staff@consent.test');
  other = await login('other@consent.test');
  const second = (await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Elsewhere', ownerName: 'Owner', email: 'owner@elsewhere.test', password: PASSWORD } })).body.accessToken;
  outsider = second;
});
after(async () => api?.close());

describe('attendance consent and selfies', () => {
  test('GPS check-in needs consent; QR does not', async () => {
    assert.deepEqual((await api.call('GET', '/attendance/consent', { token: staff })).body.consent, null);
    const denied = await api.call('POST', '/attendance/check-in', { token: staff, body: { method: 'gps', ...OFFICE } });
    assert.equal(denied.status, 403);

    // Declining keeps GPS closed but the office QR code works.
    const no = await api.call('POST', '/attendance/consent', { token: other, body: { granted: false } });
    assert.equal(no.status, 200, no.text);
    assert.equal(no.body.consent.granted, false);
    assert.equal((await api.call('POST', '/attendance/check-in', { token: other, body: { method: 'gps', ...OFFICE } })).status, 403);
    const qr = await api.call('GET', '/attendance/qr', { token: owner });
    const viaQr = await api.call('POST', '/attendance/check-in', { token: other, body: { method: 'qr', qrToken: qr.body.token } });
    assert.equal(viaQr.status, 200, viaQr.text);

    // Offline punches go through the same check.
    const sync = await api.call('POST', '/attendance/sync', {
      token: other,
      body: { events: [{ kind: 'out', at: new Date().toISOString(), method: 'gps', ...OFFICE, clientRef: 'no-consent' }] },
    });
    assert.equal(sync.status, 403);
  });

  test('selfie goes with its check-in and only the right people can see it', async () => {
    const yes = await api.call('POST', '/attendance/consent', { token: staff, body: { granted: true } });
    assert.equal(yes.body.consent.current, true);
    const punch = await api.call('POST', '/attendance/check-in', { token: staff, body: { method: 'gps', ...OFFICE, clientRef: 'sf-1' } });
    assert.equal(punch.status, 200, punch.text);

    assert.equal((await sendSelfie(staff, 'unknown-ref')).status, 404);
    assert.equal((await sendSelfie(staff, 'sf-1', Buffer.from('not an image'))).status, 400);
    assert.equal((await sendSelfie(other, 'sf-1')).status, 403, 'no consent, and not their punch');
    const sent = await sendSelfie(staff, 'sf-1');
    assert.equal(sent.status, 201, JSON.stringify(sent.body));

    const list = await api.call('GET', '/attendance', { token: mgr });
    const rec = list.body.find((r: { selfieId: string | null }) => r.selfieId);
    assert.equal(rec?.selfieId, sent.body.id);

    for (const [token, status] of [[staff, 200], [mgr, 200], [owner, 200], [other, 404], [outsider, 404]] as const) {
      const r = await getSelfie(token, sent.body.id);
      assert.equal(r.status, status);
      if (status === 200) {
        assert.equal(r.type, 'image/jpeg');
        assert.ok(r.bytes.equals(JPEG));
      }
    }
  });

  test('selfies are deleted after 90 days', async () => {
    const c = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
    await c.connect();
    try {
      await c.query(`update attendance_selfies set created_at = now() - interval '91 days'`);
      const app = new pg.Client({ connectionString: process.env.DATABASE_URL });
      await app.connect();
      // The API role can run the purge even though RLS hides other companies' rows from it.
      const r = await app.query('select purge_expired_selfies() as n');
      await app.end();
      assert.equal(r.rows[0].n, 1);
      assert.equal((await c.query('select count(*)::int as n from attendance_selfies')).rows[0].n, 0);
    } finally {
      await c.end();
    }
  });
});
