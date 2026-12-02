/** The API shapes the mobile app uses (see apps/web/src/app/core/models.ts for the full set). */
export type Role = 'owner' | 'hr' | 'accountant' | 'manager' | 'employee';

export interface SessionUser {
  id: string;
  companyId: string;
  fullName: string;
  email: string;
  role: Role;
  locale: 'ar' | 'en';
  employeeId: string | null;
}

export type LoginResponse = { accessToken: string; user: SessionUser } | { twoFactorRequired: true };

export interface CompanySettings {
  workStart: string;
  workEnd: string;
  graceMinutes: number;
  weekendDays: number[];
  geofence: { lat: number; lng: number; radiusM: number } | null;
  requireGeofence: boolean;
}

export interface Company {
  id: string;
  name: string;
  nameEn: string | null;
  settings: CompanySettings;
}

export interface Employee {
  id: string;
  code: string;
  fullName: string;
  jobTitle: string | null;
  departmentName: string | null;
  managerName: string | null;
  hireDate: string;
  phone: string | null;
  email: string | null;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  workDate: string;
  checkIn: string | null;
  checkOut: string | null;
  method: string | null;
  withinGeofence: boolean | null;
  lateMinutes: number;
  workedMinutes: number;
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
  decisionNote: string | null;
  createdAt: string;
}

export interface LeaveBalance {
  year: number;
  entitlement: number;
  used: number;
  pending: number;
  available: number;
  casualLimit: number;
  casualUsed: number;
  sickDaysUsed?: number;
}

export interface Payslip {
  runId: string;
  period: string;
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
}

export interface PunchResult {
  record: AttendanceRecord;
  created: boolean;
}
