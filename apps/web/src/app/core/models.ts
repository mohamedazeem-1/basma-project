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
  /** Everyone works remotely: one-tap check-in, no office code. */
  remoteWork?: boolean;
  geofence: { lat: number; lng: number; radiusM: number } | null;
  requireGeofence: boolean;
  casualLeaveDaysPerYear: number;
  overtimeFromAttendance: boolean;
  overtimeMinMinutes: number;
  nightStart: string;
  nightEnd: string;
  deductAbsence: boolean;
  leaveHrApproval?: boolean;
  careers: { aboutAr: string; aboutEn: string };
}

export interface Company {
  id: string;
  name: string;
  nameEn: string | null;
  commercialRegister: string | null;
  taxCardNumber: string | null;
  insuranceNumber: string | null;
  country: string;
  /** Public careers page address (/careers/<slug>); null when off. */
  slug: string | null;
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
  shiftId?: string | null;
  shiftName?: string | null;
  workMode?: 'onsite' | 'remote';
  hireDate: string;
  basicSalary?: number;
  allowances?: number;
  insurableWage?: number | null;
  insuranceNumber?: string | null;
  bankName?: string | null;
  bankAccount?: string | null;
  status: 'active' | 'terminated';
  terminationDate: string | null;
  terminationType: string | null;
}

export interface Contract {
  id: string;
  employeeId: string;
  employeeCode?: string;
  employeeName?: string;
  term: 'indefinite' | 'fixed';
  pattern: 'full_time' | 'part_time' | 'remote';
  startDate: string;
  endDate: string | null;
  probationMonths: number;
  probationEnds: string | null;
  jobTitle: string | null;
  basicSalary: number;
  allowances: number;
  weeklyHours: number | null;
  notes: string | null;
  status: 'active' | 'superseded' | 'ended';
  createdAt: string;
  warnings?: Array<{ code: 'PROBATION_OVER_3_MONTHS' | 'PROBATION_REPEATED' | 'FIXED_TERM_RENEWED'; message: string }>;
}

export interface ExpiringContracts {
  contracts: Contract[];
  probations: Contract[];
  today: string;
}

export type AssetCategory = 'laptop' | 'phone' | 'car' | 'keys' | 'sim' | 'tools' | 'other';

export interface AssetHolding {
  assignmentId: string;
  assetId: string;
  assetName: string;
  category: AssetCategory;
  serial: string | null;
  value: number | null;
  employeeId: string;
  employeeName: string;
  assignedOn: string;
  conditionOut: string | null;
  acknowledgedAt: string | null;
  returnedOn: string | null;
  returnCondition: 'good' | 'damaged' | 'lost' | null;
  returnNote: string | null;
}

export interface Asset {
  id: string;
  name: string;
  category: AssetCategory;
  serial: string | null;
  value: number | null;
  notes: string | null;
  retired: boolean;
  holder: AssetHolding | null;
}

export type HrRequestType = 'salary_certificate' | 'employment_letter' | 'experience_certificate' | 'other';

export interface HrRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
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

export interface Announcement {
  id: string;
  title: string;
  body: string;
  departmentId: string | null;
  departmentName: string | null;
  pinned: boolean;
  createdByName: string | null;
  createdAt: string;
  read: boolean;
  readCount?: number;
  audience?: number;
}

export interface DeductionWarning {
  code: 'LOAN_OVER_10_PERCENT' | 'NOT_INVESTIGATED' | 'PENALTY_OVER_MONTH_LIMIT';
  message: string;
}

export interface Loan {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  kind: 'loan' | 'advance';
  amount: number;
  installment: number;
  startPeriod: string;
  note: string | null;
  status: 'active' | 'cancelled';
  paid: number;
  pending: number;
  remaining: number;
  createdAt: string;
  warnings?: DeductionWarning[];
}

export interface Penalty {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  incidentDate: string;
  period: string;
  reason: string;
  days: number | null;
  amount: number | null;
  investigated: boolean;
  status: 'active' | 'cancelled';
  locked: boolean;
  createdAt: string;
  warnings?: DeductionWarning[];
}

export interface RaiseCandidate {
  employeeId: string;
  code: string;
  fullName: string;
  hireDate: string;
  basicSalary: number;
  allowances: number;
  insurableWage: number;
  minimumRaise: number;
  eligible: boolean;
  lastRaiseDate: string | null;
  raisedThisYear: boolean;
}

export interface SalaryChange {
  id: string;
  effectiveDate: string;
  kind: 'annual_raise' | 'promotion' | 'adjustment';
  basicBefore: number;
  basicAfter: number;
  allowancesBefore: number;
  allowancesAfter: number;
  insurableBefore: number | null;
  insurableAfter: number | null;
  note: string | null;
  createdByName: string | null;
  createdAt: string;
}

export interface ShiftWarning {
  code: 'WORK_OVER_8H' | 'PRESENCE_OVER_10H' | 'BREAK_TOO_SHORT' | 'WEEK_OVER_48H' | 'NO_WEEKLY_REST' | 'SEVEN_DAYS_IN_A_ROW';
  message: string;
}

export interface Shift {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  graceMinutes: number;
  workDays: number[];
  isActive: boolean;
  workHours: number;
  employees: number;
  warnings: ShiftWarning[];
}

export interface Holiday {
  id: string;
  date: string;
  nameAr: string;
  nameEn: string;
  tentative: boolean;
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
  dayType?: 'work' | 'rest' | 'holiday';
  shiftId?: string | null;
  scheduledMinutes?: number;
  overtimeDayMinutes?: number;
  overtimeNightMinutes?: number;
  /** Work on a rest day or official holiday. */
  overtimeRestMinutes?: number;
  /** The check-in selfie (kept 90 days). */
  selfieId?: string | null;
}

