/**
 * Default new-hire checklist for an Egyptian company (screen 01-web-hr-egypt-new/04-new-hire).
 * `due` is days from the first working day (negative = before it).
 */
export interface TemplateTask {
  code: string;
  phase: 'before' | 'documents' | 'first_week';
  owner: 'hr' | 'manager' | 'employee';
  ar: string;
  en: string;
  due: number;
  /** Only for one gender (the military service certificate is for men). */
  gender?: 'male' | 'female';
}

export const ONBOARDING_TEMPLATE: TemplateTask[] = [
  { code: 'contract', phase: 'before', owner: 'hr', ar: 'تم إنشاء العقد وتوقيعه', en: 'Contract prepared and signed', due: -1 },
  { code: 'salary', phase: 'before', owner: 'hr', ar: 'تم تسجيل هيكل الراتب', en: 'Salary structure recorded', due: -1 },
  { code: 'insurance_form1', phase: 'before', owner: 'hr', ar: 'تسجيل في التأمينات الاجتماعية (استمارة 1)', en: 'Social insurance registration (Form 1)', due: 0 },
  { code: 'app_invite', phase: 'before', owner: 'hr', ar: 'تم إرسال دعوة تطبيق بصمة', en: 'Basma app invite sent', due: -1 },
  { code: 'doc_national_id', phase: 'documents', owner: 'employee', ar: 'صورة البطاقة (الوجه والظهر)', en: 'National ID copy (both sides)', due: 0 },
  { code: 'doc_qualification', phase: 'documents', owner: 'employee', ar: 'المؤهل الدراسي', en: 'Education certificate', due: 7 },
  { code: 'doc_criminal_record', phase: 'documents', owner: 'employee', ar: 'فيش وتشبيه', en: 'Criminal record certificate', due: 14 },
  { code: 'doc_military', phase: 'documents', owner: 'employee', ar: 'شهادة التجنيد أو الإعفاء', en: 'Military service or exemption certificate', due: 14, gender: 'male' },
  { code: 'doc_birth', phase: 'documents', owner: 'employee', ar: 'شهادة الميلاد', en: 'Birth certificate', due: 14 },
  { code: 'doc_photos', phase: 'documents', owner: 'employee', ar: 'صور شخصية', en: 'Personal photos', due: 7 },
  { code: 'assets', phase: 'first_week', owner: 'manager', ar: 'تسليم العهدة', en: 'Hand over equipment', due: 0 },
  { code: 'team_intro', phase: 'first_week', owner: 'manager', ar: 'التعريف بالفريق والعمل', en: 'Introduce the team and the work', due: 0 },
  { code: 'shift', phase: 'first_week', owner: 'manager', ar: 'تحديد الوردية والفرع', en: 'Set shift and branch', due: 1 },
  { code: 'probation_goals', phase: 'first_week', owner: 'manager', ar: 'تحديد أهداف فترة الاختبار', en: 'Set probation goals', due: 4 },
];
