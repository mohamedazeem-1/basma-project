import type { CandidateSource, ContractType, JobStatus, LeaveStatus, LeaveType, OfferStatus, OnboardingPhase, Role, Stage, TaskOwner, TerminationType } from './models';

/** Display names for API enums, [Arabic, English]. */
export const LEAVE_TYPE: Record<LeaveType, [string, string]> = {
  annual: ['سنوية', 'Annual'],
  casual: ['عارضة', 'Casual'],
  sick: ['مرضية', 'Sick'],
  unpaid: ['بدون راتب', 'Unpaid'],
  maternity: ['وضع', 'Maternity'],
  hajj: ['حج', 'Hajj'],
  exam: ['امتحانات', 'Exams'],
  other: ['أخرى', 'Other'],
};

export const LEAVE_STATUS: Record<LeaveStatus, [string, string, string]> = {
  pending: ['قيد الانتظار', 'Pending', 'warning'],
  approved: ['تمت الموافقة', 'Approved', 'success'],
  rejected: ['مرفوض', 'Rejected', 'danger'],
  cancelled: ['ملغي', 'Cancelled', ''],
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
  final_salary: ['راتب آخر شهر', 'Final month salary'],
  leave_balance: ['مقابل رصيد الإجازات', 'Leave balance'],
  severance: ['تعويض إنهاء الخدمة', 'Severance'],
  employee_insurance: ['تأمينات حصة الموظف (11%)', 'Employee insurance (11%)'],
  income_tax: ['ضريبة كسب العمل', 'Salary tax'],
  martyrs_fund: ['صندوق الشهداء', 'Martyrs Fund'],
  advances: ['متبقي سلفة', 'Outstanding advances'],
};

export const WARNING: Record<string, [string, string]> = {
  BELOW_MINIMUM_WAGE: ['أقل من الحد الأدنى للأجور', 'Below the minimum wage'],
  INSURABLE_WAGE_CAPPED: ['الحد الأقصى', 'Capped'],
  INSURABLE_WAGE_RAISED_TO_MINIMUM: ['الحد الأدنى', 'Raised to minimum'],
  RULE_NEEDS_REVIEW: ['قاعدة تحتاج مراجعة قانونية', 'Rule needs legal review'],
};

export const WEEKDAYS: Array<[string, string]> = [
  ['الأحد', 'Sunday'],
  ['الاثنين', 'Monday'],
  ['الثلاثاء', 'Tuesday'],
  ['الأربعاء', 'Wednesday'],
  ['الخميس', 'Thursday'],
  ['الجمعة', 'Friday'],
  ['السبت', 'Saturday'],
];

export const CONTRACT: Record<ContractType, [string, string]> = {
  open_ended: ['غير محدد المدة', 'Open-ended'],
  fixed_term: ['محدد المدة', 'Fixed-term'],
  part_time: ['دوام جزئي', 'Part-time'],
  remote: ['عن بُعد', 'Remote'],
  internship: ['تدريب', 'Internship'],
};

export const JOB_STATUS: Record<JobStatus, [string, string, string]> = {
  draft: ['مسودة', 'Draft', ''],
  open: ['مفتوحة', 'Open', 'success'],
  closed: ['مغلقة', 'Closed', ''],
};

export const STAGE: Record<Stage, [string, string, string]> = {
  applied: ['تقدّم', 'Applied', 'accent'],
  screening: ['فرز', 'Screening', 'accent'],
  interview: ['مقابلة', 'Interview', 'warning'],
  offer: ['عرض عمل', 'Offer', 'warning'],
  hired: ['تم تعيينه', 'Hired', 'success'],
  rejected: ['مرفوض', 'Rejected', 'danger'],
  withdrawn: ['انسحب', 'Withdrawn', ''],
};
/** Board columns in order; rejected and withdrawn stay off the board. */
export const PIPELINE: Stage[] = ['applied', 'screening', 'interview', 'offer', 'hired'];

export const SOURCE: Record<CandidateSource, [string, string]> = {
  careers: ['صفحة الوظائف', 'Careers page'],
  linkedin: ['LinkedIn', 'LinkedIn'],
  wuzzuf: ['Wuzzuf', 'Wuzzuf'],
  referral: ['ترشيح موظف', 'Employee referral'],
  manual: ['إضافة يدوي', 'Added by HR'],
  other: ['أخرى', 'Other'],
};

export const OFFER_STATUS: Record<OfferStatus, [string, string, string]> = {
  draft: ['مسودة', 'Draft', ''],
  sent: ['تم الإرسال، بانتظار الرد', 'Sent, waiting', 'warning'],
  accepted: ['تم القبول', 'Accepted', 'success'],
  declined: ['مرفوض', 'Declined', 'danger'],
};

export const ONBOARDING_PHASE: Record<OnboardingPhase, [string, string]> = {
  before: ['قبل أول يوم', 'Before day one'],
  documents: ['المستندات', 'Documents'],
  first_week: ['أول أسبوع', 'First week'],
};

export const TASK_OWNER: Record<TaskOwner, [string, string]> = {
  hr: ['الموارد البشرية', 'HR'],
  manager: ['المدير المباشر', 'Manager'],
  employee: ['الموظف من التطبيق', 'Employee, in the app'],
};

export const ASSET_CATEGORY: Record<import('./models').AssetCategory, [string, string]> = {
  laptop: ['لابتوب', 'Laptop'],
  phone: ['موبايل', 'Phone'],
  car: ['سيارة', 'Car'],
  keys: ['مفاتيح', 'Keys'],
  sim: ['شريحة اتصال', 'SIM card'],
  tools: ['أدوات', 'Tools'],
  other: ['أخرى', 'Other'],
};

export const RETURN_CONDITION: Record<'good' | 'damaged' | 'lost', [string, string]> = {
  good: ['سليمة', 'Good'],
  damaged: ['بها تلف', 'Damaged'],
  lost: ['مفقودة', 'Lost'],
};

export const HR_REQUEST_TYPE: Record<import('./models').HrRequestType, [string, string]> = {
  salary_certificate: ['شهادة مفردات راتب', 'Salary certificate'],
  employment_letter: ['خطاب تعريف', 'Employment letter'],
  experience_certificate: ['شهادة خبرة', 'Experience certificate'],
  other: ['طلب آخر', 'Other request'],
};

export const CONTRACT_TERM: Record<'indefinite' | 'fixed', [string, string]> = {
  indefinite: ['غير محدد المدة', 'Indefinite'],
  fixed: ['محدد المدة', 'Fixed term'],
};

export const CONTRACT_PATTERN: Record<'full_time' | 'part_time' | 'remote', [string, string]> = {
  full_time: ['دوام كامل', 'Full time'],
  part_time: ['دوام جزئي', 'Part time'],
  remote: ['عن بُعد', 'Remote'],
};