/** One finished day in the dashboard chart. */
export interface AttendanceDay {
  date: string;
  onTime: number;
  late: number;
  absent: number;
  onLeave: number;
}

/** Everyone the user leads, with their day. */
export interface AttendanceTeam {
  members: Array<{
    employeeId: string;
    fullName: string;
    checkIn: string | null;
    lateMinutes: number;
    withinGeofence: boolean | null;
    status: 'onTime' | 'late' | 'leave' | 'absent' | 'off' | 'holiday';
  }>;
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
  decidedAt: string | null;
  decisionNote: string | null;
  managerApprovedAt?: string | null;
  managerApprovedByName?: string | null;
  managerNote?: string | null;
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
  absentDays: number;
  absenceDeduction: number;
  loanDeduction: number;
  penaltyDays: number;
  penaltyDeduction: number;
  overtimeDayHours: number;
  overtimeNightHours: number;
  overtimeRestHours: number;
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

/** One of my own payslips (approved runs only). */
export type MyPayslip = Omit<PayrollLine, 'warnings' | 'costToCompany' | 'employerInsurance'> & { runId: string; period: string; employerInsurance?: number };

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

// ── Recruiting ────────────────────────────────────────────────────────────────
export type ContractType = 'open_ended' | 'fixed_term' | 'part_time' | 'remote' | 'internship';
export type JobStatus = 'draft' | 'open' | 'closed';
export type Stage = 'applied' | 'screening' | 'interview' | 'offer' | 'hired' | 'rejected' | 'withdrawn';
export type CandidateSource = 'careers' | 'linkedin' | 'wuzzuf' | 'referral' | 'manual' | 'other';

export interface Job {
  id: string;
  title: string;
  departmentId: string | null;
  departmentName: string | null;
  location: string | null;
  contractType: ContractType;
  description: string | null;
  requirements: string | null;
  experienceMin: number | null;
  experienceMax: number | null;
  openings: number;
  salaryMin: number | null;
  salaryMax: number | null;
  showSalary: boolean;
  requisitionId: string | null;
  status: JobStatus;
  recruiterName: string | null;
  publishedAt: string | null;
  createdAt: string;
  counts: Partial<Record<Stage, number>>;
  total: number;
  newThisWeek: number;
}

export interface RecruitingSummary {
  openJobs: number;
  newThisWeek: number;
  interviewsToday: number;
  offersPending: number;
}

export interface PayEstimate {
  gross: number;
  employeeInsurance: number;
  incomeTax: number;
  martyrsFund: number;
  net: number;
  employerInsurance: number;
  costToCompany: number;
}

export type OfferStatus = 'draft' | 'sent' | 'accepted' | 'declined';

export interface Offer {
  jobTitle: string;
  contractType: ContractType;
  startDate: string;
  probationMonths: number;
  basicSalary: number;
  allowances: number;
  termMonths?: number;
  expiresOn?: string;
  status: OfferStatus;
  estimate: PayEstimate;
  updatedAt: string;
}

export interface Candidate {
  id: string;
  jobId: string;
  jobTitle: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  source: CandidateSource;
  yearsExperience: number | null;
  skills: string | null;
  notes: string | null;
  stage: Stage;
  hasCv: boolean;
  consentAt: string | null;
  offer: Offer | null;
  employeeId: string | null;
  createdAt: string;
  stageChangedAt: string;
  rating: number | null;
  nextInterview: string | null;
}

export interface CandidateEvent {
  id: string;
  kind: 'note' | 'stage' | 'interview' | 'offer';
  title: string | null;
  note: string | null;
  rating: number | null;
  scheduledAt: string | null;
  byName: string | null;
  at: string;
}

export interface CandidateDetail extends Candidate {
  events: CandidateEvent[];
}

// ── Onboarding ────────────────────────────────────────────────────────────────
export type OnboardingPhase = 'before' | 'documents' | 'first_week';
export type TaskOwner = 'hr' | 'manager' | 'employee';

export interface OnboardingTask {
  id: string;
  employeeId: string;
  phase: OnboardingPhase;
  owner: TaskOwner;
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
  done: number;
  total: number;
}

export interface OnboardingOpen {
  employeeId: string;
  employeeName: string;
  hireDate: string;
  jobTitle: string | null;
  total: number;
  done: number;
}

// ── Public careers page ───────────────────────────────────────────────────────
export interface CareersJob {
  id: string;
  title: string;
  department: string | null;
  location: string | null;
  contractType: ContractType;
  description: string | null;
  requirements: string | null;
  experienceMin: number | null;
  experienceMax: number | null;
  publishedAt: string;
  salaryMin: number | null;
  salaryMax: number | null;
}

export interface Requisition {
  id: string;
  title: string;
  departmentId: string | null;
  departmentName: string | null;
  headcount: number;
  reason: 'new' | 'replacement';
  replacesEmployeeId: string | null;
  replacesEmployeeName: string | null;
  contractType: ContractType;
  salaryMin: number | null;
  salaryMax: number | null;
  targetDate: string | null;
  justification: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  requestedBy: string;
  requestedByName: string;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  jobId: string | null;
  jobStatus: JobStatus | null;
  hired: number;
  createdAt: string;
}

export interface CareersPage {
  company: { name: string; nameEn: string | null; aboutAr: string; aboutEn: string };
  jobs: CareersJob[];
}
