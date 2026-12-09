import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetDatabase, startApi, type TestApi } from './setup.ts';

let api: TestApi;
let owner: string;
let staff: string;
let dayId: string;
let nightId: string;
let dayShift: string;
let nightShift: string;
const PASSWORD = 'correct-horse-battery';

async function punch(employeeId: string, kind: 'in' | 'out', at: string) {
  const r = await api.call('POST', '/attendance/manual', { token: owner, body: { employeeId, kind, at } });
  assert.equal(r.status, 201, r.text);
  return r.body.record;
}

before(async () => {
  await resetDatabase();
  api = await startApi();
  owner = (await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Shift Co', ownerName: 'Owner', email: 'owner@shift.test', password: PASSWORD } })).body.accessToken;
  const hire = async (code: string, name: string, login?: string) => {
    const r = await api.call('POST', '/employees', {
      token: owner,
      body: { code, fullName: name, hireDate: '2026-01-01', basicSalary: 12000, ...(login ? { login: { email: login, password: PASSWORD, role: 'employee' } } : {}) },
    });
    assert.equal(r.status, 201, r.text);
    return r.body.id as string;
  };
  dayId = await hire('W-1', 'Day Worker', 'day@shift.test');
  nightId = await hire('W-2', 'Night Guard');
  staff = (await api.call('POST', '/auth/login', { body: { email: 'day@shift.test', password: PASSWORD } })).body.accessToken;
});
after(async () => api?.close());

describe('shifts', () => {
  test('the law checks show before saving; employees cannot manage shifts', async () => {
    const c = await api.call('POST', '/shifts/check', { token: owner, body: { startTime: '07:00', endTime: '19:00', breakMinutes: 30, workDays: [0, 1, 2, 3, 4, 6] } });
    assert.equal(c.status, 200, c.text);
    assert.deepEqual(c.body.warnings.map((w: any) => w.code), ['WORK_OVER_8H', 'PRESENCE_OVER_10H', 'BREAK_TOO_SHORT', 'WEEK_OVER_48H']);
    assert.equal(c.body.workHours, 11.5);
    assert.equal((await api.call('POST', '/shifts', { token: staff, body: { name: 'X', startTime: '09:00', endTime: '17:00', breakMinutes: 60, graceMinutes: 15, workDays: [0] } })).status, 403);
  });

  test('create a day and a night shift and give them to employees', async () => {
    const d = await api.call('POST', '/shifts', { token: owner, body: { name: 'Office', startTime: '09:00', endTime: '17:00', breakMinutes: 60, graceMinutes: 15, workDays: [0, 1, 2, 3, 4] } });
    assert.equal(d.status, 201, d.text);
    assert.deepEqual(d.body.warnings, []);
    dayShift = d.body.id;
    const n = await api.call('POST', '/shifts', { token: owner, body: { name: 'Night', startTime: '22:00', endTime: '06:00', breakMinutes: 60, graceMinutes: 15, workDays: [0, 1, 2, 3, 4, 6] } });
    nightShift = n.body.id;
    assert.equal((await api.call('PATCH', `/employees/${dayId}`, { token: owner, body: { shiftId: dayShift } })).status, 200);
    const e = await api.call('PATCH', `/employees/${nightId}`, { token: owner, body: { shiftId: nightShift } });
    assert.equal(e.body.shiftName, 'Night');
    const list = await api.call('GET', '/shifts', { token: staff });
    assert.equal(list.body.find((s: any) => s.id === dayShift).employees, 1);
  });
});

describe('attendance against the shift', () => {
  test('late, day and night overtime on a working day', async () => {
    await punch(dayId, 'in', '2026-11-02T09:40:00+02:00');
    const r = await punch(dayId, 'out', '2026-11-02T20:30:00+02:00');
    assert.deepEqual(
      [r.dayType, r.lateMinutes, r.scheduledMinutes, r.overtimeDayMinutes, r.overtimeNightMinutes],
      ['work', 40, 420, 120, 90],
    );
    await punch(dayId, 'in', '2026-11-03T09:00:00+02:00');
    const short = await punch(dayId, 'out', '2026-11-03T17:20:00+02:00');
    assert.equal(short.overtimeDayMinutes, 0, 'under the 30-minute minimum');
  });

  test('a rest day is all rest-day overtime', async () => {
    await punch(dayId, 'in', '2026-11-07T10:00:00+02:00');
    const r = await punch(dayId, 'out', '2026-11-07T14:00:00+02:00');
    assert.deepEqual([r.dayType, r.overtimeRestMinutes, r.lateMinutes], ['rest', 240, 0]);
  });

  test('a night shift check-out after midnight stays on the day it started', async () => {
    await punch(nightId, 'in', '2026-11-04T22:05:00+02:00');
    const r = await punch(nightId, 'out', '2026-11-05T07:30:00+02:00');
    assert.equal(r.workDate, '2026-11-04');
    assert.deepEqual([r.lateMinutes, r.overtimeNightMinutes, r.overtimeDayMinutes, r.workedMinutes], [0, 60, 30, 565]);
  });
});

describe('holidays', () => {
  test('import the suggested list; a day worked on a holiday becomes rest-day overtime', async () => {
    await punch(dayId, 'in', '2026-11-10T09:00:00+02:00');
    await punch(dayId, 'out', '2026-11-10T13:00:00+02:00');
    const sug = await api.call('GET', '/holidays/suggested?year=2026', { token: owner });
    assert.ok(sug.body.holidays.length >= 15);
    const imp = await api.call('POST', '/holidays/import', { token: owner, body: { year: 2026 } });
    assert.equal(imp.status, 200, imp.text);
    assert.equal(imp.body.added, sug.body.holidays.length);
    assert.equal((await api.call('POST', '/holidays/import', { token: owner, body: { year: 2026 } })).body.added, 0, 'importing twice adds nothing');

    const h = await api.call('POST', '/holidays', { token: owner, body: { date: '2026-11-10', nameAr: 'إجازة بقرار', nameEn: 'Decree holiday' } });
    assert.equal(h.status, 201, h.text);
    const day = await api.call('GET', `/attendance?employeeId=${dayId}&from=2026-11-10&to=2026-11-10`, { token: owner });
    assert.deepEqual([day.body[0].dayType, day.body[0].overtimeRestMinutes], ['holiday', 240]);

    const team = await api.call('GET', '/attendance/team?date=2026-11-10', { token: owner });
    assert.equal(team.body.holiday.nameEn, 'Decree holiday');
    assert.equal(team.body.members.find((m: any) => m.employeeId === nightId).status, 'holiday');
    assert.equal(team.body.absent, 0);

    // Everyone can read the calendar (the app shows it).
    const mine = await api.call('GET', '/holidays?year=2026', { token: staff });
    assert.ok(mine.body.some((x: any) => x.date === '2026-11-10'));
  });

  test('leave days skip holidays and the shift’s rest days', async () => {
    await api.call('POST', '/holidays', { token: owner, body: { date: '2026-12-29', nameAr: 'تجربة', nameEn: 'Test' } });
    // Sun 27 – Sat Jan 2 would cross the year; Mon 28 – Thu 31 Dec: 4 working days minus the holiday.
    const r = await api.call('POST', '/leave/requests', { token: owner, body: { employeeId: dayId, type: 'annual', startDate: '2026-12-28', endDate: '2026-12-31' } });
    assert.equal(r.status, 201, r.text);
    assert.equal(r.body.days, 3);
  });
});

describe('rota', () => {
  test('seven working days in a row are flagged; a day off clears it', async () => {
    // Sun 15 – Thu 19 are working days on the shift; adding Fri 20 and Sat 21 makes seven.
    const put = await api.call('PUT', '/rota', {
      token: owner,
      body: { cells: [{ employeeId: dayId, date: '2026-11-20', shiftId: dayShift }, { employeeId: dayId, date: '2026-11-21', shiftId: dayShift }] },
    });
    assert.equal(put.status, 200, put.text);
    assert.equal(put.body.warnings[0].warnings[0].code, 'SEVEN_DAYS_IN_A_ROW');

    const off = await api.call('PUT', '/rota', { token: owner, body: { cells: [{ employeeId: dayId, date: '2026-11-18', off: true }] } });
    assert.deepEqual(off.body.warnings, []);
    const g = await api.call('GET', '/rota?from=2026-11-15&to=2026-11-21', { token: owner });
    const days = g.body.employees.find((e: any) => e.id === dayId).days;
    assert.deepEqual(days.map((d: any) => d.dayType), ['work', 'work', 'work', 'rest', 'work', 'work', 'work']);
    assert.equal(days[3].override, true);
    assert.equal((await api.call('GET', '/rota?from=2026-11-15&to=2026-11-21', { token: staff })).status, 403);
  });
});

describe('payroll from attendance', () => {
  test('overtime hours come from attendance; hand-entered hours win', async () => {
    const run = await api.call('POST', '/payroll/runs', { token: owner, body: { period: '2026-11' } });
    assert.equal(run.status, 200, run.text);
    const line = run.body.lines.find((l: any) => l.employeeId === dayId);
    // 2 day hours, 1.5 night hours, rest day (4h) + holiday (4h).
    assert.deepEqual([line.overtimeDayHours, line.overtimeNightHours, line.overtimeRestHours], [2, 1.5, 8]);
    assert.ok(line.overtime > 0);
    assert.equal(line.absentDays, 0, 'absence is not deducted unless the company turns it on');

    const manual = await api.call('POST', '/payroll/runs', { token: owner, body: { period: '2026-11', adjustments: [{ employeeId: dayId, overtimeDayHours: 5 }] } });
    const m = manual.body.lines.find((l: any) => l.employeeId === dayId);
    assert.deepEqual([m.overtimeDayHours, m.overtimeNightHours], [5, 1.5]);
  });

  test('absence deduction when the company turns it on', async () => {
    assert.equal((await api.call('PATCH', '/company', { token: owner, body: { settings: { deductAbsence: true } } })).status, 200);
    const run = await api.call('POST', '/payroll/runs', { token: owner, body: { period: '2026-11' } });
    const line = run.body.lines.find((l: any) => l.employeeId === dayId);
    // November on Sun–Thu: 22 days, minus the holiday on the 10th and the day off on the 18th,
    // plus Fri 20 and Sat 21 from the rota; present on the 2nd and 3rd → 20 absent.
    assert.equal(line.absentDays, 20);
    assert.equal(line.absenceDeduction, 8000);
    assert.equal((await api.call('PATCH', '/company', { token: owner, body: { settings: { overtimeFromAttendance: false, deductAbsence: false } } })).status, 200);
    const off = (await api.call('POST', '/payroll/runs', { token: owner, body: { period: '2026-11' } })).body.lines.find((l: any) => l.employeeId === dayId);
    assert.deepEqual([off.overtimeDayHours, off.overtime, off.absentDays], [0, 0, 0]);
  });
});
