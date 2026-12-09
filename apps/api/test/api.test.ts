import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { pg, resetDatabase, startApi, type TestApi } from './setup.ts';

let api: TestApi;
const PASSWORD = 'correct-horse-battery';

async function register(company: string, email: string) {
  const r = await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: company, ownerName: `Owner ${company}`, email, password: PASSWORD } });
  assert.equal(r.status, 201, r.text);
  return r.body as { accessToken: string; user: { companyId: string } };
}

async function login(email: string): Promise<string> {
  const r = await api.call('POST', '/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(r.status, 200, r.text);
  return r.body.accessToken;
}

before(async () => {
  await resetDatabase();
  api = await startApi();
});
after(async () => api?.close());

describe('auth', () => {
  test('health is public', async () => {
    assert.equal((await api.call('GET', '/health')).status, 200);
  });

  test('register, login, me; wrong password and duplicate email are refused', async () => {
    const reg = await register('Auth Co', 'owner@auth.test');
    const me = await api.call('GET', '/auth/me', { token: reg.accessToken });
    assert.equal(me.status, 200);
    assert.equal(me.body.role, 'owner');
    assert.equal(me.body.twoFactorRecommended, true);

    assert.equal((await api.call('POST', '/auth/login', { body: { email: 'owner@auth.test', password: 'wrong-password' } })).status, 401);
    assert.equal((await api.call('POST', '/auth/login', { body: { email: 'nobody@auth.test', password: PASSWORD } })).status, 401);
    const dup = await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Other Co', ownerName: 'Other Owner', email: 'OWNER@auth.test', password: PASSWORD } });
    assert.equal(dup.status, 409);
    assert.equal((await api.call('GET', '/employees')).status, 401);
  });

  test('two-factor sign-in', async () => {
    const { totp } = await import('../dist/auth/totp.js');
    const reg = await register('TwoFA Co', 'owner@2fa.test');
    const setup = await api.call('POST', '/auth/2fa/setup', { token: reg.accessToken });
    assert.equal(setup.status, 200);
    assert.match(setup.body.otpauthUrl, /^otpauth:\/\/totp\//);
    assert.equal((await api.call('POST', '/auth/2fa/enable', { token: reg.accessToken, body: { code: '000000' } })).status, 400);
    assert.equal((await api.call('POST', '/auth/2fa/enable', { token: reg.accessToken, body: { code: totp(setup.body.secret) } })).status, 200);

    const step1 = await api.call('POST', '/auth/login', { body: { email: 'owner@2fa.test', password: PASSWORD } });
    assert.deepEqual(step1.body, { twoFactorRequired: true });
    const step2 = await api.call('POST', '/auth/login', { body: { email: 'owner@2fa.test', password: PASSWORD, totpCode: totp(setup.body.secret) } });
    assert.equal(step2.status, 200);
    assert.ok(step2.body.accessToken);
  });
});

describe('multi-tenancy and roles', () => {
  let a: string, b: string, aEmployeeId: string, companyA: string, companyB: string;

  before(async () => {
    const ra = await register('Alpha', 'owner@alpha.test');
    const rb = await register('Beta', 'owner@beta.test');
    a = ra.accessToken;
    b = rb.accessToken;
    companyA = ra.user.companyId;
    companyB = rb.user.companyId;
    const e = await api.call('POST', '/employees', {
      token: a,
      body: { code: 'A-001', fullName: 'أحمد علي', nationalId: '29001010100015', hireDate: '2020-01-01', basicSalary: 12000 },
    });
    assert.equal(e.status, 201, e.text);
    assert.equal(e.body.birthDate, '1990-01-01');
    assert.equal(e.body.gender, 'male');
    aEmployeeId = e.body.id;
  });

  test("a company cannot see another company's employees through the API", async () => {
    assert.equal((await api.call('GET', '/employees', { token: b })).body.length, 0);
    assert.equal((await api.call('GET', `/employees/${aEmployeeId}`, { token: b })).status, 404);
    assert.equal((await api.call('PATCH', `/employees/${aEmployeeId}`, { token: b, body: { jobTitle: 'x' } })).status, 404);
  });

  test('row-level security holds at the database level for the API role', async () => {
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    try {
      const role = await c.query(`select rolsuper, rolbypassrls from pg_roles where rolname = current_user`);
      assert.deepEqual(role.rows[0], { rolsuper: false, rolbypassrls: false });
      // No company set: nothing is visible.
      assert.equal((await c.query('select count(*) from employees')).rows[0].count, 0);
      await c.query('begin');
      await c.query(`select set_config('app.company_id', $1, true)`, [companyB]);
      assert.equal((await c.query('select count(*) from employees where id = $1', [aEmployeeId])).rows[0].count, 0);
      // Writing a row for another company is refused.
      await assert.rejects(
        c.query(`insert into departments (company_id, name) values ($1, 'x')`, [companyA]),
        (err: { code?: string }) => err.code === '42501',
      );
      await c.query('rollback');
      // Rule entries in force are frozen, whoever connects (only the admin panel writes new ones).
      await assert.rejects(c.query(`delete from rule_entries`), (err: { code?: string }) => err.code === '23514');
      await assert.rejects(c.query(`update rule_changes set note = 'x'`), (err: { code?: string }) => err.code === '42501');
    } finally {
      await c.end();
    }
  });

  test('invalid national ID is refused', async () => {
    const r = await api.call('POST', '/employees', { token: a, body: { code: 'A-002', fullName: 'X', nationalId: '29013450100015', hireDate: '2020-01-01', basicSalary: 9000 } });
    assert.equal(r.status, 400);
  });

  test('employees and managers only see what their role allows', async () => {
    const mgr = await api.call('POST', '/employees', {
      token: a,
      body: { code: 'A-010', fullName: 'Manager', hireDate: '2019-01-01', basicSalary: 20000, login: { email: 'mgr@alpha.test', password: PASSWORD, role: 'manager' } },
    });
    assert.equal(mgr.status, 201, mgr.text);
    const staff = await api.call('POST', '/employees', {
      token: a,
      body: { code: 'A-011', fullName: 'Staff', hireDate: '2021-01-01', basicSalary: 9000, managerId: mgr.body.id, login: { email: 'staff@alpha.test', password: PASSWORD } },
    });
    assert.equal(staff.status, 201, staff.text);

    const staffToken = await login('staff@alpha.test');
    const own = await api.call('GET', '/employees', { token: staffToken });
    assert.deepEqual(own.body.map((e: { code: string }) => e.code), ['A-011']);
    assert.equal(own.body[0].basicSalary, 9000);
    assert.equal((await api.call('POST', '/employees', { token: staffToken, body: { code: 'Z', fullName: 'Z', hireDate: '2020-01-01', basicSalary: 1 } })).status, 403);
    assert.equal((await api.call('GET', '/payroll/runs', { token: staffToken })).status, 403);
    assert.equal((await api.call('GET', `/employees/${aEmployeeId}`, { token: staffToken })).status, 404);

    const mgrToken = await login('mgr@alpha.test');
    const team = await api.call('GET', '/employees', { token: mgrToken });
    assert.deepEqual(team.body.map((e: { code: string }) => e.code).sort(), ['A-010', 'A-011']);
    const report = team.body.find((e: { code: string }) => e.code === 'A-011');
    assert.equal(report.basicSalary, undefined, 'managers do not see their team’s pay');
  });
});

describe('attendance', () => {
  let hr: string, emp: string, empId: string;

  before(async () => {
    hr = (await register('Gamma', 'owner@gamma.test')).accessToken;
    const patch = await api.call('PATCH', '/company', {
      token: hr,
      body: { settings: { geofence: { lat: 30.0444, lng: 31.2357, radiusM: 200 }, requireGeofence: true, workStart: '09:00', graceMinutes: 15 } },
    });
    assert.equal(patch.status, 200, patch.text);
    const e = await api.call('POST', '/employees', {
      token: hr,
      body: { code: 'G-1', fullName: 'Punch', hireDate: '2022-01-01', basicSalary: 9000, login: { email: 'emp@gamma.test', password: PASSWORD } },
    });
    empId = e.body.id;
    emp = await login('emp@gamma.test');
    await api.call('POST', '/attendance/consent', { token: emp, body: { granted: true } });
  });

  test('GPS check-in inside the geofence; outside is refused when required', async () => {
    const out = await api.call('POST', '/attendance/check-in', { token: emp, body: { method: 'gps', lat: 30.1, lng: 31.3 } });
    assert.equal(out.status, 422);
    const ok = await api.call('POST', '/attendance/check-in', { token: emp, body: { method: 'gps', lat: 30.0445, lng: 31.2358, clientRef: 'gps-1' } });
    assert.equal(ok.status, 200, ok.text);
    assert.equal(ok.body.record.withinGeofence, true);
    const again = await api.call('POST', '/attendance/check-in', { token: emp, body: { method: 'gps', lat: 30.0445, lng: 31.2358, clientRef: 'gps-1' } });
    assert.equal(again.body.created, false);
  });

  test('rotating QR check-out', async () => {
    assert.equal((await api.call('GET', '/attendance/qr', { token: emp })).status, 403);
    const qr = await api.call('GET', '/attendance/qr', { token: hr });
    assert.equal((await api.call('POST', '/attendance/check-out', { token: emp, body: { method: 'qr', qrToken: 'forged.token' } })).status, 422);
    const ok = await api.call('POST', '/attendance/check-out', { token: emp, body: { method: 'qr', qrToken: qr.body.token } });
    assert.equal(ok.status, 200, ok.text);
    assert.ok(ok.body.record.checkOut);
  });

  test('offline sync is idempotent and reports bad events', async () => {
    // Two days ago, 06:00Z → 14:00Z: the same working day in Cairo.
    const day = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    const t1 = `${day}T06:00:00.000Z`;
    const t2 = `${day}T14:00:00.000Z`;
    const old = new Date(Date.now() - 20 * 86_400_000).toISOString();
    const events = [
      { kind: 'out', at: t2, method: 'gps', lat: 30.0444, lng: 31.2357, clientRef: 'off-2' },
      { kind: 'in', at: t1, method: 'gps', lat: 30.0444, lng: 31.2357, clientRef: 'off-1' },
      { kind: 'in', at: old, method: 'gps', lat: 30.0444, lng: 31.2357, clientRef: 'off-old' },
    ];
    const first = await api.call('POST', '/attendance/sync', { token: emp, body: { events } });
    assert.equal(first.status, 200, first.text);
    assert.deepEqual(first.body.results.map((r: { status: string }) => r.status), ['rejected', 'created', 'created']);
    const second = await api.call('POST', '/attendance/sync', { token: emp, body: { events } });
    assert.deepEqual(second.body.results.map((r: { status: string }) => r.status), ['rejected', 'duplicate', 'duplicate']);
    const list = await api.call('GET', '/attendance', { token: emp });
    const rec = list.body.find((r: { checkIn: string | null }) => r.checkIn === t1);
    assert.equal(rec.workedMinutes, 480);
  });

  test('late minutes use Cairo time and the grace period', async () => {
    // 2026-11-10 07:40Z = 09:40 in Cairo (UTC+2): 40 minutes late. 15:10Z out = 450 minutes worked.
    await api.call('POST', '/attendance/manual', { token: hr, body: { employeeId: empId, kind: 'in', at: '2026-11-10T07:40:00Z' } });
    const r = await api.call('POST', '/attendance/manual', { token: hr, body: { employeeId: empId, kind: 'out', at: '2026-11-10T15:10:00Z' } });
    assert.equal(r.body.record.workDate, '2026-11-10');
    assert.equal(r.body.record.lateMinutes, 40);
    assert.equal(r.body.record.workedMinutes, 450);
    // 09:10 is inside the 15-minute grace period.
    const g = await api.call('POST', '/attendance/manual', { token: hr, body: { employeeId: empId, kind: 'in', at: '2026-11-11T07:10:00Z' } });
    assert.equal(g.body.record.lateMinutes, 0);
  });

  test('dashboard summary for today', async () => {
    const t = await api.call('GET', '/attendance/today', { token: hr });
    assert.equal(t.status, 200);
    assert.equal(t.body.total, 1);
    assert.equal(t.body.present, 1);
  });
});

describe('leave', () => {
  let hr: string, emp: string, mgr: string, empId: string;

  before(async () => {
    hr = (await register('Delta', 'owner@delta.test')).accessToken;
    const m = await api.call('POST', '/employees', {
      token: hr,
      body: { code: 'D-1', fullName: 'Boss', hireDate: '2015-01-01', basicSalary: 25000, login: { email: 'mgr@delta.test', password: PASSWORD, role: 'manager' } },
    });
    const e = await api.call('POST', '/employees', {
      token: hr,
      body: { code: 'D-2', fullName: 'Worker', nationalId: '29001010100015', hireDate: '2020-01-01', basicSalary: 10000, managerId: m.body.id, login: { email: 'emp@delta.test', password: PASSWORD } },
    });
    empId = e.body.id;
    emp = await login('emp@delta.test');
    mgr = await login('mgr@delta.test');
  });

  test('balance comes from the labour-law rule pack (21 days after the first year)', async () => {
    const b = await api.call('GET', '/leave/balance/me?year=2026', { token: emp });
    assert.equal(b.status, 200, b.text);
    assert.equal(b.body.entitlement, 21);
    assert.equal(b.body.available, 21);
  });

  test('request, overlap, approval by the manager, balance', async () => {
    // Sun 2026-12-13 … Thu 2026-12-17 = 5 working days (Fri/Sat are rest days).
    const r = await api.call('POST', '/leave/requests', { token: emp, body: { type: 'annual', startDate: '2026-12-13', endDate: '2026-12-19' } });
    assert.equal(r.status, 201, r.text);
    assert.equal(r.body.days, 5);
    assert.equal((await api.call('POST', '/leave/requests', { token: emp, body: { type: 'sick', startDate: '2026-12-15', endDate: '2026-12-15' } })).status, 409);
    assert.equal((await api.call('POST', `/leave/requests/${r.body.id}/approve`, { token: emp, body: {} })).status, 403);
    const ok = await api.call('POST', `/leave/requests/${r.body.id}/approve`, { token: mgr, body: {} });
    assert.equal(ok.status, 200, ok.text);
    assert.equal(ok.body.status, 'approved');
    const b = await api.call('GET', `/leave/balance/${empId}?year=2026`, { token: hr });
    assert.equal(b.body.used, 5);
    assert.equal(b.body.available, 16);
  });

  test('HR sees everyone’s balances; employees cannot', async () => {
    const all = await api.call('GET', '/leave/balances?year=2026', { token: hr });
    assert.equal(all.status, 200, all.text);
    assert.deepEqual(all.body.map((b: { employeeCode: string }) => b.employeeCode), ['D-1', 'D-2']);
    assert.equal(all.body.find((b: { employeeCode: string }) => b.employeeCode === 'D-1').entitlement, 30, '10+ years of service');
    assert.equal((await api.call('GET', '/leave/balances', { token: emp })).status, 403);
  });

  test('more than the balance is refused', async () => {
    const r = await api.call('POST', '/leave/requests', { token: emp, body: { type: 'annual', startDate: '2026-01-04', endDate: '2026-02-26' } });
    assert.equal(r.status, 422);
  });
});

describe('payroll — November 2026 reference run (design W-PayrollEG)', () => {
  let owner: string, runId: string;
  const salaries = [30000, 22000, 15000, 12000, 9500, 8500];

  before(async () => {
    owner = (await register('Payroll Co', 'owner@payroll.test')).accessToken;
    for (const [i, s] of salaries.entries()) {
      const r = await api.call('POST', '/employees', {
        token: owner,
        body: {
          code: `P-${i + 1}`,
          fullName: `Employee ${i + 1}`,
          hireDate: '2020-01-01',
          basicSalary: s,
          bankName: 'CIB',
          bankAccount: `EG38001900050000000026310${i}`,
          ...(i === 0 ? { login: { email: 'p1@payroll.test', password: PASSWORD } } : {}),
        },
      });
      assert.equal(r.status, 201, r.text);
    }
  });

  test('totals match the payroll engine reference figures', async () => {
    const r = await api.call('POST', '/payroll/runs', { token: owner, body: { period: '2026-11' } });
    assert.equal(r.status, 200, r.text);
    runId = r.body.id;
    assert.equal(r.body.status, 'draft');
    const t = r.body.totals;
    assert.equal(t.employees, 6);
    assert.equal(t.gross, 97000);
    assert.equal(t.employeeInsurance, 8624);
    assert.equal(t.incomeTax, 10841.68);
    assert.equal(t.martyrsFund, 48.5);
    assert.equal(t.net, 77485.82);
    assert.equal(t.employerInsurance, 14700);
    const first = r.body.lines.find((l: { employeeCode: string }) => l.employeeCode === 'P-1');
    assert.equal(first.insurableWage, 16700);
    assert.equal(first.net, 23457.16);
  });

  test('overtime, bonus and deductions are applied on recalculation', async () => {
    const run = await api.call('GET', `/payroll/runs/${runId}`, { token: owner });
    const p6 = run.body.lines.find((l: { employeeCode: string }) => l.employeeCode === 'P-6');
    const r = await api.call('POST', '/payroll/runs', {
      token: owner,
      body: { period: '2026-11', adjustments: [{ employeeId: p6.employeeId, overtimeDayHours: 10, otherDeductions: 500 }] },
    });
    const line = r.body.lines.find((l: { employeeCode: string }) => l.employeeCode === 'P-6');
    // 8,500 / 30 / 8 = 35.4167 per hour × 1.35 × 10 h = 478.13
    assert.equal(line.overtime, 478.13);
    assert.equal(line.gross, 8978.13);
    assert.equal(line.otherDeductions, 500);
    assert.deepEqual(r.body.adjustments, [{ employeeId: p6.employeeId, overtimeDayHours: 10, otherDeductions: 500 }]);
  });

  test('approval locks the run; employee sees the payslip; bank file exports', async () => {
    assert.equal((await api.call('GET', `/payroll/runs/${runId}/bank-file`, { token: owner })).status, 409);
    assert.equal((await api.call('POST', `/payroll/runs/${runId}/approve`, { token: owner })).status, 200);
    assert.equal((await api.call('POST', '/payroll/runs', { token: owner, body: { period: '2026-11' } })).status, 409);

    const emp = await login('p1@payroll.test');
    const slips = await api.call('GET', '/payroll/payslips/me', { token: emp });
    assert.equal(slips.status, 200);
    assert.equal(slips.body.length, 1);
    assert.equal(slips.body[0].period, '2026-11');
    assert.equal(slips.body[0].net, 23457.16);

    const csv = await api.call('GET', `/payroll/runs/${runId}/bank-file`, { token: owner });
    assert.equal(csv.status, 200);
    assert.match(csv.text, /"P-1","Employee 1","","CIB","EG380019000500000000263100","23457.16"/);
  });

  test('a partial first month is paid per day', async () => {
    const r = await api.call('POST', '/employees', { token: owner, body: { code: 'P-7', fullName: 'New Joiner', hireDate: '2026-12-16', basicSalary: 9000 } });
    assert.equal(r.status, 201);
    const run = await api.call('POST', '/payroll/runs', { token: owner, body: { period: '2026-12' } });
    const line = run.body.lines.find((l: { employeeCode: string }) => l.employeeCode === 'P-7');
    // 16 calendar days × 9,000 / 30
    assert.equal(line.paidDays, 16);
    assert.equal(line.fixedPay, 4800);
    assert.equal(line.warnings.some((w: { code: string }) => w.code === 'BELOW_MINIMUM_WAGE'), false);
  });

  test('economic termination settlement preview', async () => {
    const list = await api.call('GET', '/employees', { token: owner });
    const p4 = list.body.find((e: { code: string }) => e.code === 'P-4');
    const r = await api.call('POST', `/payroll/settlement/${p4.id}`, {
      token: owner,
      body: { lastDay: '2026-12-31', terminationType: 'economic', unusedLeaveDays: 0, finalMonthDaysWorked: 0 },
    });
    assert.equal(r.status, 200, r.text);
    // ~7 years: 5 × 1 + ~2 × 1.5 ≈ 8 months
    assert.ok(r.body.severanceMonths > 7.9 && r.body.severanceMonths < 8.1, String(r.body.severanceMonths));
  });
});
