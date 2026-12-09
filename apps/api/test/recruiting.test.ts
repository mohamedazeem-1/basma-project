import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetDatabase, startApi, type TestApi } from './setup.ts';

let api: TestApi;
let owner: string;
let other: string;
const PASSWORD = 'correct-horse-battery';
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');

async function register(company: string, email: string): Promise<string> {
  const r = await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: company, ownerName: `Owner ${company}`, email, password: PASSWORD } });
  assert.equal(r.status, 201, r.text);
  return r.body.accessToken;
}

async function apply(slug: string, jobId: string, fields: Record<string, string>, file: Buffer | null, name = 'cv.pdf') {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  if (file) form.append('cv', new Blob([file], { type: 'application/pdf' }), name);
  const res = await fetch(`${api.url}/api/v1/careers/${slug}/jobs/${jobId}/apply`, { method: 'POST', body: form });
  return { status: res.status, body: await res.json().catch(() => null) };
}

before(async () => {
  await resetDatabase();
  api = await startApi();
  owner = await register('Hiring Co', 'owner@hiring.test');
  other = await register('Other Hiring Co', 'owner@other-hiring.test');
});
after(async () => api?.close());

describe('recruiting', () => {
  let jobId: string;
  let candidateId: string;

  test('jobs: create a draft, publish it, see counts', async () => {
    const bad = await api.call('POST', '/recruiting/jobs', { token: owner, body: { title: 'X', experienceMin: 5, experienceMax: 2 } });
    assert.equal(bad.status, 400);

    const r = await api.call('POST', '/recruiting/jobs', {
      token: owner,
      body: { title: 'مطوّر Angular', location: 'المعادي', contractType: 'open_ended', description: 'لوحة تحكم', experienceMin: 2, experienceMax: 5 },
    });
    assert.equal(r.status, 201, r.text);
    assert.equal(r.body.status, 'draft');
    assert.equal(r.body.publishedAt, null);
    jobId = r.body.id;

    const open = await api.call('PATCH', `/recruiting/jobs/${jobId}`, { token: owner, body: { status: 'open' } });
    assert.equal(open.status, 200, open.text);
    assert.ok(open.body.publishedAt);
  });

  test('careers page: public, by slug, only open jobs; another tenant cannot see the job', async () => {
    assert.equal((await api.call('GET', '/careers/hiring-co')).status, 404);
    const bad = await api.call('PATCH', '/company', { token: owner, body: { slug: 'Bad Slug!' } });
    assert.equal(bad.status, 400);
    const slug = await api.call('PATCH', '/company', { token: owner, body: { slug: 'hiring-co', settings: { careers: { aboutAr: 'بنبني برامج', aboutEn: 'We build software' } } } });
    assert.equal(slug.status, 200, slug.text);
    assert.equal(slug.body.slug, 'hiring-co');
    assert.equal((await api.call('PATCH', '/company', { token: other, body: { slug: 'hiring-co' } })).status, 409);

    const page = await api.call('GET', '/careers/hiring-co');
    assert.equal(page.status, 200);
    assert.equal(page.body.company.aboutEn, 'We build software');
    assert.deepEqual(page.body.jobs.map((j: any) => j.id), [jobId]);
    assert.equal(page.body.jobs[0].salary, undefined);

    assert.equal((await api.call('GET', `/recruiting/jobs/${jobId}`, { token: other })).status, 404);
  });

  test('apply: needs consent and a real PDF; a second application with the same email replaces the CV', async () => {
    const fields = { fullName: 'رنا مجدي', phone: '01012345678', email: 'rana@example.com', consent: 'true', yearsExperience: '4' };
    assert.equal((await apply('hiring-co', jobId, { ...fields, consent: 'false' }, PDF)).status, 400);
    assert.equal((await apply('hiring-co', jobId, fields, null)).status, 400);
    assert.equal((await apply('hiring-co', jobId, fields, Buffer.from('MZ not a pdf'), 'cv.pdf')).status, 400);
    assert.equal((await apply('nope-co', jobId, fields, PDF)).status, 404);

    const ok = await apply('hiring-co', jobId, fields, PDF);
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal((await apply('hiring-co', jobId, fields, PDF)).status, 201);

    const list = await api.call('GET', `/recruiting/jobs/${jobId}/candidates`, { token: owner });
    assert.equal(list.body.length, 1);
    const c = list.body[0];
    assert.equal(c.source, 'careers');
    assert.equal(c.hasCv, true);
    assert.ok(c.consentAt);
    candidateId = c.id;

    const cv = await fetch(`${api.url}/api/v1/recruiting/candidates/${candidateId}/cv`, { headers: { authorization: `Bearer ${owner}` } });
    assert.equal(cv.status, 200);
    assert.equal(cv.headers.get('content-type'), 'application/pdf');
    assert.ok(Buffer.from(await cv.arrayBuffer()).subarray(0, 5).equals(Buffer.from('%PDF-')));
    assert.equal((await fetch(`${api.url}/api/v1/recruiting/candidates/${candidateId}/cv`, { headers: { authorization: `Bearer ${other}` } })).status, 404);
  });

  test('pipeline: stages, interviews with ratings, offer with an estimated net', async () => {
    assert.equal((await api.call('POST', `/recruiting/candidates/${candidateId}/stage`, { token: owner, body: { stage: 'screening' } })).status, 200);
    assert.equal((await api.call('POST', `/recruiting/candidates/${candidateId}/stage`, { token: owner, body: { stage: 'hired' } })).status, 400);
    await api.call('POST', `/recruiting/candidates/${candidateId}/stage`, { token: owner, body: { stage: 'interview' } });
    await api.call('POST', `/recruiting/candidates/${candidateId}/events`, { token: owner, body: { kind: 'interview', title: 'مقابلة HR', rating: 4.5 } });
    const after2 = await api.call('POST', `/recruiting/candidates/${candidateId}/events`, { token: owner, body: { kind: 'interview', title: 'مقابلة فنية', rating: 4.8 } });
    assert.equal(after2.body.rating, 4.7);

    const hireEarly = await api.call('POST', `/recruiting/candidates/${candidateId}/hire`, { token: owner, body: { code: 'N-100' } });
    assert.equal(hireEarly.status, 400);

    const offer = await api.call('PUT', `/recruiting/candidates/${candidateId}/offer`, {
      token: owner,
      body: { jobTitle: 'مطوّر Angular', contractType: 'open_ended', startDate: '2027-01-03', probationMonths: 3, basicSalary: 12000, allowances: 3000, status: 'sent' },
    });
    assert.equal(offer.status, 200, offer.text);
    assert.equal(offer.body.stage, 'offer');
    const est = offer.body.offer.estimate;
    assert.equal(est.gross, 15000);
    assert.ok(est.net > 0 && est.net < 15000);
    assert.equal(Math.round((est.gross - est.employeeInsurance - est.incomeTax - est.martyrsFund) * 100) / 100, est.net);

    const fixed = await api.call('PUT', `/recruiting/candidates/${candidateId}/offer`, {
      token: owner,
      body: { jobTitle: 'x', contractType: 'fixed_term', startDate: '2027-01-03', probationMonths: 3, basicSalary: 1 },
    });
    assert.equal(fixed.status, 400);

    const detail = await api.call('GET', `/recruiting/candidates/${candidateId}`, { token: owner });
    assert.ok(detail.body.events.some((e: any) => e.kind === 'offer' && e.title === 'sent'));

    const summary = await api.call('GET', '/recruiting/summary', { token: owner });
    assert.equal(summary.body.openJobs, 1);
    assert.equal(summary.body.offersPending, 1);
  });

  test('hire: creates the employee from the offer, opens onboarding, closes the filled job', async () => {
    await api.call('PUT', `/recruiting/candidates/${candidateId}/offer`, {
      token: owner,
      body: { jobTitle: 'مطوّر Angular', contractType: 'open_ended', startDate: '2027-01-03', probationMonths: 3, basicSalary: 12000, allowances: 3000, status: 'accepted' },
    });
    const hire = await api.call('POST', `/recruiting/candidates/${candidateId}/hire`, { token: owner, body: { code: 'N-100', nationalId: '29801010123456' } });
    assert.equal(hire.status, 201, hire.text);
    const emp = await api.call('GET', `/employees/${hire.body.employeeId}`, { token: owner });
    assert.equal(emp.body.fullName, 'رنا مجدي');
    assert.equal(emp.body.hireDate, '2027-01-03');
    assert.equal(Number(emp.body.basicSalary), 12000);
    assert.equal(emp.body.phone, '01012345678');

    const again = await api.call('POST', `/recruiting/candidates/${candidateId}/hire`, { token: owner, body: { code: 'N-101' } });
    assert.equal(again.status, 409);

    const ob = await api.call('GET', `/onboarding/${hire.body.employeeId}`, { token: owner });
    assert.equal(ob.status, 200);
    assert.ok(ob.body.total >= 10);
    assert.ok(ob.body.tasks.find((t: any) => t.code === 'salary').doneAt);
    // National ID 2980101… is a man born 1998: the military certificate is on the list.
    assert.ok(ob.body.tasks.some((t: any) => t.code === 'doc_military'));
    const contract = ob.body.tasks.find((t: any) => t.code === 'contract');
    assert.equal(contract.dueDate, '2027-01-02');

    const tick = await api.call('PATCH', `/onboarding/tasks/${contract.id}`, { token: owner, body: { done: true } });
    assert.equal(tick.status, 200);
    assert.ok(tick.body.doneAt);
    assert.equal((await api.call('PATCH', `/onboarding/tasks/${contract.id}`, { token: other, body: { done: true } })).status, 404);

    const job = await api.call('GET', `/recruiting/jobs/${jobId}`, { token: owner });
    assert.equal(job.body.status, 'closed');
    assert.equal(job.body.counts.hired, 1);
    assert.equal((await api.call('DELETE', `/recruiting/candidates/${candidateId}`, { token: owner })).status, 400);
  });

  test('erase a candidate on request; employees cannot reach recruiting', async () => {
    const j = await api.call('POST', '/recruiting/jobs', { token: owner, body: { title: 'محاسب', status: 'open' } });
    const c = await api.call('POST', `/recruiting/jobs/${j.body.id}/candidates`, { token: owner, body: { fullName: 'سارة', source: 'linkedin' } });
    assert.equal(c.status, 201);
    assert.equal((await api.call('DELETE', `/recruiting/candidates/${c.body.id}`, { token: owner })).status, 204);
    assert.equal((await api.call('GET', `/recruiting/candidates/${c.body.id}`, { token: owner })).status, 404);

    await api.call('POST', '/employees', {
      token: owner,
      body: { code: 'E-1', fullName: 'موظف', hireDate: '2026-01-01', basicSalary: 8000, login: { email: 'emp@hiring.test', password: PASSWORD } },
    });
    const emp = (await api.call('POST', '/auth/login', { body: { email: 'emp@hiring.test', password: PASSWORD } })).body.accessToken;
    assert.equal((await api.call('GET', '/recruiting/jobs', { token: emp })).status, 403);
  });
});
