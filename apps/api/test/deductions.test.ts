import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetDatabase, startApi, type TestApi } from './setup.ts';

let api: TestApi;
let owner: string;
let staff: string;
let aId: string;
let bId: string;
let loanId: string;
let advanceId: string;
let penaltyId: string;
let octRun: string;
const PASSWORD = 'correct-horse-battery';

before(async () => {
  await resetDatabase();
  api = await startApi();
  owner = (await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Loan Co', ownerName: 'Owner', email: 'owner@loan.test', password: PASSWORD } })).body.accessToken;
  const a = await api.call('POST', '/employees', {
    token: owner,
    body: { code: 'L-1', fullName: 'Amal', hireDate: '2025-01-01', basicSalary: 9000, insuranceNumber: '12345678', login: { email: 'amal@loan.test', password: PASSWORD, role: 'employee' } },
  });
  assert.equal(a.status, 201, a.text);
  aId = a.body.id;
  assert.equal(a.body.insuranceNumber, '12345678');
  bId = (await api.call('POST', '/employees', { token: owner, body: { code: 'L-2', fullName: 'Basem', hireDate: '2026-06-01', basicSalary: 8000 } })).body.id;
  staff = (await api.call('POST', '/auth/login', { body: { email: 'amal@loan.test', password: PASSWORD } })).body.accessToken;
});
after(async () => api?.close());

describe('loans and penalties', () => {
  test('a loan in instalments and an advance; the law warning on a large instalment', async () => {
    const l = await api.call('POST', '/loans', { token: owner, body: { employeeId: aId, kind: 'loan', amount: 3000, installments: 3, startPeriod: '2026-10' } });
    assert.equal(l.status, 201, l.text);
    assert.equal(l.body.installment, 1000);
    assert.equal(l.body.remaining, 3000);
    assert.deepEqual(l.body.warnings.map((w: any) => w.code), ['LOAN_OVER_10_PERCENT']);
    loanId = l.body.id;
    const a = await api.call('POST', '/loans', { token: owner, body: { employeeId: aId, kind: 'advance', amount: 500, startPeriod: '2026-10' } });
    assert.equal(a.body.installment, 500);
    advanceId = a.body.id;
    assert.equal((await api.call('POST', '/loans', { token: owner, body: { employeeId: aId, kind: 'loan', amount: 100, startPeriod: '2026-10' } })).status, 400, 'instalments required');
  });

  test('penalties warn when not investigated and over five days a month', async () => {
    const p = await api.call('POST', '/penalties', { token: owner, body: { employeeId: aId, incidentDate: '2026-10-05', reason: 'Left the site early', days: 2, investigated: false } });
    assert.equal(p.status, 201, p.text);
    assert.equal(p.body.period, '2026-10');
    assert.deepEqual(p.body.warnings.map((w: any) => w.code), ['NOT_INVESTIGATED']);
    penaltyId = p.body.id;
    const q = await api.call('POST', '/penalties', { token: owner, body: { employeeId: aId, incidentDate: '2026-10-12', reason: 'Damaged equipment', amount: 1200, investigated: true } });
    assert.deepEqual(q.body.warnings.map((w: any) => w.code), ['PENALTY_OVER_MONTH_LIMIT']);
    assert.equal((await api.call('POST', '/penalties', { token: owner, body: { employeeId: aId, incidentDate: '2026-10-12', reason: 'Both', days: 1, amount: 10, investigated: true } })).status, 400);
  });

  test('employees see their own loans and penalties only', async () => {
    assert.equal((await api.call('GET', '/loans', { token: staff })).status, 403);
    assert.equal((await api.call('GET', '/loans/me', { token: staff })).body.length, 2);
    assert.equal((await api.call('GET', '/penalties/me', { token: staff })).body.length, 2);
  });

  test('payroll takes the instalments and caps penalties at five days', async () => {
    const r = await api.call('POST', '/payroll/runs', { token: owner, body: { period: '2026-10' } });
    assert.equal(r.status, 200, r.text);
    octRun = r.body.id;
    const a = r.body.lines.find((l: any) => l.employeeId === aId);
    assert.equal(a.loanDeduction, 1500);
    assert.equal(a.penaltyDeduction, 1500, '5 days × 300');
    assert.equal(a.penaltyDays, 5);
    assert.ok(a.warnings.some((w: any) => w.code === 'PENALTY_CAPPED'));
    assert.equal(a.otherDeductions, 0);
    assert.equal(Math.round((a.gross - a.employeeInsurance - a.incomeTax - a.martyrsFund - 3000) * 100) / 100, a.net);

    // Recalculating does not take the instalment twice.
    await api.call('POST', '/payroll/runs', { token: owner, body: { period: '2026-10' } });
    const loans = (await api.call('GET', `/loans?employeeId=${aId}`, { token: owner })).body;
    assert.equal(loans.find((l: any) => l.id === loanId).pending, 1000);
    assert.equal(loans.find((l: any) => l.id === loanId).paid, 0);

    assert.equal((await api.call('POST', `/payroll/runs/${octRun}/approve`, { token: owner })).status, 200);
    const after = (await api.call('GET', `/loans?employeeId=${aId}`, { token: owner })).body;
    assert.deepEqual([after.find((l: any) => l.id === loanId).remaining, after.find((l: any) => l.id === advanceId).remaining], [2000, 0]);
    assert.equal((await api.call('POST', `/penalties/${penaltyId}/cancel`, { token: owner })).status, 409, 'month approved');
  });

  test('the next month takes the next instalment only', async () => {
    const r = await api.call('POST', '/payroll/runs', { token: owner, body: { period: '2026-11' } });
    const a = r.body.lines.find((l: any) => l.employeeId === aId);
    assert.deepEqual([a.loanDeduction, a.penaltyDeduction], [1000, 0]);
    const c = await api.call('POST', `/loans/${loanId}/cancel`, { token: owner });
    assert.equal(c.body.status, 'cancelled');
    const again = await api.call('POST', '/payroll/runs', { token: owner, body: { period: '2026-11' } });
    assert.equal(again.body.lines.find((l: any) => l.employeeId === aId).loanDeduction, 0);
  });
});

describe('insurance and tax files', () => {
  test('the monthly insurance file lists each insurance number and both shares', async () => {
    const draft = (await api.call('GET', '/payroll/runs', { token: owner })).body.find((r: any) => r.period === '2026-11');
    assert.equal((await api.call('GET', `/payroll/runs/${draft.id}/insurance-file`, { token: owner })).status, 409);
    const f = await api.call('GET', `/payroll/runs/${octRun}/insurance-file`, { token: owner });
    assert.equal(f.status, 200, f.text);
    const lines = f.text.replace(/^﻿/, '').trim().split('\r\n');
    assert.equal(lines.length, 3);
    assert.match(lines[1]!, /"L-1","Amal","","12345678","9000.00","990.00","1687.50","2677.50",""/);
    assert.match(lines[2]!, /missing insurance number/);
  });

  test('the quarterly salary tax file sums the approved months', async () => {
    const f = await api.call('GET', '/payroll/tax-file?year=2026&quarter=4', { token: owner });
    assert.equal(f.status, 200, f.text);
    assert.match(f.text, /"TOTAL"/);
    assert.match(f.text, /"L-1","Amal","","1"/);
    assert.equal((await api.call('GET', '/payroll/tax-file?year=2026&quarter=1', { token: owner })).status, 409);
  });
});

describe('annual raise and salary history', () => {
  test('the minimum is 3% of the insurable wage after a year of service', async () => {
    const c = await api.call('GET', '/raises/annual?date=2026-12-01', { token: owner });
    assert.equal(c.status, 200, c.text);
    const a = c.body.find((x: any) => x.employeeId === aId);
    const b = c.body.find((x: any) => x.employeeId === bId);
    assert.deepEqual([a.eligible, a.minimumRaise, a.raisedThisYear], [true, 270, false]);
    assert.equal(b.eligible, false);
  });

  test('raises below the minimum or for new staff are refused; a valid one updates pay and history', async () => {
    assert.equal((await api.call('POST', '/raises/annual', { token: owner, body: { effectiveDate: '2026-12-01', items: [{ employeeId: aId, amount: 200 }] } })).status, 400);
    assert.equal((await api.call('POST', '/raises/annual', { token: owner, body: { effectiveDate: '2026-12-01', items: [{ employeeId: bId, amount: 500 }] } })).status, 400);
    const ok = await api.call('POST', '/raises/annual', { token: owner, body: { effectiveDate: '2026-12-01', items: [{ employeeId: aId, amount: 300 }] } });
    assert.equal(ok.status, 201, ok.text);
    assert.equal((await api.call('GET', `/employees/${aId}`, { token: owner })).body.basicSalary, 9300);
    await api.call('PATCH', `/employees/${aId}`, { token: owner, body: { allowances: 500 } });
    const h = await api.call('GET', `/employees/${aId}/salary-history`, { token: staff });
    assert.equal(h.status, 200, h.text);
    assert.deepEqual(h.body.map((x: any) => x.kind).sort(), ['adjustment', 'annual_raise']);
    assert.equal((await api.call('GET', `/employees/${bId}/salary-history`, { token: staff })).status, 403);
    const c = await api.call('GET', '/raises/annual?date=2026-12-02', { token: owner });
    assert.equal(c.body.find((x: any) => x.employeeId === aId).raisedThisYear, true);
  });
});
