import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetDatabase, startApi, type TestApi } from './setup.ts';

const { todayInCairo, addDays } = await import('../dist/common/dates.js');

let api: TestApi;
let owner: string;
let manager: string;
let dev: string;
let writer: string;
let outsider: string;
let managerId: string;
let devId: string;
let writerId: string;
let outsiderId: string;
let devRole: any;
let writerRole: any;
const PASSWORD = 'correct-horse-battery';
const today = todayInCairo();

before(async () => {
  await resetDatabase();
  api = await startApi();
  owner = (await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Report Co', ownerName: 'Owner', email: 'owner@rep.test', password: PASSWORD } })).body.accessToken;
  const hire = async (code: string, fullName: string, email: string, role: string, extra: Record<string, unknown> = {}) => {
    const r = await api.call('POST', '/employees', { token: owner, body: { code, fullName, hireDate: '2024-01-01', basicSalary: 9000, ...extra, login: { email, password: PASSWORD, role } } });
    assert.equal(r.status, 201, r.text);
    return r.body.id as string;
  };
  managerId = await hire('M-1', 'Mona Manager', 'm@rep.test', 'manager');
  devId = await hire('D-1', 'Dina Dev', 'd@rep.test', 'employee', { managerId });
  writerId = await hire('W-1', 'Walid Writer', 'w@rep.test', 'employee', { managerId });
  outsiderId = await hire('O-1', 'Omar Other', 'o@rep.test', 'employee');
  const login = async (email: string) => (await api.call('POST', '/auth/login', { body: { email, password: PASSWORD } })).body.accessToken as string;
  manager = await login('m@rep.test');
  dev = await login('d@rep.test');
  writer = await login('w@rep.test');
  outsider = await login('o@rep.test');
});

after(() => api?.close());

describe('job roles', () => {
  test('HR defines roles with their own report questions; others cannot', async () => {
    const r = await api.call('POST', '/job-roles', {
      token: owner,
      body: {
        name: 'مطور',
        nameEn: 'Developer',
        color: 'blue',
        reportFields: [
          { label: 'المهام اللي خلصت', type: 'text', required: true },
          { label: 'Pull request', type: 'link' },
        ],
      },
    });
    assert.equal(r.status, 201, r.text);
    devRole = r.body;
    assert.equal(devRole.reportFields.length, 2);
    assert.match(devRole.reportFields[0].key, /^[a-z0-9]{8}$/);
    writerRole = (await api.call('POST', '/job-roles', { token: owner, body: { name: 'كاتب محتوى', reportFields: [{ label: 'عدد الكلمات', type: 'number', required: true }] } })).body;
    assert.equal((await api.call('POST', '/job-roles', { token: owner, body: { name: 'مطور' } })).status, 409);
    assert.equal((await api.call('POST', '/job-roles', { token: manager, body: { name: 'Designer' } })).status, 403);
    assert.equal((await api.call('GET', '/job-roles', { token: dev })).status, 200);
  });

  test('roles are given per employee or per role, and an employee can have more than one', async () => {
    let r = await api.call('PUT', `/employees/${devId}/job-roles`, { token: owner, body: { roleIds: [devRole.id] } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.body.map((x: any) => x.name), ['مطور']);
    r = await api.call('PUT', `/job-roles/${writerRole.id}/members`, { token: owner, body: { employeeIds: [writerId, devId] } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.members.length, 2);
    const roles = (await api.call('GET', `/employees/${devId}/job-roles`, { token: owner })).body;
    assert.deepEqual(roles.map((x: any) => x.name).sort(), ['كاتب محتوى', 'مطور']);
    assert.equal((await api.call('PUT', `/employees/${devId}/job-roles`, { token: manager, body: { roleIds: [] } })).status, 403);
    // Writer only for the developer again.
    await api.call('PUT', `/employees/${devId}/job-roles`, { token: owner, body: { roleIds: [devRole.id] } });
  });

  test('editing a role keeps the keys of the questions it already had', async () => {
    const fields = [...devRole.reportFields, { label: 'ساعات مراجعة الكود', type: 'number' }];
    const r = await api.call('PATCH', `/job-roles/${devRole.id}`, { token: owner, body: { reportFields: fields } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.reportFields[0].key, devRole.reportFields[0].key);
    assert.equal(r.body.reportFields.length, 3);
    devRole = r.body;
  });
});

describe('daily reports', () => {
  let devReportId: string;

  test("an employee sees their roles' questions and writes today's report", async () => {
    const me = (await api.call('GET', '/reports/me', { token: dev })).body;
    assert.equal(me.today, today);
    assert.equal(me.template.length, 3);
    const [tasks, pr] = me.template;
    // A required question left empty, a bad link, an unknown field.
    assert.equal((await api.call('PUT', `/reports/me/${today}`, { token: dev, body: { summary: 'Worked on the login page' } })).status, 400);
    assert.equal((await api.call('PUT', `/reports/me/${today}`, { token: dev, body: { summary: 'Worked', answers: { [tasks.id]: 'x', [pr.id]: 'not a link' } } })).status, 400);
    assert.equal((await api.call('PUT', `/reports/me/${today}`, { token: dev, body: { summary: 'Worked', answers: { [tasks.id]: 'x', 'nope.key': 1 } } })).status, 400);
    const r = await api.call('PUT', `/reports/me/${today}`, {
      token: dev,
      body: { summary: 'Finished the login page', answers: { [tasks.id]: 'Login, reset password', [pr.id]: 'https://git.example/pr/12' }, blockers: 'Waiting for the API key', tomorrow: 'Profile page', hours: 7.5 },
    });
    assert.equal(r.status, 200, r.text);
    devReportId = r.body.id;
    assert.equal(r.body.answers.length, 2);
    assert.equal(r.body.answers[0].roleName, 'مطور');
    assert.equal(r.body.hours, 7.5);
    // Writing again the same day corrects it rather than adding another.
    const again = await api.call('PUT', `/reports/me/${today}`, { token: dev, body: { summary: 'Finished the login page and tests', answers: { [tasks.id]: 'Login' } } });
    assert.equal(again.body.id, devReportId);
  });

  test('no reports for the future or more than 3 days back', async () => {
    assert.equal((await api.call('PUT', `/reports/me/${addDays(today, 1)}`, { token: writer, body: { summary: 'Tomorrow', answers: {} } })).status, 400);
    assert.equal((await api.call('PUT', `/reports/me/${addDays(today, -4)}`, { token: writer, body: { summary: 'Old one' } })).status, 400);
    const past = await api.call('PUT', `/reports/me/${addDays(today, -1)}`, { token: writer, body: { summary: 'Wrote two articles', answers: { [`${writerRole.id}.${writerRole.reportFields[0].key}`]: '1800' } } });
    assert.equal(past.status, 200, past.text);
    assert.equal(past.body.answers[0].value, 1800);
    assert.equal((await api.call('PUT', `/reports/me/${today}`, { token: owner, body: { summary: 'Owner without an employee record' } })).status, 403);
  });

  test("the manager sees the team's day: who wrote and who has not", async () => {
    const r = await api.call('GET', '/reports/team', { token: manager });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.body.reports.map((x: any) => x.employeeName), ['Dina Dev']);
    assert.deepEqual(r.body.missing.map((x: any) => x.fullName), ['Walid Writer']);
    assert.deepEqual(r.body.missing[0].roles, ['كاتب محتوى']);
    // HR sees everyone, and can filter by role.
    const all = (await api.call('GET', '/reports/team', { token: owner })).body;
    assert.equal(all.missing.length, 3);
    const writers = (await api.call('GET', `/reports/team?roleId=${writerRole.id}`, { token: owner })).body;
    assert.deepEqual(writers.missing.map((x: any) => x.fullName), ['Walid Writer']);
    assert.equal((await api.call('GET', '/reports/team', { token: dev })).status, 403);
  });

  test("another team's manager or employee cannot read the reports", async () => {
    assert.equal((await api.call('GET', `/reports?employeeId=${devId}`, { token: outsider })).status, 403);
    assert.equal((await api.call('GET', `/reports?employeeId=${devId}`, { token: manager })).body.length, 1);
    assert.equal((await api.call('POST', `/reports/${devReportId}/review`, { token: outsider, body: {} })).status, 403);
    assert.ok(outsiderId);
  });

  test('the manager reviews it; the employee is told and can no longer change it', async () => {
    const r = await api.call('POST', `/reports/${devReportId}/review`, { token: manager, body: { note: 'شغل حلو' } });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.reviewedByName, 'Mona Manager');
    const n = await api.call('GET', '/notifications', { token: dev });
    assert.ok(n.body.items.some((x: any) => x.link === 'reports' && x.bodyAr.includes('شغل حلو')), n.text);
    assert.equal((await api.call('PUT', `/reports/me/${today}`, { token: dev, body: { summary: 'Changed after review', answers: {} } })).status, 409);
    const mine = (await api.call('GET', '/reports/me', { token: dev })).body;
    assert.equal(mine.reports[0].reviewNote, 'شغل حلو');
  });

  test('deleting a role keeps the answers already written', async () => {
    assert.equal((await api.call('DELETE', `/job-roles/${devRole.id}`, { token: owner })).status, 200);
    const h = (await api.call('GET', `/reports?employeeId=${devId}`, { token: owner })).body;
    assert.equal(h[0].answers[0].roleName, 'مطور');
    assert.deepEqual(h[0].roles, []);
  });
});
