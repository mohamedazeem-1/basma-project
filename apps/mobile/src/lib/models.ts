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
  twoFactorEnabled?: boolean;
}

export type LoginResponse = { accessToken: string; user: SessionUser } | { twoFactorRequired: true };

export interface CompanySettings {
  workStart: string;
  workEnd: string;
  graceMinutes: number;
  weekendDays: number[];
  remoteWork?: boolean;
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
  departmentId?: string | null;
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
  selfieId?: string | null;
}

export type LeaveType = 'annual' | 'casual' | 'sick' | 'unpaid' | 'maternity' | 'hajj' | 'exam' | 'other';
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
  /** Two-level approval: the manager said yes, HR has not decided yet. */
  managerApprovedAt?: string | null;
  managerApprovedByName?: string | null;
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
  loanDeduction?: number;
  penaltyDays?: number;
  penaltyDeduction?: number;
  totalDeductions: number;
  net: number;
}

export interface PunchResult {
  record: AttendanceRecord;
  created: boolean;
}

export type NotificationCategory = 'requests' | 'pay' | 'onboarding' | 'documents' | 'people';

export interface AppNotification {
  id: string;
  category: NotificationCategory;
  titleAr: string;
  titleEn: string;
  bodyAr: string | null;
  bodyEn: string | null;
  /** Where a tap goes: 'requests', 'approvals', 'payslip:2026-11', 'documents', 'onboarding', 'resign'. */
  link: string | null;
  createdAt: string;
  read: boolean;
}

export interface OnboardingTask {
  id: string;
  phase: 'before' | 'documents' | 'first_week';
  owner: 'hr' | 'manager' | 'employee';
  code: string;
  titleAr: string;
  titleEn: string;
  dueDate: string | null;
  doneAt: string | null;
  doneByName: string | null;
  note: string | null;
}

export interface Onboarding {
  employeeId: string;
  employeeName: string;
  hireDate: string;
  jobTitle: string | null;
  managerName: string | null;
  tasks: OnboardingTask[];
}

export type DocumentKind = 'national_id' | 'qualification' | 'criminal_record' | 'military' | 'birth' | 'photos' | 'bank' | 'contract' | 'other';

export interface EmployeeDocument {
  id: string;
  kind: DocumentKind;
  fileName: string;
  mime: string;
  size: number;
  status: 'pending' | 'approved' | 'rejected';
  reviewNote: string | null;
  createdAt: string;
}

export interface Resignation {
  id: string;
  lastDay: string;
  reason: 'better_offer' | 'personal' | 'travel_study' | 'other' | null;
  note: string | null;
  status: 'pending' | 'accepted' | 'withdrawn';
  decidedAt: string | null;
  createdAt: string;
}

export type HrRequestType = 'salary_certificate' | 'employment_letter' | 'experience_certificate' | 'other';

export interface HrRequest {
  id: string;
  type: HrRequestType;
  addressedTo: string | null;
  language: 'ar' | 'en';
  details: string | null;
  status: 'pending' | 'done' | 'rejected' | 'cancelled';
  decidedAt: string | null;
  decisionNote: string | null;
  hasLetter: boolean;
  createdAt: string;
}

export interface AssetHolding {
  assignmentId: string;
  assetName: string;
  category: 'laptop' | 'phone' | 'car' | 'keys' | 'sim' | 'tools' | 'other';
  serial: string | null;
  assignedOn: string;
  conditionOut: string | null;
  acknowledgedAt: string | null;
  returnedOn: string | null;
  returnCondition: 'good' | 'damaged' | 'lost' | null;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  departmentName: string | null;
  pinned: boolean;
  createdByName: string | null;
  createdAt: string;
  read: boolean;
}

export interface Requisition {
  id: string;
  title: string;
  departmentName: string | null;
  headcount: number;
  reason: 'new' | 'replacement';
  replacesEmployeeName: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  justification: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  requestedBy: string;
  requestedByName: string;
  decisionNote: string | null;
  jobId: string | null;
  hired: number;
  createdAt: string;
}

export interface ReportAnswer {
  roleId: string;
  roleName: string;
  key: string;
  label: string;
  type: 'text' | 'number' | 'link';
  value: string | number;
}

export interface DailyReport {
  id: string;
  employeeId: string;
  employeeName: string;
  date: string;
  summary: string;
  answers: ReportAnswer[];
  blockers: string | null;
  tomorrow: string | null;
  hours: number | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  updatedAt: string;
}

export interface MyReports {
  today: string;
  earliest: string;
  template: Array<{ id: string; roleId: string; roleName: string; label: string; type: 'text' | 'number' | 'link'; required: boolean }>;
  reports: DailyReport[];
}

export interface TeamReportsDay {
  date: string;
  reports: DailyReport[];
  missing: Array<{ employeeId: string; fullName: string; onLeave: boolean }>;
}

export interface ReviewCriterion {
  key: string;
  label: string;
  labelEn: string | null;
  description: string | null;
  weight: number;
}

export interface PerformanceReview {
  id: string;
  cycleName: string;
  cycleStatus: 'open' | 'closed';
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  selfReview: boolean;
  criteria: ReviewCriterion[];
  reviewerName: string | null;
  status: 'self' | 'manager' | 'hr' | 'shared' | 'acknowledged';
  selfRatings: Record<string, number>;
  selfComment: string | null;
  /** null until HR shares the review. */
  ratings: Record<string, { score: number; note?: string }> | null;
  strengths: string | null;
  improvements: string | null;
  goals: string | null;
  managerComment: string | null;
  overall: number | null;
  employeeComment: string | null;
  acknowledgedAt: string | null;
  updatedAt: string;
}

export type TaskStatus = 'todo' | 'doing' | 'review' | 'done';
export type TaskPriority = 'low' | 'normal' | 'high';

export interface Task {
  id: string;
  title: string;
  details: string | null;
  project: string | null;
  link: string | null;
  priority: TaskPriority;
  dueDate: string | null;
  status: TaskStatus;
  employeeId: string;
  employeeName: string;
  createdByName: string | null;
  comments: number;
  /** The signed-in user may edit, delete and accept it. */
  canManage: boolean;
  createdAt: string;
  finishedAt: string | null;
}

export interface TaskDetail extends Task {
  events: Array<{ id: string; kind: 'comment' | TaskStatus; body: string | null; by: string | null; at: string }>;
}
