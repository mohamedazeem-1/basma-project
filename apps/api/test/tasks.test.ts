import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetDatabase, startApi, type TestApi } from './setup.ts';

let api: TestApi;
const t: Record<string, string> = {};
const id: Record<string, string> = {};
const PASSWORD = 'correct-horse-battery';
let task: any;

const call = (who: string, method: string, path: string, body?: unknown) => api.call(method, path, { token: t[who]!, ...(body ? { body } : {}) } as any);
const alerts = async (who: string) => (await call(who, 'GET', '/notifications')).body.items.filter((n: any) => n.link === 'tasks');

before(async () => {
  await resetDatabase();
  api = await startApi();
  const register = async (n: string) =>
    (await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: `Task Co ${n}`, ownerName: 'Owner', email: `owner${n}@task.test`, password: PASSWORD } })).body.accessToken;
  t.owner = await register('1');
  t.stranger = await register('2');
  const hire = async (key: string, role: string, extra: Record<string, unknown> = {}) => {
    const email = `${key}@task.test`;
    const r = await call('owner', 'POST', '/employees', { code: key.toUpperCase(), fullName: `Emp ${key}`, hireDate: '2024-01-01', basicSalary: 9000, ...extra, login: { email, password: PASSWORD, role } });
    assert.equal(r.status, 201, r.text);
    id[key] = r.body.id;
    t[key] = (await api.call('POST', '/auth/login', { body: { email, password: PASSWORD } })).body.accessToken;
  };
  await hire('manager', 'manager');
  await hire('dev', 'employee', { managerId: id.manager });
  await hire('other', 'employee');
});

after(() => api?.close());

describe('tasks', () => {
  test('a manager gives a task to their team only, and the employee is told', async () => {
    const r = await call('manager', 'POST', '/tasks', { employeeId: id.dev, title: 'عدّل صفحة الدفع', project: 'موقع شركة النور', link: 'https://example.com/pay', priority: 'high', dueDate: '2026-12-20' });
    assert.equal(r.status, 201, r.text);
    task = r.body;
    assert.equal(task.status, 'todo');
    assert.equal(task.dueDate, '2026-12-20');
    assert.equal((await call('manager', 'POST', '/tasks', { employeeId: id.other, title: 'Not mine' })).status, 403);
    assert.equal((await call('owner', 'POST', '/tasks', { employeeId: id.other, title: 'From the owner' })).status, 201);
    assert.equal((await alerts('dev')).length, 1);
    assert.deepEqual((await call('manager', 'GET', '/tasks/options')).body.people.map((p: any) => p.fullName), ['Emp dev', 'Emp manager']);
    assert.deepEqual((await call('dev', 'GET', '/tasks/options')).body.projects, ['موقع شركة النور']);
  });

  test('an employee writes tasks for themselves only, and closes them alone', async () => {
    assert.equal((await call('dev', 'POST', '/tasks', { employeeId: id.other, title: 'Do my work' })).status, 403);
    const own = await call('dev', 'POST', '/tasks', { employeeId: id.dev, title: 'Read the docs' });
    assert.equal(own.status, 201, own.text);
    assert.equal((await call('dev', 'POST', `/tasks/${own.body.id}/move`, { status: 'done' })).status, 200);
    assert.equal((await call('dev', 'DELETE', `/tasks/${own.body.id}`)).status, 200);
  });

  test('nobody sees a task that is not theirs', async () => {
    for (const who of ['other', 'stranger']) {
      assert.equal((await call(who, 'GET', `/tasks/${task.id}`)).status, 404);
      assert.equal((await call(who, 'POST', `/tasks/${task.id}/move`, { status: 'doing' })).status, 404);
      assert.equal((await call(who, 'POST', `/tasks/${task.id}/comments`, { body: 'hi' })).status, 404);
      assert.equal((await call(who, 'DELETE', `/tasks/${task.id}`)).status, 404);
    }
    assert.equal((await call('other', 'GET', '/tasks?scope=team')).status, 403);
    assert.equal((await call('stranger', 'GET', '/tasks?scope=team')).body.length, 0);
    assert.equal((await call('manager', 'GET', '/tasks?scope=team')).body.length, 1);
    assert.equal((await call('owner', 'GET', '/tasks?scope=team')).body.length, 2);
    assert.equal((await call('dev', 'GET', '/tasks')).body.length, 1);
  });

  test('new → doing → review, sent back with a note, then accepted by the manager', async () => {
    const move = (who: string, status: string, note?: string) => call(who, 'POST', `/tasks/${task.id}/move`, { status, ...(note ? { note } : {}) });
    assert.equal((await move('dev', 'doing')).status, 200);
    assert.equal((await move('dev', 'doing')).status, 400);
    assert.equal((await move('dev', 'done')).status, 403);
    assert.equal((await move('dev', 'review')).status, 200);
    assert.equal((await alerts('manager')).length, 1);
    assert.equal((await move('manager', 'doing', 'الزرار لسه أزرق')).status, 200);
    assert.match((await alerts('dev'))[0].bodyAr, /الزرار لسه أزرق/);
    assert.equal((await move('dev', 'review')).status, 200);
    const done = await move('manager', 'done');
    assert.equal(done.status, 200);
    assert.ok(done.body.finishedAt);
    assert.equal((await move('dev', 'doing')).status, 403);
    const full = (await call('dev', 'GET', `/tasks/${task.id}`)).body;
    assert.deepEqual(full.events.map((e: any) => e.kind), ['todo', 'doing', 'review', 'doing', 'review', 'done']);
  });

  test('comments reach the other side; only the manager side edits or deletes', async () => {
    assert.equal((await call('dev', 'POST', `/tasks/${task.id}/comments`, { body: 'خلصت' })).status, 201);
    assert.match((await alerts('manager'))[0].bodyAr, /خلصت/);
    assert.equal((await call('dev', 'POST', `/tasks/${task.id}/comments`, { body: '   ' })).status, 400);
    assert.equal((await call('dev', 'PATCH', `/tasks/${task.id}`, { title: 'Easier' })).status, 403);
    assert.equal((await call('dev', 'DELETE', `/tasks/${task.id}`)).status, 403);
    const r = await call('manager', 'PATCH', `/tasks/${task.id}`, { dueDate: null, link: '', priority: 'low' });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.body.dueDate, null);
    assert.equal(r.body.link, null);
    assert.equal(r.body.project, 'موقع شركة النور');
    assert.equal((await call('manager', 'PATCH', `/tasks/${task.id}`, { link: 'javascript:alert(1)' })).status, 400);
    assert.equal((await call('manager', 'PATCH', `/tasks/${task.id}`, { employeeId: id.other })).status, 403);
    assert.equal((await call('manager', 'DELETE', `/tasks/${task.id}`)).status, 200);
  });
});
