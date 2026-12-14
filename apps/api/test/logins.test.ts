import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetDatabase, startApi, type TestApi } from './setup.ts';

let api: TestApi;
const PASSWORD = 'correct-horse-battery';
const NEW = 'another-long-password';
let owner: string;
let hr: string;
let other: string;
const ids: Record<string, string> = {};

const login = (email: string, password = PASSWORD) => api.call('POST', '/auth/login', { body: { email, password } });
async function signIn(email: string, password = PASSWORD): Promise<string> {
  const r = await login(email, password);
  assert.equal(r.status, 200, r.text);
  return r.body.accessToken;
}
const register = async (name: string) =>
  (await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: name, ownerName: 'Owner', email: `owner@${name}.test`, password: PASSWORD } })).body.accessToken as string;
async function employee(code: string, role?: string): Promise<string> {
  const r = await api.call('POST', '/employees', {
    token: owner,
    body: { code, fullName: `Person ${code}`, hireDate: '2024-01-01', basicSalary: 9000, ...(role ? { login: { email: `${code}@logins.test`, password: PASSWORD, role } } : {}) },
  });
  assert.equal(r.status, 201, r.text);
  return (ids[code] = r.body.id);
}

before(async () => {
  await resetDatabase();
  api = await startApi();
  owner = await register('logins');
  other = await register('stranger');
  for (const [c, r] of [['hr1', 'hr'], ['hr2', 'hr'], ['worker', 'employee'], ['late']] as Array<[string, string?]>) await employee(c, r);
  hr = await signIn('hr1@logins.test');
});
after(async () => api?.close());

describe('employee sign-ins', () => {
  test('an employee hired without an account gets one later', async () => {
    assert.deepEqual((await api.call('GET', `/employees/${ids.late}/login`, { token: hr })).body, { login: null });
    const r = await api.call('POST', `/employees/${ids.late}/login`, { token: hr, body: { email: 'late@logins.test', password: PASSWORD } });
    assert.equal(r.status, 201, r.text);
    assert.deepEqual(r.body.login, { email: 'late@logins.test', role: 'employee', active: true, twoFactorEnabled: false, canManage: true });
    const me = await api.call('GET', '/employees/me', { token: await signIn('late@logins.test') });
    assert.equal(me.body.id, ids.late);
    assert.equal((await api.call('POST', `/employees/${ids.late}/login`, { token: hr, body: { email: 'x@logins.test', password: PASSWORD } })).status, 409);
  });

  test('an email in use is refused in plain words', async () => {
    const id = await employee('taken');
    const r = await api.call('POST', `/employees/${id}/login`, { token: hr, body: { email: 'WORKER@logins.test', password: PASSWORD } });
    assert.equal(r.status, 409);
    assert.equal(r.body.message, 'This email is already registered.');
    const u = await api.call('PATCH', `/employees/${ids.late}/login`, { token: hr, body: { email: 'worker@logins.test' } });
    assert.equal(u.status, 409);
  });

  test('a new role works at the next sign-in and ends the old session', async () => {
    const old = await signIn('worker@logins.test');
    const r = await api.call('PATCH', `/employees/${ids.worker}/login`, { token: hr, body: { role: 'manager' } });
    assert.equal(r.status, 200, r.text);
    assert.equal((await api.call('GET', '/auth/me', { token: old })).status, 401);
    assert.equal((await login('worker@logins.test')).body.user.role, 'manager');
  });

  test('a stopped account cannot sign in until it is turned on', async () => {
    const old = await signIn('worker@logins.test');
    await api.call('PATCH', `/employees/${ids.worker}/login`, { token: hr, body: { active: false } });
    assert.equal((await api.call('GET', '/auth/me', { token: old })).status, 401);
    assert.equal((await login('worker@logins.test')).status, 401);
    assert.equal((await api.call('POST', `/employees/${ids.worker}/login/password`, { token: hr, body: { password: NEW } })).status, 400);
    await api.call('PATCH', `/employees/${ids.worker}/login`, { token: hr, body: { active: true } });
    assert.equal((await login('worker@logins.test')).status, 200);
  });

  test('HR sets a new password for someone who forgot theirs', async () => {
    const old = await signIn('worker@logins.test');
    assert.equal((await api.call('POST', `/employees/${ids.worker}/login/password`, { token: hr, body: { password: 'short' } })).status, 400);
    const r = await api.call('POST', `/employees/${ids.worker}/login/password`, { token: hr, body: { password: NEW } });
    assert.equal(r.status, 200, r.text);
    assert.equal((await api.call('GET', '/auth/me', { token: old })).status, 401);
    assert.equal((await login('worker@logins.test')).status, 401);
    const token = await signIn('worker@logins.test', NEW);
    const n = await api.call('GET', '/notifications', { token });
    assert.match(n.text, /HR set a new password for you/);
  });

  test('HR cannot touch the owner, other HR accounts or its own, nor hand out the HR role', async () => {
    const pass = (id: string, token = hr) => api.call('POST', `/employees/${id}/login/password`, { token, body: { password: NEW } });
    assert.equal((await pass(ids.hr2)).status, 403);
    assert.equal((await pass(ids.hr1)).status, 403);
    assert.equal((await api.call('PATCH', `/employees/${ids.hr2}/login`, { token: hr, body: { active: false } })).status, 403);
    assert.equal((await api.call('PATCH', `/employees/${ids.worker}/login`, { token: hr, body: { role: 'hr' } })).status, 403);
    assert.equal((await api.call('PATCH', `/employees/${ids.worker}/login`, { token: hr, body: { role: 'owner' } })).status, 400);
    const add = await api.call('POST', '/employees', { token: hr, body: { code: 'sneaky', fullName: 'Sneaky One', hireDate: '2024-01-01', basicSalary: 1, login: { email: 'sneaky@logins.test', password: PASSWORD, role: 'hr' } } });
    assert.equal(add.status, 403);
    assert.equal((await api.call('GET', `/employees/${ids.hr2}/login`, { token: hr })).body.login.canManage, false);
    assert.equal((await pass(ids.hr2, owner)).status, 200);
  });

  test('nobody else can see or change sign-ins, and other companies cannot find them', async () => {
    const worker = await signIn('worker@logins.test', NEW);
    assert.equal((await api.call('GET', `/employees/${ids.late}/login`, { token: worker })).status, 403);
    assert.equal((await api.call('POST', `/employees/${ids.late}/login/password`, { token: worker, body: { password: NEW } })).status, 403);
    assert.equal((await api.call('GET', `/employees/${ids.late}/login`, { token: other })).status, 404);
    assert.equal((await api.call('POST', `/employees/${ids.late}/login/password`, { token: other, body: { password: NEW } })).status, 404);
  });

  test('someone who left stays stopped', async () => {
    await api.call('POST', `/employees/${ids.late}/terminate`, { token: hr, body: { lastDay: '2026-01-31', terminationType: 'resignation' } });
    const r = await api.call('PATCH', `/employees/${ids.late}/login`, { token: hr, body: { active: true } });
    assert.equal(r.status, 400, r.text);
    assert.equal((await login('late@logins.test')).status, 401);
  });

  test('every change is in the audit log, without the password', async () => {
    const r = await api.call('GET', `/audit?entity=employee&entityId=${ids.worker}`, { token: owner });
    assert.match(r.text, /login\.password/);
    assert.match(r.text, /login\.update/);
    assert.ok(!r.text.includes(NEW));
  });
});
