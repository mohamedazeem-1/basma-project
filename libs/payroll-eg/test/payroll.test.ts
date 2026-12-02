import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMonthlyPayroll,
  calculateSettlement,
  economicSeveranceMonths,
  annualLeaveDays,
  overtimePay,
  minimumAnnualRaise,
} from '../src/index.ts';

const NOV_2026 = '2026-11-28';

// Reference cases: the November 2026 payroll shown in the design (W-PayrollEG).
const cases = [
  { gross: 30000, ins: 16700, si: 1837, tax: 4690.84, martyrs: 15, net: 23457.16, er: 3131.25 },
  { gross: 22000, ins: 16700, si: 1837, tax: 2890.84, martyrs: 11, net: 17261.16, er: 3131.25 },
  { gross: 15000, ins: 15000, si: 1650, tax: 1482.5, martyrs: 7.5, net: 11860, er: 2812.5 },
  { gross: 12000, ins: 12000, si: 1320, tax: 948.5, martyrs: 6, net: 9725.5, er: 2250 },
  { gross: 9500, ins: 9500, si: 1045, tax: 503.5, martyrs: 4.75, net: 7946.75, er: 1781.25 },
  { gross: 8500, ins: 8500, si: 935, tax: 325.5, martyrs: 4.25, net: 7235.25, er: 1593.75 },
];

for (const c of cases) {
  test(`monthly payroll — gross ${c.gross}`, () => {
    const r = calculateMonthlyPayroll({ date: NOV_2026, gross: c.gross });
    assert.equal(r.insurableWage, c.ins);
    assert.equal(r.employeeInsurance, c.si);
    assert.equal(r.incomeTax, c.tax);
    assert.equal(r.martyrsFund, c.martyrs);
    assert.equal(r.net, c.net);
    assert.equal(r.employerInsurance, c.er);
  });
}

test('payroll run totals match the design', () => {
  const rs = cases.map((c) => calculateMonthlyPayroll({ date: NOV_2026, gross: c.gross }));
  const sum = (k: 'gross' | 'employeeInsurance' | 'incomeTax' | 'martyrsFund' | 'net' | 'employerInsurance') =>
    Math.round(rs.reduce((s, r) => s + r[k], 0) * 100) / 100;
  assert.equal(sum('gross'), 97000);
  assert.equal(sum('employeeInsurance'), 8624);
  assert.equal(sum('incomeTax'), 10841.68);
  assert.equal(sum('martyrsFund'), 48.5);
  assert.equal(sum('net'), 77485.82);
  assert.equal(sum('employerInsurance'), 14700);
});

test('insurable wage is capped and floored', () => {
  assert.equal(calculateMonthlyPayroll({ date: NOV_2026, gross: 30000 }).warnings.some((w) => w.code === 'INSURABLE_WAGE_CAPPED'), true);
  const low = calculateMonthlyPayroll({ date: NOV_2026, gross: 7000, insurableWage: 2000 });
  assert.equal(low.insurableWage, 2700);
  assert.equal(low.employeeInsurance, 297);
});

test('minimum wage warning follows the effective date', () => {
  const dec = calculateMonthlyPayroll({ date: '2026-12-28', gross: 8000 });
  const jan = calculateMonthlyPayroll({ date: '2027-01-28', gross: 8000 });
  assert.equal(dec.warnings.some((w) => w.code === 'BELOW_MINIMUM_WAGE'), false);
  assert.equal(jan.warnings.some((w) => w.code === 'BELOW_MINIMUM_WAGE'), true);
});

test('no tax below the exempt amount', () => {
  // (5000 − 550) × 12 − 20,000 = 33,400 → inside the 0% bracket
  assert.equal(calculateMonthlyPayroll({ date: NOV_2026, gross: 5000 }).incomeTax, 0);
});

test('resignation settlement — Karim Samy (design W-Offboarding)', () => {
  const r = calculateSettlement({
    terminationType: 'resignation',
    serviceStart: '2024-03-05',
    lastDay: '2026-12-15',
    monthlyWage: 12000,
    finalMonthDaysWorked: 15,
    unusedLeaveDays: 9,
    outstandingAdvances: 1500,
  });
  const line = (k: string) => r.lines.find((l) => l.key === k)?.amount;
  assert.equal(line('final_salary'), 6000);
  assert.equal(line('leave_balance'), 3600);
  assert.equal(line('severance'), 0);
  assert.equal(line('employee_insurance'), -660);
  assert.equal(line('income_tax'), -34);
  assert.equal(line('martyrs_fund'), -3);
  assert.equal(line('advances'), -1500);
  assert.equal(r.net, 7403);
});

test('economic termination: 1 month/year for 5 years, then 1.5', () => {
  assert.equal(economicSeveranceMonths(5, '2026-12-01'), 5);
  assert.equal(economicSeveranceMonths(10, '2026-12-01'), 12.5);
  assert.equal(economicSeveranceMonths(2, '2026-12-01'), 2);
});

test('annual leave entitlement', () => {
  const d = '2026-12-01';
  assert.equal(annualLeaveDays({ date: d, completedYears: 0 }), 15);
  assert.equal(annualLeaveDays({ date: d, completedYears: 1 }), 21);
  assert.equal(annualLeaveDays({ date: d, completedYears: 10 }), 30);
  assert.equal(annualLeaveDays({ date: d, completedYears: 3, hasDisability: true }), 45);
  assert.equal(annualLeaveDays({ date: d, completedYears: 3, hazardous: true }), 28);
});

test('overtime premiums', () => {
  const basis = { monthlyWage: 12000 }; // 400/day, 50/hour
  assert.equal(overtimePay(2, 'day', basis, NOV_2026), 135);
  assert.equal(overtimePay(1, 'night', basis, NOV_2026), 85);
  assert.equal(overtimePay(8, 'restDay', basis, NOV_2026), 800);
});

test('minimum annual raise is 3% of the insurable wage', () => {
  assert.equal(minimumAnnualRaise(15000, NOV_2026), 450);
});
