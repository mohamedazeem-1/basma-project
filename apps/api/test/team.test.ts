import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetDatabase, startApi, type TestApi } from './setup.ts';

let api: TestApi;
let owner: string;
let mgr: string;
let ali: string;
let outsider: string;
let aliId: string;
let saraId: string;
let nourId: string;
const PASSWORD = 'correct-horse-battery';
// A Monday in the past (a working day with the default Friday/Saturday weekend).
const DAY = '2026-11-02';

async function login(email: string): Promise<string> {
  const r = await api.call('POST', '/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(r.status, 200, r.text);
  return r.body.accessToken;
}

async function hire(code: string, name: string, email: string, role: string, managerId?: string): Promise<string> {
  const r = await api.call('POST', '/employees', {
    token: owner,
    body: { code, fullName: name, hireDate: '2024-01-01', basicSalary: 9000, phone: '01000000000', ...(managerId ? { managerId } : {}), login: { email, password: PASSWORD, role } },
  });
  assert.equal(r.status, 201, r.text);
  return r.body.id;
}

before(async () => {
  await resetDatabase();
  api = await startApi();
  owner = (await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Team Co', ownerName: 'Owner', email: 'owner@team.test', password: PASSWORD } })).body.accessToken;
  await api.call('PATCH', '/company', { token: owner, body: { settings: { workStart: '09:00', graceMinutes: 10 } } });
  const mgrId = await hire('T-1', 'Mona Manager', 'mgr@team.test', 'manager');
  aliId = await hire('T-2', 'Ali', 'ali@team.test', 'employee', mgrId);
  saraId = await hire('T-3', 'Sara', 'sara@team.test', 'employee', mgrId);
  nourId = await hire('T-4', 'Nour', 'nour@team.test', 'employee', mgrId);
  await hire('T-5', 'Someone Else', 'else@team.test', 'employee');
  mgr = await login('mgr@team.test');
  ali = await login('ali@team.test');
  outsider = await login('else@team.test');
});
after(async () => api?.close());

describe('manager views', () => {
  test('team attendance for a day', async () => {
    // Ali on time, Sara 40 minutes late, Nour on approved leave.
    for (const [employeeId, at] of [[aliId, `${DAY}T06:55:00.000Z`], [saraId, `${DAY}T07:40:00.000Z`]] as const) {
      const r = await api.call('POST', '/attendance/manual', { token: owner, body: { employeeId, kind: 'in', at } });
      assert.equal(r.status, 201, r.text);
    }
    const leave = await api.call('POST', '/leave/requests', { token: owner, body: { employeeId: nourId, type: 'annual', startDate: DAY, endDate: DAY } });
    assert.equal(leave.status, 201, leave.text);
    assert.equal((await api.call('POST', `/leave/requests/${leave.body.id}/approve`, { token: owner })).status, 200);

    const r = await api.call('GET', `/attendance/team?date=${DAY}`, { token: mgr });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.total, 3, 'only direct reports');
    const by = Object.fromEntries(r.body.members.map((m: { fullName: string; status: string }) => [m.fullName, m.status]));
    assert.deepEqual(by, { Ali: 'onTime', Nour: 'leave', Sara: 'late' });
    assert.equal(r.body.present, 2);
    assert.equal(r.body.late, 1);
    assert.equal(r.body.members.find((m: { fullName: string }) => m.fullName === 'Sara').lateMinutes, 40);

    // A rest day: nobody counts as absent.
    const friday = await api.call('GET', '/attendance/team?date=2026-11-06', { token: mgr });
    assert.equal(friday.body.restDay, true);
    assert.equal(friday.body.absent, 0);

    assert.equal((await api.call('GET', '/attendance/team', { token: ali })).status, 403);
    const all = await api.call('GET', `/attendance/team?date=${DAY}`, { token: owner });
    assert.equal(all.body.total, 5, 'HR and owners see everyone hired by then');
  });

  test('leave request detail: balance after and who else is off', async () => {
    const sara = await login('sara@team.test');
    const off = await api.call('POST', '/leave/requests', { token: sara, body: { type: 'annual', startDate: '2027-01-11', endDate: '2027-01-12' } });
    assert.equal(off.status, 201, off.text);
    const req = await api.call('POST', '/leave/requests', { token: ali, body: { type: 'annual', startDate: '2027-01-12', endDate: '2027-01-14', reason: 'Family' } });
    assert.equal(req.status, 201, req.text);

    const d = await api.call('GET', `/leave/requests/${req.body.id}`, { token: mgr });
    assert.equal(d.status, 200, d.text);
    assert.equal(d.body.request.days, 3);
    assert.equal(d.body.employee.fullName, 'Ali');
    assert.equal(d.body.canDecide, true);
    assert.equal(d.body.teamSize, 3);
    assert.deepEqual(d.body.overlaps.map((o: { employeeName: string }) => o.employeeName), ['Sara']);
    const bal = await api.call('GET', `/leave/balance/${aliId}?year=2027`, { token: mgr });
    // "available" already holds this pending request back, so it is the balance after approval.
    assert.equal(d.body.balanceAfter, bal.body.available);

    const own = await api.call('GET', `/leave/requests/${req.body.id}`, { token: ali });
    assert.equal(own.body.canDecide, false);
    assert.equal((await api.call('GET', `/leave/requests/${req.body.id}`, { token: outsider })).status, 404);

    const ranged = await api.call('GET', '/leave/requests?from=2027-01-14&to=2027-01-20', { token: mgr });
    assert.deepEqual(ranged.body.map((x: { employeeName: string }) => x.employeeName), ['Ali']);
  });
});
