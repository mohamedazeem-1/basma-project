import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetDatabase, startApi, type TestApi } from './setup.ts';

let api: TestApi;
let owner: string;
let mgr: string;
let staff: string;
let other: string;
let mgrId: string;
let staffId: string;
const PASSWORD = 'correct-horse-battery';
const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

async function login(email: string): Promise<string> {
  const r = await api.call('POST', '/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(r.status, 200, r.text);
  return r.body.accessToken;
}

async function hire(code: string, name: string, email: string, role: string, managerId?: string): Promise<string> {
  const r = await api.call('POST', '/employees', {
    token: owner,
    body: { code, fullName: name, hireDate: '2024-01-01', basicSalary: 12000, gender: 'male', ...(managerId ? { managerId } : {}), login: { email, password: PASSWORD, role } },
  });
  assert.equal(r.status, 201, r.text);
  return r.body.id;
}

async function upload(token: string, path: string, kind: string, file: Buffer, name: string, type: string) {
  const form = new FormData();
  form.append('kind', kind);
  form.append('file', new Blob([file], { type }), name);
  const res = await fetch(`${api.url}/api/v1${path}`, { method: 'POST', body: form, headers: { authorization: `Bearer ${token}` } });
  return { status: res.status, body: await res.json().catch(() => null) };
}

before(async () => {
  await resetDatabase();
  api = await startApi();
  const r = await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Self Co', ownerName: 'Owner', email: 'owner@self.test', password: PASSWORD } });
  owner = r.body.accessToken;
  mgrId = await hire('S-1', 'Manager One', 'mgr@self.test', 'manager');
  staffId = await hire('S-2', 'Staff Two', 'staff@self.test', 'employee', mgrId);
  await hire('S-3', 'Other Three', 'other@self.test', 'employee', mgrId);
  mgr = await login('mgr@self.test');
  staff = await login('staff@self.test');
  other = await login('other@self.test');
});
after(async () => api?.close());

describe('notifications', () => {
  test('leave request reaches the manager; the decision reaches the employee', async () => {
    const req = await api.call('POST', '/leave/requests', { token: staff, body: { type: 'annual', startDate: '2026-12-20', endDate: '2026-12-21' } });
    assert.equal(req.status, 201, req.text);

    const m = await api.call('GET', '/notifications', { token: mgr });
    assert.equal(m.body.unread, 1);
    assert.equal(m.body.items[0].category, 'requests');
    assert.match(m.body.items[0].titleAr, /Staff Two/);
    // Nobody else hears about it.
    assert.equal((await api.call('GET', '/notifications/unread', { token: other })).body.unread, 0);

    assert.equal((await api.call('POST', `/leave/requests/${req.body.id}/approve`, { token: mgr, body: {} })).status, 200);
    const s = await api.call('GET', '/notifications?category=requests', { token: staff });
    assert.equal(s.body.items[0].titleEn, 'Your leave was approved');

    // Marking read is per user.
    assert.equal((await api.call('POST', `/notifications/${m.body.items[0].id}/read`, { token: staff })).status, 404);
    assert.equal((await api.call('POST', `/notifications/${m.body.items[0].id}/read`, { token: mgr })).status, 200);
    assert.equal((await api.call('GET', '/notifications/unread', { token: mgr })).body.unread, 0);
    assert.equal((await api.call('POST', '/notifications/read-all', { token: staff })).status, 200);
    assert.equal((await api.call('GET', '/notifications/unread', { token: staff })).body.unread, 0);
  });
});

describe('documents', () => {
  let docId: string;

  test('an employee uploads their own; only real PDF / JPG / PNG files pass', async () => {
    const fake = await upload(staff, '/documents/me', 'national_id', Buffer.from('not really a pdf'), 'id.pdf', 'application/pdf');
    assert.equal(fake.status, 400);
    const badKind = await upload(staff, '/documents/me', 'passport', PDF, 'id.pdf', 'application/pdf');
    assert.equal(badKind.status, 400);
    const ok = await upload(staff, '/documents/me', 'national_id', PNG, 'id.png', 'image/png');
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(ok.body.status, 'pending');
    assert.equal(ok.body.mime, 'image/png');
    docId = ok.body.id;

    const hr = await api.call('GET', '/notifications', { token: owner });
    assert.ok(hr.body.items.some((n: { category: string }) => n.category === 'documents'));
  });

  test('only the employee and HR can see them; managers and colleagues cannot', async () => {
    assert.equal((await api.call('GET', `/documents/employee/${staffId}`, { token: owner })).body.length, 1);
    assert.equal((await api.call('GET', `/documents/employee/${staffId}`, { token: mgr })).status, 403);
    assert.equal((await api.call('GET', `/documents/employee/${staffId}`, { token: other })).status, 403);
    assert.equal((await api.call('GET', `/documents/${docId}/file`, { token: other })).status, 403);
    const res = await fetch(`${api.url}/api/v1/documents/${docId}/file`, { headers: { authorization: `Bearer ${staff}` } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/png');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  });

  test('HR approval ticks the onboarding task; a rejection needs a reason', async () => {
    assert.equal((await api.call('POST', `/onboarding/${staffId}/start`, { token: owner })).status, 200);
    assert.equal((await api.call('POST', `/documents/${docId}/review`, { token: staff, body: { status: 'approved' } })).status, 403);
    assert.equal((await api.call('POST', `/documents/${docId}/review`, { token: owner, body: { status: 'rejected' } })).status, 400);
    const ok = await api.call('POST', `/documents/${docId}/review`, { token: owner, body: { status: 'approved' } });
    assert.equal(ok.status, 200, ok.text);
    const ob = await api.call('GET', '/onboarding/me', { token: staff });
    const task = ob.body.tasks.find((t: { code: string }) => t.code === 'doc_national_id');
    assert.ok(task.doneAt);
    // The employee can no longer delete a reviewed document.
    assert.equal((await api.call('DELETE', `/documents/${docId}`, { token: staff })).status, 409);
  });
});

describe('resignations', () => {
  let id: string;

  test('submit, the manager and HR hear about it, one at a time', async () => {
    assert.equal((await api.call('POST', '/resignations', { token: staff, body: { lastDay: '2020-01-01' } })).status, 400);
    const r = await api.call('POST', '/resignations', { token: staff, body: { lastDay: '2027-02-28', reason: 'better_offer', note: 'Thanks for everything' } });
    assert.equal(r.status, 201, r.text);
    id = r.body.id;
    assert.equal((await api.call('POST', '/resignations', { token: staff, body: { lastDay: '2027-03-01' } })).status, 409);

    const m = await api.call('GET', '/notifications?category=people', { token: mgr });
    assert.match(m.body.items[0].titleEn, /Staff Two handed in a resignation/);
    assert.equal((await api.call('GET', '/resignations', { token: mgr })).body.length, 1);
    assert.equal((await api.call('GET', '/resignations', { token: other })).status, 403);
    assert.equal((await api.call('GET', `/resignations/employee/${staffId}`, { token: owner })).body.resignation.status, 'pending');
  });

  test('withdraw while pending; HR accepts the next one; then it is final', async () => {
    assert.equal((await api.call('POST', `/resignations/${id}/withdraw`, { token: other })).status, 403);
    assert.equal((await api.call('POST', `/resignations/${id}/withdraw`, { token: staff })).body.status, 'withdrawn');

    const again = await api.call('POST', '/resignations', { token: staff, body: { lastDay: '2027-03-31' } });
    assert.equal(again.status, 201);
    assert.equal((await api.call('POST', `/resignations/${again.body.id}/accept`, { token: mgr })).status, 403);
    assert.equal((await api.call('POST', `/resignations/${again.body.id}/accept`, { token: owner })).body.status, 'accepted');
    assert.equal((await api.call('POST', `/resignations/${again.body.id}/withdraw`, { token: staff })).status, 409);

    const me = await api.call('GET', '/resignations/me', { token: staff });
    assert.equal(me.body.resignation.status, 'accepted');
    const n = await api.call('GET', '/notifications?category=people', { token: staff });
    assert.equal(n.body.items[0].titleEn, 'HR accepted your resignation');
  });
});

describe('what an employee can see', () => {
  test("the day's attendance numbers cover only the employee, not the company", async () => {
    const own = await api.call('GET', '/attendance/today', { token: staff });
    assert.equal(own.status, 200, own.text);
    assert.equal(own.body.total, 1);
    const team = await api.call('GET', '/attendance/today', { token: mgr });
    assert.equal(team.body.total, 3);
    const all = await api.call('GET', '/attendance/today', { token: owner });
    assert.equal(all.body.total, 3);
  });

  test('the employee list holds only the employee', async () => {
    const r = await api.call('GET', '/employees', { token: staff });
    assert.equal(r.status, 200, r.text);
    const list = r.body.items ?? r.body;
    assert.deepEqual(list.map((e: { id: string }) => e.id), [staffId]);
  });
});
