/** Shapes returned by the Basma API (apps/api). */
export type Role = 'owner' | 'hr' | 'accountant' | 'manager' | 'employee';

export interface SessionUser {
  id: string;
  companyId: string;
  fullName: string;
  email: string;
  role: Role;
  locale: 'ar' | 'en';
  employeeId: string | null;
  twoFactorEnabled: boolean;
  twoFactorRecommended: boolean;
}

export type LoginResponse = { accessToken: string; user: SessionUser } | { twoFactorRequired: true };

export interface CompanySettings {
  dailyDivisor: number;
  hoursPerDay: number;
  workStart: string;
  workEnd: string;
  graceMinutes: number;
  weekendDays: number[];
  geofence: { lat: number; lng: number; radiusM: number } | null;
  requireGeofence: boolean;
  casualLeaveDaysPerYear: number;
}

export interface Company {
  id: string;
  name: string;
  nameEn: string | null;
  commercialRegister: string | null;
  taxCardNumber: string | null;
  insuranceNumber: string | null;
  country: string;
  settings: CompanySettings;
}

export interface Department {
  id: string;
  name: string;
  employeeCount: number;
}

export interface Employee {
  id: string;
  userId: string | null;
  code: string;
  fullName: string;
  fullNameEn: string | null;
  nationalId: string | null;
  phone: string | null;
  email: string | null;
  birthDate: string | null;
  gender: 'male' | 'female' | null;
  hasDisability: boolean;
  hazardousWork: boolean;
  departmentId: string | null;
  departmentName: string | null;
  managerId: string | null;
  managerName: string | null;
  jobTitle: string | null;
  hireDate: string;
  basicSalary?: number;
  allowances?: number;
  insurableWage?: number | null;
  bankName?: string | null;
  bankAccount?: string | null;
  status: 'active' | 'terminated';
  terminationDate: string | null;
  terminationType: string | null;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  employeeName?: string;
  workDate: string;
  checkIn: string | null;
  checkOut: string | null;
  method: string | null;
  withinGeofence: boolean | null;
  lateMinutes: number;
  workedMinutes: number;
}

export interface AttendanceToday {
  date: string;
  total: number;
  present: number;
  late: number;
  stillIn: number;
  onLeave: number;
  absent: number;
}

export type LeaveType = 'annual' | 'casual' | 'sick' | 'unpaid' | 'maternity' | 'other';
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface LeaveRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  type: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
  reason: string | null;
  status: LeaveStatus;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
}

export interface LeaveBalance {
  employeeId: string;
  employeeName?: string;
  employeeCode?: string;
  jobTitle?: string | null;
  year: number;
  entitlement: number;
  used: number;
  pending: number;
  available: number;
  casualLimit: number;
  casualUsed: number;
  sickDaysUsed?: number;
}

export interface Warning {
  code: 'BELOW_MINIMUM_WAGE' | 'INSURABLE_WAGE_CAPPED' | 'INSURABLE_WAGE_RAISED_TO_MINIMUM' | 'RULE_NEEDS_REVIEW';
  message: string;
}

export interface PayrollLine {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  paidDays: number;
  fixedPay: number;
  unpaidLeaveDays: number;
  unpaidLeaveDeduction: number;
  overtime: number;
  bonus: number;
  gross: number;
  insurableWage: number;
  employeeInsurance: number;
  employerInsurance: number;
  incomeTax: number;
  martyrsFund: number;
  otherDeductions: number;
  totalDeductions: number;
  net: number;
  costToCompany: number;
  warnings: Warning[];
}

export interface PayrollTotals {
  employees: number;
  gross: number;
  employeeInsurance: number;
  employerInsurance: number;
  incomeTax: number;
  martyrsFund: number;
  otherDeductions: number;
  net: number;
  costToCompany: number;
  warnings: number;
}

export interface PayrollRun {
  id: string;
  period: string;
  status: 'draft' | 'approved';
  totals: PayrollTotals;
  createdAt: string;
  updatedAt: string;
  approvedAt: string | null;
  adjustments: PayrollAdjustment[];
  lines?: PayrollLine[];
}

/** One-off inputs for one employee in one month. */
export interface PayrollAdjustment {
  employeeId: string;
  overtimeDayHours?: number;
  overtimeNightHours?: number;
  overtimeRestDayHours?: number;
  bonus?: number;
  otherDeductions?: number;
}

export type TerminationType = 'resignation' | 'fixed_term_ended' | 'economic' | 'court_dismissal' | 'retirement' | 'death_or_disability';

export interface Settlement {
  employeeId: string;
  unusedLeaveDays: number;
  lines: Array<{ key: 'final_salary' | 'leave_balance' | 'severance' | 'employee_insurance' | 'income_tax' | 'martyrs_fund' | 'advances'; amount: number }>;
  serviceYears: number;
  severanceMonths: number;
  net: number;
  warnings: Warning[];
}

export interface RuleEntry {
  kind: string;
  from: string;
  source: string;
  needsReview: boolean;
  data: Record<string, unknown>;
}
