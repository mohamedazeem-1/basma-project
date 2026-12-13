import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetDatabase, startApi, type TestApi } from './setup.ts';

let api: TestApi;
let owner: string;
let mona: string; // employee, sales
let omar: string; // employee, ops
let monaId: string;
let omarId: string;
let oldId: string;
let salesId: string;
const PASSWORD = 'correct-horse-battery';

before(async () => {
  await resetDatabase();
  api = await startApi();
  owner = (await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Life Co', ownerName: 'Owner', email: 'owner@life.test', password: PASSWORD } })).body.accessToken;
  salesId = (await api.call('POST', '/company/departments', { token: owner, body: { name: 'Sales' } })).body.id;
  const opsId = (await api.call('POST', '/company/departments', { token: owner, body: { name: 'Ops' } })).body.id;
  const hire = async (code: string, body: Record<string, unknown>, login?: string) => {
    const r = await api.call('POST', '/employees', {
      token: owner,
      body: { code, basicSalary: 10000, allowances: 2000, ...body, ...(login ? { login: { email: login, password: PASSWORD, role: 'employee' } } : {}) },
    });
    assert.equal(r.status, 201, r.text);
    return r.body.id as string;
  };
  monaId = await hire('F-1', { fullName: 'منى سمير', gender: 'female', hireDate: '2024-03-01', departmentId: salesId, jobTitle: 'Sales lead' }, 'mona@life.test');
  omarId = await hire('F-2', { fullName: 'عمر فؤاد', gender: 'male', hireDate: '2025-01-01', departmentId: opsId }, 'omar@life.test');
  oldId = await hire('F-3', { fullName: 'Hassan', gender: 'male', hireDate: '2018-01-01' });
  const login = async (email: string) => (await api.call('POST', '/auth/login', { body: { email, password: PASSWORD } })).body.accessToken as string;
  mona = await login('mona@life.test');
  omar = await login('omar@life.test');
});
after(async () => api?.close());

describe('leave types', () => {
  test('maternity runs 120 calendar days into the next year, for women only, three times', async () => {
    const m = await api.call('POST', '/leave/requests', { token: mona, body: { type: 'maternity', startDate: '2026-12-01', endDate: '2027-03-30' } });
    assert.equal(m.status, 201, m.text);
    assert.equal(m.body.days, 120);
    assert.equal((await api.call('POST', '/leave/requests', { token: omar, body: { type: 'maternity', startDate: '2026-12-01', endDate: '2026-12-10' } })).status, 422);
    const long = await api.call('POST', '/leave/requests', { token: owner, body: { employeeId: monaId, type: 'maternity', startDate: '2027-06-01', endDate: '2027-10-01' } });
    assert.equal(long.status, 422, 'over 120 days');
    await api.call('POST', '/leave/requests', { token: owner, body: { employeeId: monaId, type: 'maternity', startDate: '2028-06-01', endDate: '2028-06-30' } });
    await api.call('POST', '/leave/requests', { token: owner, body: { employeeId: monaId, type: 'maternity', startDate: '2029-06-01', endDate: '2029-06-30' } });
    const fourth = await api.call('POST', '/leave/requests', { token: owner, body: { employeeId: monaId, type: 'maternity', startDate: '2030-06-01', endDate: '2030-06-30' } });
    assert.equal(fourth.status, 422);
    assert.match(fourth.text, /3 times/);
  });

  test('hajj needs five years of service and is given once', async () => {
    assert.equal((await api.call('POST', '/leave/requests', { token: omar, body: { type: 'hajj', startDate: '2027-05-10', endDate: '2027-06-05' } })).status, 422);
    const h = await api.call('POST', '/leave/requests', { token: owner, body: { employeeId: oldId, type: 'hajj', startDate: '2027-05-10', endDate: '2027-06-05' } });
    assert.equal(h.status, 201, h.text);
    assert.equal(h.body.days, 27);
    assert.equal((await api.call('POST', '/leave/requests', { token: owner, body: { employeeId: oldId, type: 'hajj', startDate: '2028-05-10', endDate: '2028-05-20' } })).status, 422);
  });

  test('exam leave needs to say which exam', async () => {
    assert.equal((await api.call('POST', '/leave/requests', { token: omar, body: { type: 'exam', startDate: '2027-01-10', endDate: '2027-01-11' } })).status, 400);
    assert.equal((await api.call('POST', '/leave/requests', { token: omar, body: { type: 'exam', startDate: '2027-01-10', endDate: '2027-01-11', reason: 'Commerce faculty, term 1' } })).status, 201);
  });
});

describe('contracts', () => {
  let first: string;
  test('a fixed-term remote contract; the next one supersedes it', async () => {
    assert.equal((await api.call('POST', `/employees/${omarId}/contracts`, { token: owner, body: { term: 'fixed', pattern: 'full_time', startDate: '2025-01-01', probationMonths: 3 } })).status, 400);
    const c = await api.call('POST', `/employees/${omarId}/contracts`, {
      token: owner,
      body: { term: 'fixed', pattern: 'remote', startDate: '2025-01-01', endDate: '2027-01-15', probationMonths: 3 },
    });
    assert.equal(c.status, 201, c.text);
    first = c.body.id;
    assert.deepEqual([c.body.probationEnds, c.body.basicSalary, c.body.warnings.length], ['2025-03-31', 10000, 0]);
    assert.equal((await api.call('GET', `/employees/${omarId}`, { token: owner })).body.workMode, 'remote');

    const exp = await api.call('GET', '/contracts/expiring?days=60', { token: owner });
    assert.equal(exp.status, 200, exp.text);
    assert.ok(exp.body.contracts.some((x: any) => x.id === first));

    const renew = await api.call('POST', `/employees/${omarId}/contracts`, {
      token: owner,
      body: { term: 'fixed', pattern: 'full_time', startDate: '2027-01-16', endDate: '2028-01-15', probationMonths: 1 },
    });
    assert.deepEqual(renew.body.warnings.map((w: any) => w.code).sort(), ['FIXED_TERM_RENEWED', 'PROBATION_REPEATED']);
    const list = (await api.call('GET', `/employees/${omarId}/contracts`, { token: omar })).body;
    assert.deepEqual(list.map((x: any) => x.status), ['active', 'superseded']);
    assert.equal((await api.call('GET', `/employees/${omarId}`, { token: owner })).body.workMode, 'onsite');
  });

  test('the printable contract is for HR and the employee only', async () => {
    const d = await api.call('GET', `/contracts/${first}/document`, { token: omar });
    assert.equal(d.status, 200);
    assert.match(d.text, /عقد عمل/);
    assert.match(d.text, /عمر فؤاد/);
    assert.equal((await api.call('GET', `/contracts/${first}/document`, { token: mona })).status, 404);
    assert.equal((await api.call('POST', `/employees/${monaId}/contracts`, { token: mona, body: { term: 'indefinite', pattern: 'full_time', startDate: '2024-03-01', probationMonths: 0 } })).status, 403);
  });

  test('a remote employee checks in without the office location', async () => {
    await api.call('POST', `/employees/${omarId}/contracts`, { token: owner, body: { term: 'indefinite', pattern: 'remote', startDate: '2028-01-16', probationMonths: 0 } });
    const r = await api.call('POST', '/attendance/check-in', { token: omar, body: { method: 'gps' } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.record.withinGeofence, null);
    assert.equal((await api.call('POST', '/attendance/check-in', { token: mona, body: { method: 'gps' } })).status >= 400, true, 'on-site staff still need a location');
  });

  test('in a remote company everyone checks in with one tap', async () => {
    assert.equal((await api.call('GET', '/attendance/consent', { token: mona })).body.remote, false);
    assert.equal((await api.call('PATCH', '/company', { token: owner, body: { settings: { remoteWork: true } } })).status, 200);
    assert.equal((await api.call('GET', '/attendance/consent', { token: mona })).body.remote, true);
    const r = await api.call('POST', '/attendance/check-in', { token: mona, body: { method: 'gps' } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.record.withinGeofence, null);
    await api.call('PATCH', '/company', { token: owner, body: { settings: { remoteWork: false } } });
  });
});

describe('assets', () => {
  let laptop: string;
  test('hand over, acknowledge, return', async () => {
    const a = await api.call('POST', '/assets', { token: owner, body: { name: 'ThinkPad T14', category: 'laptop', serial: 'PF-123', value: 45000 } });
    assert.equal(a.status, 201, a.text);
    laptop = a.body.id;
    const g = await api.call('POST', `/assets/${laptop}/assign`, { token: owner, body: { employeeId: monaId, condition: 'New' } });
    assert.equal(g.status, 200, g.text);
    assert.equal(g.body.holder.employeeId, monaId);
    assert.equal((await api.call('POST', `/assets/${laptop}/assign`, { token: owner, body: { employeeId: omarId } })).status, 409);

    const mine = await api.call('GET', '/assets/me', { token: mona });
    assert.equal(mine.body.length, 1);
    assert.equal((await api.call('POST', `/assets/assignments/${mine.body[0].assignmentId}/acknowledge`, { token: omar })).status, 404);
    const ack = await api.call('POST', `/assets/assignments/${mine.body[0].assignmentId}/acknowledge`, { token: mona });
    assert.ok(ack.body.acknowledgedAt);
    assert.equal((await api.call('GET', '/assets', { token: mona })).status, 403);

    assert.equal((await api.call('PATCH', `/assets/${laptop}`, { token: owner, body: { retired: true } })).status, 409);
    const back = await api.call('POST', `/assets/${laptop}/return`, { token: owner, body: { condition: 'damaged', note: 'Cracked screen' } });
    assert.equal(back.body.holder, null);
    const hist = (await api.call('GET', `/employees/${monaId}/assets`, { token: owner })).body;
    assert.deepEqual([hist[0].returnCondition, hist[0].returnNote], ['damaged', 'Cracked screen']);
  });
});

describe('requests to HR', () => {
  test('a salary certificate is issued as a letter with the pay frozen in it', async () => {
    const r = await api.call('POST', '/requests', { token: mona, body: { type: 'salary_certificate', addressedTo: 'البنك الأهلي المصري' } });
    assert.equal(r.status, 201, r.text);
    assert.equal((await api.call('GET', `/requests/${r.body.id}/letter`, { token: mona })).status, 409, 'not issued yet');
    assert.equal((await api.call('POST', `/requests/${r.body.id}/issue`, { token: mona })).status, 403);
    const done = await api.call('POST', `/requests/${r.body.id}/issue`, { token: owner, body: {} });
    assert.deepEqual([done.body.status, done.body.hasLetter], ['done', true]);
    await api.call('PATCH', `/employees/${monaId}`, { token: owner, body: { basicSalary: 20000 } });
    const l = await api.call('GET', `/requests/${r.body.id}/letter`, { token: mona });
    assert.equal(l.status, 200);
    assert.match(l.text, /شهادة مفردات مرتب/);
    assert.match(l.text, /السيدة\//);
    assert.match(l.text, /12,000\.00/);
    assert.match(l.text, /البنك الأهلي المصري/);
    assert.equal((await api.call('GET', `/requests/${r.body.id}/letter`, { token: omar })).status, 404);
  });

  test('other requests need details; HR can decline', async () => {
    assert.equal((await api.call('POST', '/requests', { token: omar, body: { type: 'other' } })).status, 400);
    const r = await api.call('POST', '/requests', { token: omar, body: { type: 'employment_letter', language: 'en', addressedTo: 'Embassy' } });
    const no = await api.call('POST', `/requests/${r.body.id}/reject`, { token: owner, body: { note: 'Use the salary certificate' } });
    assert.equal(no.body.status, 'rejected');
    assert.equal((await api.call('POST', `/requests/${r.body.id}/cancel`, { token: omar })).status, 409);
    assert.equal((await api.call('GET', '/requests/me', { token: omar })).body.length, 1);
    assert.equal((await api.call('GET', '/requests?status=pending', { token: owner })).body.length, 0);
  });
});

describe('announcements', () => {
  test('company-wide and department announcements reach the right people', async () => {
    assert.equal((await api.call('POST', '/announcements', { token: mona, body: { title: 'Hi', body: 'Hello all' } })).status, 403);
    const all = await api.call('POST', '/announcements', { token: owner, body: { title: 'Ramadan hours', body: 'Work ends at 3 pm during Ramadan.', pinned: true } });
    assert.equal(all.status, 201, all.text);
    assert.equal(all.body.sentTo, 2);
    const sales = await api.call('POST', '/announcements', { token: owner, body: { title: 'Sales meeting', body: 'Sunday 10 am in the big room.', departmentId: salesId } });
    assert.equal(sales.body.sentTo, 1);

    const forOmar = (await api.call('GET', '/announcements', { token: omar })).body;
    assert.deepEqual(forOmar.map((a: any) => a.title), ['Ramadan hours']);
    assert.equal(forOmar[0].read, false);
    assert.equal(forOmar[0].readCount, undefined);
    assert.equal((await api.call('POST', `/announcements/${all.body.id}/read`, { token: omar })).status, 204);
    const forMona = (await api.call('GET', '/announcements', { token: mona })).body;
    assert.equal(forMona.length, 2);
    const hr = (await api.call('GET', '/announcements', { token: owner })).body.find((a: any) => a.id === all.body.id);
    assert.deepEqual([hr.readCount, hr.audience], [2, 2]);
    const n = await api.call('GET', '/notifications', { token: mona });
    assert.ok(n.body.items.some((x: any) => x.link === `announcement:${all.body.id}`));
  });
});
