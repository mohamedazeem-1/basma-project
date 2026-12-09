import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetDatabase, startApi, type TestApi } from './setup.ts';

const { sentPushes } = await import('../dist/notifications/push.js');

let api: TestApi;
let owner: string;
let hr: string;
let manager: string;
let staff: string;
let managerId: string;
let staffId: string;
let salesId: string;
const PASSWORD = 'correct-horse-battery';
const PHONE_TOKEN = 'ExponentPushToken[staff-phone-0001]';
const MANAGER_TOKEN = 'ExponentPushToken[manager-phone-01]';

/** Push notifications are sent after the transaction commits, so give them a moment. */
const settle = () => new Promise((r) => setTimeout(r, 150));

before(async () => {
  await resetDatabase();
  api = await startApi();
  owner = (await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Hire Co', ownerName: 'Owner', email: 'owner@hire.test', password: PASSWORD } })).body.accessToken;
  salesId = (await api.call('POST', '/company/departments', { token: owner, body: { name: 'Sales' } })).body.id;
  const hire = async (code: string, fullName: string, email: string, role: string, extra: Record<string, unknown> = {}) => {
    const r = await api.call('POST', '/employees', {
      token: owner,
      body: { code, fullName, hireDate: '2024-01-01', basicSalary: 9000, departmentId: salesId, ...extra, login: { email, password: PASSWORD, role } },
    });
    assert.equal(r.status, 201, r.text);
    return r.body.id as string;
  };
  await hire('H-1', 'Hoda HR', 'hr@hire.test', 'hr');
  managerId = await hire('M-1', 'Maged Manager', 'manager@hire.test', 'manager');
  staffId = await hire('S-1', 'Sara Staff', 'staff@hire.test', 'employee', { managerId });
  const login = async (email: string) => (await api.call('POST', '/auth/login', { body: { email, password: PASSWORD } })).body.accessToken as string;
  hr = await login('hr@hire.test');
  manager = await login('manager@hire.test');
  staff = await login('staff@hire.test');
});
after(async () => api?.close());

describe('job requisitions', () => {
  let reqId: string;

  test('a manager asks for headcount; HR is told; employees cannot ask', async () => {
    assert.equal((await api.call('POST', '/requisitions', { token: staff, body: { title: 'Sales rep', headcount: 1, reason: 'new', justification: 'More customers in Giza' } })).status, 403);
    assert.equal(
      (await api.call('POST', '/requisitions', { token: manager, body: { title: 'Sales rep', headcount: 1, reason: 'replacement', justification: 'Someone is leaving soon' } })).status,
      400,
      'a replacement says who is replaced',
    );
    assert.equal(
      (await api.call('POST', '/requisitions', { token: manager, body: { title: 'Sales rep', headcount: 2, reason: 'new', justification: 'More customers', salaryMin: 9000, salaryMax: 8000 } })).status,
      400,
      'range upside down',
    );
    const r = await api.call('POST', '/requisitions', {
      token: manager,
      body: { title: 'Sales rep', departmentId: salesId, headcount: 2, reason: 'new', salaryMin: 8000, salaryMax: 11000, targetDate: '2027-02-01', justification: 'Two new key accounts in Giza' },
    });
    assert.equal(r.status, 201, r.text);
    reqId = r.body.id;
    assert.deepEqual([r.body.status, r.body.departmentName, r.body.requestedByName, r.body.salaryMax], ['pending', 'Sales', 'Maged Manager', 11000]);

    const inbox = await api.call('GET', '/notifications', { token: hr });
    assert.ok(inbox.body.items.some((n: { link: string }) => n.link === 'requisitions'));
    // The manager sees their own; HR sees all.
    assert.equal((await api.call('GET', '/requisitions', { token: manager })).body.length, 1);
    assert.equal((await api.call('GET', '/requisitions?status=pending', { token: hr })).body.length, 1);
  });

  test('only owner or HR decide; a decline needs a reason; approval is audited and the manager is told', async () => {
    assert.equal((await api.call('POST', `/requisitions/${reqId}/approve`, { token: manager, body: {} })).status, 403);
    assert.equal((await api.call('POST', `/requisitions/${reqId}/reject`, { token: hr, body: {} })).status, 400);
    const a = await api.call('POST', `/requisitions/${reqId}/approve`, { token: hr, body: { note: 'Budget ok' } });
    assert.equal(a.status, 200, a.text);
    assert.equal(a.body.status, 'approved');
    assert.equal((await api.call('POST', `/requisitions/${reqId}/approve`, { token: owner, body: {} })).status, 409);

    const audit = await api.call('GET', '/audit?entity=requisition', { token: owner });
    assert.equal(audit.body.items?.[0]?.action ?? audit.body[0]?.action, 'requisition.approve');
    const inbox = await api.call('GET', '/notifications', { token: manager });
    assert.ok(inbox.body.items.some((n: { titleEn: string }) => /approved/.test(n.titleEn)));
  });

  test('an approved requisition is posted as one job with its pay range', async () => {
    const body = { title: 'Sales rep', departmentId: salesId, openings: 2, salaryMin: 8000, salaryMax: 11000, status: 'draft', requisitionId: reqId };
    const j = await api.call('POST', '/recruiting/jobs', { token: hr, body });
    assert.equal(j.status, 201, j.text);
    assert.deepEqual(
      [j.body.title, j.body.openings, j.body.status, j.body.salaryMin, j.body.salaryMax, j.body.showSalary, j.body.requisitionId],
      ['Sales rep', 2, 'draft', 8000, 11000, false, reqId],
    );
    assert.equal((await api.call('POST', '/recruiting/jobs', { token: hr, body })).status, 409, 'one job per requisition');
    const list = await api.call('GET', '/requisitions', { token: manager });
    assert.deepEqual([list.body[0].jobId, list.body[0].jobStatus], [j.body.id, 'draft']);
  });

  test('the careers page shows pay only when the company chooses to', async () => {
    const r = await api.call('GET', '/requisitions', { token: hr });
    const jobId = r.body[0].jobId;
    assert.equal((await api.call('PATCH', '/company', { token: owner, body: { slug: 'hire-co' } })).status, 200);
    await api.call('PATCH', `/recruiting/jobs/${jobId}`, { token: hr, body: { status: 'open' } });
    let page = await api.call('GET', '/careers/hire-co');
    assert.equal(page.body.jobs[0].salaryMax, null);
    await api.call('PATCH', `/recruiting/jobs/${jobId}`, { token: hr, body: { showSalary: true } });
    page = await api.call('GET', '/careers/hire-co');
    assert.deepEqual([page.body.jobs[0].salaryMin, page.body.jobs[0].salaryMax], [8000, 11000]);
  });

  test('the person who asked cannot approve it, unless they are the owner', async () => {
    const r = await api.call('POST', '/requisitions', { token: hr, body: { title: 'Recruiter', headcount: 1, reason: 'new', justification: 'Hiring is growing fast' } });
    assert.equal((await api.call('POST', `/requisitions/${r.body.id}/approve`, { token: hr, body: {} })).status, 403);
    assert.equal((await api.call('POST', '/recruiting/jobs', { token: hr, body: { title: 'Recruiter', requisitionId: r.body.id } })).status, 409, 'not approved yet');
    assert.equal((await api.call('POST', `/requisitions/${r.body.id}/cancel`, { token: hr })).body.status, 'cancelled');
  });
});

describe('push notifications', () => {
  test('a phone registers; bad tokens are refused', async () => {
    assert.equal((await api.call('POST', '/notifications/push-token', { token: staff, body: { token: 'not-a-token', platform: 'android' } })).status, 400);
    assert.equal((await api.call('POST', '/notifications/push-token', { token: staff, body: { token: PHONE_TOKEN, platform: 'android', locale: 'en' } })).status, 200);
    assert.equal((await api.call('POST', '/notifications/push-token', { token: manager, body: { token: MANAGER_TOKEN, platform: 'ios' } })).status, 200);
  });

  test('a leave request pushes to the manager in Arabic, with the link and unread count', async () => {
    sentPushes.length = 0;
    const r = await api.call('POST', '/leave/requests', { token: staff, body: { type: 'casual', startDate: '2027-03-02', endDate: '2027-03-02' } });
    assert.equal(r.status, 201, r.text);
    await settle();
    const p = sentPushes.find((m: { to: string }) => m.to === MANAGER_TOKEN);
    assert.ok(p, 'manager got a push');
    assert.match(p.title, /طلب إجازة من Sara Staff/);
    assert.equal(p.data.link, 'approvals');
    assert.ok(p.badge >= 1);
    assert.ok(!sentPushes.some((m: { to: string }) => m.to === PHONE_TOKEN), 'no push to the person who acted');
  });

  test('a failed request sends nothing (pushes only go out after commit)', async () => {
    sentPushes.length = 0;
    const bad = await api.call('POST', '/leave/requests', { token: staff, body: { type: 'casual', startDate: '2027-03-02', endDate: '2027-03-02' } });
    assert.equal(bad.status, 409, 'overlap');
    await settle();
    assert.equal(sentPushes.length, 0);
  });

  test('two-level approval: manager approves, HR confirms; pushes follow the employee language', async () => {
    assert.equal((await api.call('PATCH', '/company', { token: owner, body: { settings: { leaveHrApproval: true } } })).status, 200);
    const leave = (await api.call('GET', '/leave/requests?status=pending', { token: manager })).body[0];
    sentPushes.length = 0;
    const m = await api.call('POST', `/leave/requests/${leave.id}/approve`, { token: manager, body: {} });
    assert.equal(m.status, 200, m.text);
    assert.equal(m.body.status, 'pending');
    assert.ok(m.body.managerApprovedAt);
    await settle();
    const toStaff = sentPushes.find((x: { to: string }) => x.to === PHONE_TOKEN);
    assert.equal(toStaff?.title, 'Your manager approved your leave', 'English, as the phone registered');

    assert.equal((await api.call('POST', `/leave/requests/${leave.id}/approve`, { token: manager, body: {} })).status, 409, 'not twice');
    assert.equal((await api.call('POST', `/leave/requests/${leave.id}/reject`, { token: manager, body: {} })).status, 409);
    const detail = await api.call('GET', `/leave/requests/${leave.id}`, { token: manager });
    assert.equal(detail.body.canDecide, false);
    assert.equal(detail.body.request.managerApprovedByName, 'Maged Manager');

    const h = await api.call('POST', `/leave/requests/${leave.id}/approve`, { token: hr, body: {} });
    assert.deepEqual([h.status, h.body.status], [200, 'approved']);
  });

  test('a removed app is forgotten; signing out stops pushes', async () => {
    const gone = 'ExponentPushToken[gone-0000000001]';
    await api.call('POST', '/notifications/push-token', { token: staff, body: { token: gone, platform: 'android' } });
    sentPushes.length = 0;
    await api.call('POST', '/leave/requests', { token: owner, body: { employeeId: staffId, type: 'casual', startDate: '2027-04-06', endDate: '2027-04-06' } });
    await api.call('POST', '/announcements', { token: owner, body: { title: 'Office closed', body: 'Closed on Thursday for maintenance.' } });
    await settle();
    assert.ok(sentPushes.some((x: { to: string }) => x.to === gone));
    sentPushes.length = 0;
    assert.equal((await api.call('DELETE', '/notifications/push-token', { token: staff, body: { token: PHONE_TOKEN } })).status, 200);
    await api.call('POST', '/announcements', { token: owner, body: { title: 'Office open', body: 'Back to normal on Sunday.' } });
    await settle();
    assert.ok(!sentPushes.some((x: { to: string }) => x.to === PHONE_TOKEN || x.to === gone), 'signed out, and the dead token was removed');
  });
});
