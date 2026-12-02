import type { LeaveStatus, LeaveType, Role, TerminationType } from './models';

/** Display names for API enums, [Arabic, English]. */
export const LEAVE_TYPE: Record<LeaveType, [string, string]> = {
  annual: ['سنوية', 'Annual'],
  casual: ['عارضة', 'Casual'],
  sick: ['مرضية', 'Sick'],
  unpaid: ['بدون راتب', 'Unpaid'],
  maternity: ['وضع', 'Maternity'],
  other: ['أخرى', 'Other'],
};

export const LEAVE_STATUS: Record<LeaveStatus, [string, string, string]> = {
  pending: ['مستني', 'Pending', 'warning'],
  approved: ['اتوافق', 'Approved', 'success'],
  rejected: ['اترفض', 'Rejected', 'danger'],
  cancelled: ['اتلغى', 'Cancelled', ''],
};

export const ROLE: Record<Role, [string, string]> = {
  owner: ['صاحب الشركة', 'Owner'],
  hr: ['موارد بشرية', 'HR'],
  accountant: ['محاسب', 'Accountant'],
  manager: ['مدير', 'Manager'],
  employee: ['موظف', 'Employee'],
};

export const TERMINATION: Record<TerminationType, [string, string]> = {
  resignation: ['استقالة', 'Resignation'],
  fixed_term_ended: ['انتهاء عقد محدد المدة', 'Fixed-term contract ended'],
  economic: ['إنهاء لأسباب اقتصادية', 'Economic reasons'],
  court_dismissal: ['فصل بحكم محكمة', 'Dismissal by court'],
  retirement: ['بلوغ سن المعاش', 'Retirement'],
  death_or_disability: ['وفاة أو عجز', 'Death or disability'],
};

export const SETTLEMENT_LINE: Record<string, [string, string]> = {
  final_salary: ['مرتب آخر شهر', 'Final month salary'],
  leave_balance: ['مقابل رصيد الإجازات', 'Leave balance'],
  severance: ['تعويض إنهاء الخدمة', 'Severance'],
  employee_insurance: ['تأمينات حصة الموظف (11%)', 'Employee insurance (11%)'],
  income_tax: ['ضريبة كسب العمل', 'Salary tax'],
  martyrs_fund: ['صندوق الشهداء', 'Martyrs Fund'],
  advances: ['باقي سلفة', 'Outstanding advances'],
};

export const WARNING: Record<string, [string, string]> = {
  BELOW_MINIMUM_WAGE: ['أقل من الحد الأدنى للأجور', 'Below the minimum wage'],
  INSURABLE_WAGE_CAPPED: ['الحد الأقصى', 'Capped'],
  INSURABLE_WAGE_RAISED_TO_MINIMUM: ['الحد الأدنى', 'Raised to minimum'],
  RULE_NEEDS_REVIEW: ['قاعدة محتاجة مراجعة قانونية', 'Rule needs legal review'],
};

export const WEEKDAYS: Array<[string, string]> = [
  ['الأحد', 'Sunday'],
  ['الاتنين', 'Monday'],
  ['التلات', 'Tuesday'],
  ['الأربع', 'Wednesday'],
  ['الخميس', 'Thursday'],
  ['الجمعة', 'Friday'],
  ['السبت', 'Saturday'],
];
