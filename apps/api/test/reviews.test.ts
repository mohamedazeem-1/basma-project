import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetDatabase, startApi, type TestApi } from './setup.ts';

let api: TestApi;
let owner: string;
let manager: string;
let staff: string;
let peer: string;
let outsider: string;
let staffId: string;
let cycleId: string;
let criteria: Array<{ key: string; label: string; weight: number }>;
const PASSWORD = 'correct-horse-battery';

const myReview = async (token: string) => {
  const r = await api.call('GET', '/reviews/me', { token });
  assert.equal(r.status, 200, r.text);
  return r.body[0];
};

before(async () => {
  await resetDatabase();
  api = await startApi();
  owner = (await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Review Co', ownerName: 'Owner', email: 'owner@rev.test', password: PASSWORD } })).body.accessToken;
  const hire = async (code: string, fullName: string, email: string, role: string, extra: Record<string, unknown> = {}) => {
    const r = await api.call('POST', '/employees', { token: owner, body: { code, fullName, hireDate: '2024-01-01', basicSalary: 9000, ...extra, login: { email, password: PASSWORD, role } } });
    assert.equal(r.status, 201, r.text);
    return r.body.id as string;
  };
  const managerId = await hire('M-1', 'Mona Manager', 'm@rev.test', 'manager');
  staffId = await hire('S-1', 'Sami Staff', 's@rev.test', 'employee', { managerId });
  await hire('S-2', 'Peer Two', 'p@rev.test', 'employee', { managerId });
  await hire('O-1', 'Omar Other', 'o@rev.test', 'employee');
  const login = async (email: string) => (await api.call('POST', '/auth/login', { body: { email, password: PASSWORD } })).body.accessToken as string;
  manager = await login('m@rev.test');
  staff = await login('s@rev.test');
  peer = await login('p@rev.test');
  outsider = await login('o@rev.test');
});

after(() => api?.close());

describe('performance reviews', () => {
  test('only HR opens a cycle; weights must add up to 100', async () => {
    const body = { name: 'H2 2026', periodStart: '2026-07-01', periodEnd: '2026-12-31', dueDate: '2027-01-15' };
    assert.equal((await api.call('POST', '/review-cycles', { token: manager, body })).status, 403);
    const bad = await api.call('POST', '/review-cycles', { token: owner, body: { ...body, criteria: [{ label: 'Quality', weight: 60 }, { label: 'Speed', weight: 30 }] } });
    assert.equal(bad.status, 400);

    const r = await api.call('POST', '/review-cycles', { token: owner, body });
    assert.equal(r.status, 201, r.text);
    cycleId = r.body.id;
    criteria = r.body.criteria;
    assert.equal(criteria.length, 5);
    assert.equal(criteria.reduce((n, c) => n + c.weight, 0), 100);

    const list = await api.call('GET', '/review-cycles', { token: owner });
    assert.equal(list.body[0].counts.total, 4);
    assert.equal(list.body[0].counts.self, 4);

    // The employee is told to rate themself, the manager to review the team.
    const n = await api.call('GET', '/notifications', { token: staff });
    assert.ok(n.body.items.some((x: { link: string }) => x.link === 'reviews'));
    const m = await api.call('GET', '/notifications', { token: manager });
    assert.ok(m.body.items.some((x: { titleEn: string }) => x.titleEn === 'Review your team'));
  });

  test('the employee rates themself; a draft first, then sends it', async () => {
    const mine = await myReview(staff);
    assert.equal(mine.status, 'self');
    assert.equal(mine.ratings, null);

    const draft = await api.call('PUT', `/reviews/${mine.id}/self`, { token: staff, body: { ratings: { [criteria[0]!.key]: 4 } } });
    assert.equal(draft.status, 200, draft.text);
    assert.equal(draft.body.status, 'self');

    const incomplete = await api.call('PUT', `/reviews/${mine.id}/self`, { token: staff, body: { ratings: { [criteria[0]!.key]: 4 }, submit: true } });
    assert.equal(incomplete.status, 400);
    const outOfRange = await api.call('PUT', `/reviews/${mine.id}/self`, { token: staff, body: { ratings: { [criteria[0]!.key]: 6 } } });
    assert.equal(outOfRange.status, 400);

    const all = Object.fromEntries(criteria.map((c) => [c.key, 4]));
    const sent = await api.call('PUT', `/reviews/${mine.id}/self`, { token: staff, body: { ratings: all, comment: 'Good half.', submit: true } });
    assert.equal(sent.status, 200, sent.text);
    assert.equal(sent.body.status, 'manager');
    assert.equal((await api.call('PUT', `/reviews/${mine.id}/self`, { token: staff, body: { ratings: all } })).status, 409);
  });

  test('others cannot see or write the review', async () => {
    const mine = await myReview(staff);
    assert.equal((await api.call('GET', `/reviews/${mine.id}`, { token: peer })).status, 404);
    assert.equal((await api.call('GET', `/reviews/${mine.id}`, { token: outsider })).status, 404);
    assert.equal((await api.call('PUT', `/reviews/${mine.id}/manager`, { token: peer, body: { ratings: {} } })).status, 403);
    assert.equal((await api.call('GET', '/review-cycles', { token: staff })).status, 403);
    assert.equal((await api.call('GET', `/reviews?employeeId=${staffId}`, { token: peer })).status, 403);
  });

  test('the manager reviews the team; the score is the weighted average', async () => {
    const team = await api.call('GET', '/reviews/team', { token: manager });
    assert.equal(team.status, 200, team.text);
    assert.equal(team.body.length, 2);
    const review = team.body.find((r: { employeeId: string }) => r.employeeId === staffId);
    assert.equal(review.selfComment, 'Good half.');

    // 5 on the first criterion (weight 30), 3 on the rest: (5·30 + 3·70) / 100 = 3.6
    const ratings = Object.fromEntries(criteria.map((c, i) => [c.key, { score: i === 0 ? 5 : 3, ...(i === 0 ? { note: 'Very careful work.' } : {}) }]));
    const half = await api.call('PUT', `/reviews/${review.id}/manager`, { token: manager, body: { ratings: { [criteria[0]!.key]: { score: 5 } }, submit: true } });
    assert.equal(half.status, 400);
    const done = await api.call('PUT', `/reviews/${review.id}/manager`, {
      token: manager,
      body: { ratings, strengths: 'Careful', improvements: 'Speed', goals: 'Lead a project', submit: true },
    });
    assert.equal(done.status, 200, done.text);
    assert.equal(done.body.status, 'hr');
    assert.equal(done.body.overall, 3.6);

    // Not shared yet: the employee still sees only their own part.
    const mine = await myReview(staff);
    assert.equal(mine.status, 'hr');
    assert.equal(mine.ratings, null);
    assert.equal(mine.overall, null);
    assert.equal(mine.strengths, null);
  });

  test('HR shares it; the employee reads it and confirms with a comment', async () => {
    const mine = await myReview(staff);
    assert.equal((await api.call('POST', `/reviews/${mine.id}/acknowledge`, { token: staff, body: {} })).status, 409);
    assert.equal((await api.call('POST', `/reviews/${mine.id}/share`, { token: manager })).status, 403);

    const shared = await api.call('POST', `/review-cycles/${cycleId}/share`, { token: owner });
    assert.equal(shared.status, 200, shared.text);
    assert.equal(shared.body.shared, 1);

    const seen = await myReview(staff);
    assert.equal(seen.status, 'shared');
    assert.equal(seen.overall, 3.6);
    assert.equal(seen.strengths, 'Careful');
    assert.equal(seen.ratings[criteria[0]!.key].note, 'Very careful work.');

    const ack = await api.call('POST', `/reviews/${mine.id}/acknowledge`, { token: staff, body: { comment: 'Thanks, agreed.' } });
    assert.equal(ack.status, 200, ack.text);
    assert.equal(ack.body.status, 'acknowledged');
    assert.equal((await api.call('POST', `/reviews/${mine.id}/acknowledge`, { token: staff, body: {} })).status, 409);

    const hist = await api.call('GET', `/reviews?employeeId=${staffId}`, { token: manager });
    assert.equal(hist.body[0].employeeComment, 'Thanks, agreed.');
  });

  test('a closed cycle cannot be changed', async () => {
    assert.equal((await api.call('POST', `/review-cycles/${cycleId}/close`, { token: owner })).status, 200);
    const peerReview = await myReview(peer);
    const r = await api.call('PUT', `/reviews/${peerReview.id}/self`, { token: peer, body: { ratings: {} } });
    assert.equal(r.status, 409);
    assert.equal((await api.call('POST', `/review-cycles/${cycleId}/close`, { token: owner })).status, 409);
  });

  test('reviews are part of the employee data export, without unshared manager notes', async () => {
    const r = await api.call('GET', `/employees/${staffId}/export`, { token: staff });
    assert.equal(r.status, 200, r.text);
    const data = typeof r.body === 'string' ? JSON.parse(r.body) : r.body;
    assert.equal(data.performanceReviews.length, 1);
    assert.equal(data.performanceReviews[0].strengths, 'Careful');
  });
});
