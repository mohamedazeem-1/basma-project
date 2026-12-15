/**
 * The API answers in English. This turns its messages into Arabic for the Arabic interface.
 * No Angular here: apps/api/test/messages.test.ts imports this file and fails when the API
 * gains a message that has no Arabic yet.
 */

const TEXT: Record<string, string> = {
  // Signing in and accounts
  'Wrong email or password.': 'الإيميل أو كلمة السر غلط.',
  'Wrong email, password or code.': 'الإيميل أو كلمة السر أو الكود غلط.',
  'Wrong or expired code.': 'الكود غلط أو انتهى. اطلب كود جديد.',
  'Wrong verification code.': 'الكود غلط. اكتب الكود اللي ظاهر دلوقتي في التطبيق.',
  'Current password is wrong.': 'كلمة السر الحالية غلط.',
  'Your session has ended. Sign in again.': 'الجلسة انتهت. ادخل تاني.',
  'Your role cannot do this.': 'دورك مايسمحش بده.',
  'Basma staff only.': 'الصفحة دي لفريق بصمة بس.',
  'This email is already registered.': 'الإيميل ده متسجل قبل كده.',
  'This link is wrong or expired. Ask for a new one.': 'اللينك غلط أو انتهى. اطلب واحد جديد.',
  'Password reset by email is not set up. Ask your company admin.': 'تغيير كلمة السر بالإيميل مش متاح دلوقتي. كلّم الموارد البشرية في شركتك.',
  'Start the two-factor setup first.': 'ابدأ إعداد التحقق بخطوتين الأول.',
  'Two-factor sign-in is already on.': 'التحقق بخطوتين شغال بالفعل.',
  'Two-factor sign-in is not on.': 'التحقق بخطوتين مش شغال.',
  'Sign-in by phone is not set up. Use your email.': 'الدخول بالموبايل مش متاح دلوقتي. ادخل بالإيميل.',
  'Could not send the SMS. Try again or use your email.': 'الرسالة ماتبعتتش. جرّب تاني أو ادخل بالإيميل.',
  'Too many codes for this number. Wait a few minutes.': 'طلبت أكواد كتير للرقم ده. استنى كام دقيقة.',
  'This number is on more than one account. Sign in with your email.': 'الرقم ده مربوط بأكتر من حساب. ادخل بالإيميل.',
  'You must accept the terms of service and privacy policy.': 'لازم توافق على شروط الخدمة وسياسة الخصوصية.',
  'Your account is not linked to an employee record.': 'حسابك مش مربوط بملف موظف.',
  'Change your own account from the Account and security page.': 'غيّر بيانات حسابك انت من صفحة «حسابي والأمان».',
  'Only the company owner can change this account.': 'صاحب الشركة بس اللي يقدر يغيّر الحساب ده.',
  'Only the company owner can give the HR role.': 'صاحب الشركة بس اللي يقدر يدي دور الموارد البشرية.',
  'This account is stopped. Turn it on first.': 'الحساب ده موقوف. شغّله الأول.',
  'This employee already has an account.': 'الموظف ده عنده حساب بالفعل.',
  'This employee has no account yet.': 'الموظف ده لسه مالوش حساب.',

  // Employees
  'Employee not found.': 'الموظف مش موجود.',
  'Employee is not active.': 'الموظف ده مش على رأس العمل.',
  'Unknown employee.': 'الموظف مش موجود.',
  'This employee has left.': 'الموظف ده ساب الشركة.',
  'This employee was not found or has left.': 'الموظف مش موجود أو ساب الشركة.',
  'Some employees were not found or have left.': 'فيه موظفين مش موجودين أو سابوا الشركة.',
  'An employee cannot be their own manager.': 'الموظف ماينفعش يكون مدير نفسه.',
  'Last day is before the hire date.': 'آخر يوم قبل تاريخ التعيين.',
  'nationalId is not a valid Egyptian national ID.': 'الرقم القومي مش صحيح.',
  'employeeId is required.': 'اختار الموظف.',
  'Department not found.': 'القسم مش موجود.',
  'Unknown department.': 'القسم مش موجود.',
  'Job role not found.': 'الدور الوظيفي مش موجود.',
  'Unknown job role.': 'الدور الوظيفي مش موجود.',
  'A job role with this name already exists.': 'فيه دور وظيفي بنفس الاسم.',

  // Documents and files
  'Document not found.': 'المستند مش موجود.',
  'You cannot see these documents.': 'ماتقدرش تشوف المستندات دي.',
  'Attach the file (PDF, JPG or PNG).': 'اختار ملف PDF أو صورة.',
  'Only PDF, JPG or PNG files.': 'ملفات PDF أو JPG أو PNG بس.',
  'The file is larger than 8 MB.': 'الملف أكبر من 8 ميجا.',
  'The file is missing.': 'الملف مش موجود.',
  'File too large': 'الملف أكبر من المسموح.',
  'Say what is wrong so the employee can fix it.': 'اكتب إيه الغلط عشان الموظف يصلّحه.',
  'A reviewed document can only be removed by HR.': 'المستند اتراجع. الموارد البشرية بس اللي تقدر تمسحه.',

  // Attendance
  'Agree to location and selfie at check-in first, or check in with the office QR code.': 'لازم توافق على الموقع والسيلفي الأول، أو ابصم بكود المكتب.',
  'Location is required for GPS check-in.': 'محتاجين موقعك عشان البصمة بالـGPS.',
  'You are outside the office area.': 'انت برّه مكان الشغل.',
  'The QR code is not valid or has expired. Scan it again.': 'الكود مش صالح أو انتهى. امسحه تاني.',
  'Invalid punch time.': 'وقت البصمة مش مظبوط.',
  'Punch time is in the future.': 'وقت البصمة لسه ماجاش.',
  'Attach the photo.': 'ارفق الصورة.',
  'Only JPG or PNG photos.': 'صور JPG أو PNG بس.',
  'The photo is larger than 2 MB.': 'الصورة أكبر من 2 ميجا.',
  'Photo not found.': 'الصورة مش موجودة.',
  'No recent check-in matches this photo.': 'مفيش بصمة حضور حديثة للصورة دي.',

  // Leave
  'Leave request not found.': 'طلب الإجازة مش موجود.',
  'End date is before start date.': 'تاريخ النهاية قبل البداية.',
  'The selected dates are all rest days or holidays.': 'الأيام اللي اخترتها كلها راحة أو إجازات رسمية.',
  'Overlaps another leave request.': 'فيه طلب إجازة تاني في نفس الأيام.',
  'Split leave that crosses the new year into two requests.': 'الإجازة داخلة في سنتين. قسّمها على طلبين.',
  'Say which exam (and attach the timetable to your documents).': 'اكتب امتحان إيه، وارفع الجدول في مستنداتك.',
  'Only HR or the direct manager can decide.': 'القرار للموارد البشرية أو المدير المباشر بس.',
  'You cannot decide your own request.': 'ماينفعش تقرر في طلبك انت.',
  'Someone else has to decide on your own request.': 'لازم حد تاني يقرر في طلبك.',
  'You already approved this request; it is waiting for HR.': 'وافقت على الطلب ده، وهو مستني الموارد البشرية.',
  'Maternity leave is for female employees.': 'إجازة الوضع للموظفات بس.',
  'Hajj leave is given once during service.': 'إجازة الحج مرة واحدة طول مدة الخدمة.',

  // Shifts and holidays
  'Shift not found.': 'الوردية مش موجودة.',
  'Unknown or switched-off shift.': 'الوردية مش موجودة أو موقوفة.',
  'Attendance was recorded on this shift. Turn it off instead of deleting it.': 'فيه حضور متسجل على الوردية دي. وقّفها بدل ما تمسحها.',
  'The break is as long as the shift.': 'الراحة قد الوردية كلها.',
  'Holiday not found.': 'الإجازة الرسمية مش موجودة.',
  '"to" is before "from".': 'تاريخ «لحد» قبل «من».',
  'date must be YYYY-MM-DD.': 'التاريخ مش مظبوط.',

  // Pay
  'Payroll run not found.': 'كشف الرواتب مش موجود.',
  'Already approved.': 'كشف الرواتب معتمد بالفعل.',
  'Approve the payroll before exporting files.': 'اعتمد كشف الرواتب الأول وبعدين نزّل الملفات.',
  'Approve the payroll before exporting the bank file.': 'اعتمد كشف الرواتب الأول وبعدين نزّل ملف البنك.',
  'No approved payroll in this quarter.': 'مفيش كشف رواتب معتمد في الربع ده.',
  'gross must be between 1 and 1,000,000.': 'المرتب لازم يكون بين 1 و1,000,000.',
  'Loan not found.': 'السلفة مش موجودة.',
  'Give the number of instalments.': 'اكتب عدد الأقساط.',
  'Penalty not found.': 'الجزاء مش موجود.',
  'Give either days or an amount.': 'اكتب عدد أيام أو مبلغ، واحد بس.',
  'The incident is before the hire date.': 'الواقعة قبل تاريخ التعيين.',
  'The payroll month is before the incident.': 'شهر الخصم قبل الواقعة.',

  // Contracts, assets, letters, resignations
  'Contract not found.': 'العقد مش موجود.',
  'A fixed-term contract needs an end date.': 'العقد محدد المدة محتاج تاريخ نهاية.',
  'An indefinite contract has no end date.': 'العقد غير محدد المدة مالوش تاريخ نهاية.',
  'The end date must be after the start date.': 'تاريخ النهاية لازم يكون بعد البداية.',
  'Give the weekly hours of a part-time contract.': 'اكتب ساعات الأسبوع في عقد الدوام الجزئي.',
  'Asset not found.': 'العهدة مش موجودة.',
  'Already returned.': 'العهدة رجعت بالفعل.',
  'Nobody holds this asset.': 'العهدة دي مش مع حد.',
  'Returned before it was handed over.': 'تاريخ الرجوع قبل التسليم.',
  'Take the asset back before retiring it.': 'استلم العهدة الأول وبعدين وقّفها.',
  'This asset is retired.': 'العهدة دي خرجت من الخدمة.',
  'Request not found.': 'الطلب مش موجود.',
  'Say what you need.': 'اكتب محتاج إيه.',
  'There is no letter for this request yet.': 'الخطاب لسه ماصدرش.',
  'Only an experience certificate can be issued after the employee left.': 'الموظف ساب الشركة، فشهادة الخبرة بس هي اللي ينفع تطلع.',
  'Resignation not found.': 'الاستقالة مش موجودة.',
  'The last day cannot be in the past.': 'آخر يوم ماينفعش يكون عدّى.',
  'You already have a resignation waiting.': 'عندك استقالة مستنية بالفعل.',
  'HR has already accepted it. Talk to them to take it back.': 'الموارد البشرية قبلتها خلاص. كلّمهم لو عايز ترجع فيها.',
  'Your employment is not active.': 'انت مش على رأس العمل.',

  // Announcements and notifications
  'Announcement not found.': 'الإعلان مش موجود.',
  'Notification not found.': 'الإشعار مش موجود.',

  // Tasks and daily reports
  'Task not found.': 'التاسك مش موجود.',
  'The task is already there.': 'التاسك في المكان ده بالفعل.',
  'You cannot change this task.': 'ماتقدرش تغيّر التاسك ده.',
  'You can give tasks to yourself, or to your team if you are a manager.': 'تقدر تدي تاسكات لنفسك، أو لفريقك لو انت مدير.',
  'Only whoever gave this task, the employee’s manager or HR can change it.': 'اللي إدّى التاسك أو مدير الموظف أو الموارد البشرية بس اللي يعدّلوه.',
  'Only whoever gave this task, the employee’s manager or HR can delete it.': 'اللي إدّى التاسك أو مدير الموظف أو الموارد البشرية بس اللي يمسحوه.',
  'Hand it in for review; your manager closes it.': 'سلّمه للمراجعة، ومديرك هو اللي يقفله.',
  'Say why, so the manager knows.': 'اكتب السبب عشان مديرك يعرف.',
  'Write something first.': 'اكتب حاجة الأول.',
  'Report not found.': 'التقرير مش موجود.',
  'Only employees write daily reports.': 'التقارير اليومية للموظفين بس.',
  'You cannot write a report for a day that has not come yet.': 'ماينفعش تكتب تقرير ليوم لسه ماجاش.',
  'This report has been reviewed and can no longer be changed.': 'التقرير اتراجع ومابقاش ينفع يتعدّل.',
  'You cannot review your own report.': 'ماينفعش تراجع تقريرك انت.',
  'You cannot see this employee’s reports.': 'ماتقدرش تشوف تقارير الموظف ده.',
  'Only the employee’s manager or HR can review this report.': 'مدير الموظف أو الموارد البشرية بس اللي يراجعوا التقرير.',

  // Reviews
  'Review not found.': 'التقييم مش موجود.',
  'Review cycle not found.': 'دورة التقييم مش موجودة.',
  'This review cycle is closed.': 'دورة التقييم مقفولة.',
  'This cycle is not open.': 'دورة التقييم مش مفتوحة.',
  'No active employees to review in this cycle.': 'مفيش موظفين نشطين يتقيّموا في الدورة دي.',
  'The criteria weights must add up to 100.': 'مجموع أوزان المعايير لازم يكون 100.',
  'The period must end after it starts.': 'نهاية الفترة لازم تكون بعد بدايتها.',
  'The due date must be after the period starts.': 'آخر موعد لازم يكون بعد بداية الفترة.',
  'Each score must be a whole number from 1 to 5.': 'كل درجة لازم تكون رقم صحيح من 1 لـ 5.',
  'Your self review was already sent.': 'تقييمك لنفسك اتبعت بالفعل.',
  'You cannot review yourself.': 'ماينفعش تقيّم نفسك هنا.',
  'You cannot see this employee’s reviews.': 'ماتقدرش تشوف تقييمات الموظف ده.',
  'Only the employee’s manager or HR can write this review.': 'مدير الموظف أو الموارد البشرية بس اللي يكتبوا التقييم.',
  'This review was already shared with the employee.': 'التقييم اتشارك مع الموظف بالفعل.',
  'The manager has not finished this review yet, or it was already shared.': 'المدير لسه ماخلصش التقييم، أو اتشارك بالفعل.',

  // Hiring
  'Job not found.': 'الوظيفة مش موجودة.',
  'This job is not open.': 'الوظيفة دي مقفولة.',
  'Careers page not found.': 'صفحة الوظايف مش موجودة.',
  'Candidate not found.': 'المتقدم مش موجود.',
  'This candidate is already hired.': 'المتقدم ده اتعيّن بالفعل.',
  'A hired candidate is now an employee record; it cannot be erased here.': 'المتقدم بقى موظف، فماينفعش يتمسح من هنا.',
  'Use the hire action to turn a candidate into an employee.': 'استخدم زرار التعيين عشان تحوّل المتقدم لموظف.',
  'Mark the offer as accepted before hiring.': 'سجّل إن العرض اتقبل الأول.',
  'A fixed-term offer needs termMonths.': 'العرض محدد المدة محتاج عدد الشهور.',
  'No CV for this candidate.': 'المتقدم ده مالوش CV.',
  'Attach your CV as a PDF.': 'ارفق الـ CV بصيغة PDF.',
  'The CV must be a PDF file.': 'الـ CV لازم يكون PDF.',
  'The CV must be 5 MB or smaller.': 'الـ CV لازم يكون 5 ميجا أو أقل.',
  'A note needs text.': 'اكتب الملاحظة.',
  'experienceMax is less than experienceMin.': 'أقصى خبرة أقل من أدنى خبرة.',
  'salaryMax is less than salaryMin.': 'أقصى مرتب أقل من أدنى مرتب.',
  'Requisition not found.': 'طلب الاحتياج مش موجود.',
  'Unknown requisition.': 'طلب الاحتياج مش موجود.',
  'Only an approved requisition can be posted.': 'لازم طلب الاحتياج يتوافق عليه قبل النشر.',
  'This requisition already has a job.': 'طلب الاحتياج ده ليه وظيفة منشورة بالفعل.',
  'Say who is being replaced.': 'اكتب الموظف الجديد بدل مين.',
  'Managers and HR only.': 'للمديرين والموارد البشرية بس.',

  // Subscription
  'Invoice not found.': 'الفاتورة مش موجودة.',
  'This invoice is not open.': 'الفاتورة دي مش مفتوحة.',
  'Bank transfer is for annual payments.': 'التحويل البنكي للدفع السنوي بس.',
  'Subscriptions are not open yet. Everything is free for now.': 'الاشتراكات لسه ماتفتحتش. كل حاجة مجانية دلوقتي.',
  'The payment service is not available right now. Try again in a few minutes.': 'خدمة الدفع مش متاحة دلوقتي. جرّب بعد كام دقيقة.',
  'Bad signature.': 'الطلب مش موثوق.',

  // Legal figures (Basma's own staff)
  'Rule entry not found.': 'القيمة القانونية مش موجودة.',
  'No entry waiting for review there.': 'مفيش قيمة مستنية مراجعة هنا.',
  'There is already an entry of this rule from that date. Remove it first if it is scheduled.': 'فيه قيمة من نفس التاريخ. امسحها الأول لو لسه مابدأتش.',
  'This entry is already in force. Add a new dated entry instead.': 'القيمة دي سارية بالفعل. ضيف قيمة جديدة بتاريخ.',
  'Tax brackets must go up in order.': 'شرايح الضريبة لازم تكون بالترتيب.',
  'The last tax bracket must have no upper limit (upTo: null).': 'آخر شريحة ضريبة لازم تكون من غير حد أقصى.',
  'The highest insurable wage must be above the lowest.': 'الحد الأقصى للأجر التأميني لازم يكون أعلى من الأدنى.',
  'incomeTax.brackets must list 1 to 20 brackets.': 'اكتب من شريحة لـ 20 شريحة ضريبة.',
  'data must be an object.': 'البيانات مش مظبوطة.',

  // General
  'Not found.': 'مش موجود.',
  'Not Found': 'مش موجود.',
  Unauthorized: 'الجلسة انتهت. ادخل تاني.',
  Forbidden: 'مش مسموحلك تعمل ده.',
  'Forbidden resource': 'مش مسموحلك تعمل ده.',
  'Invalid value.': 'فيه قيمة مش مظبوطة.',
  'Internal server error': 'حصلت مشكلة عندنا. جرّب تاني بعد شوية.',
  'Cannot reach the server.': 'مش عارفين نوصل للسيرفر. اتأكد من النت وجرّب تاني.',
};

const STATE: Record<string, string> = {
  pending: 'مستني',
  approved: 'متوافق عليه',
  rejected: 'مرفوض',
  cancelled: 'ملغي',
  accepted: 'مقبول',
  withdrawn: 'مسحوب',
  done: 'خلصان',
  hired: 'متعيّن',
};
const state = (s: string): string => STATE[s] ?? s;

/** Unique indexes, by a part of their name. */
const DUPLICATE: Array<[string, string]> = [
  ['users_email', 'الإيميل ده متسجل قبل كده.'],
  ['national_id', 'الرقم القومي ده متسجل لموظف تاني.'],
  ['employees_company_id_code', 'كود الموظف ده مستخدم قبل كده.'],
  ['slug', 'العنوان ده مستخدم. اختار غيره.'],
  ['departments', 'فيه قسم بنفس الاسم.'],
  ['shifts', 'فيه وردية بنفس الاسم.'],
  ['holidays', 'فيه إجازة رسمية في نفس اليوم.'],
];

const PATTERNS: Array<[RegExp, (...m: string[]) => string]> = [
  [/^Not enough leave balance: (-?[\d.]+) day\(s\) available\.$/, (n) => `الرصيد مش كفاية. المتاح ${n} يوم.`],
  [/^Casual leave is limited to ([\d.]+) day\(s\) a year\.$/, (n) => `العارضة بحد أقصى ${n} أيام في السنة.`],
  [/^Hajj leave is up to (\d+) days\.$/, (n) => `إجازة الحج لحد ${n} يوم.`],
  [/^Hajj leave needs (\d+) years of service\.$/, (n) => `إجازة الحج محتاجة ${n} سنين خدمة.`],
  [/^Maternity leave can be taken (\d+) times during service\.$/, (n) => `إجازة الوضع بحد أقصى ${n} مرات طول مدة الخدمة.`],
  [/^Maternity leave is up to (\d+) days\.$/, (n) => `إجازة الوضع لحد ${n} يوم.`],
  [/^Payroll for (.+?) is already approved(?:; (?:start from the next month|pick a later month))?\.$/, (p) => `كشف رواتب ${p} معتمد بالفعل. اختار شهر بعده.`],
  [/^Adjustment for an employee not paid in (.+?): .*$/, (p) => `فيه تعديل لموظف مالوش مرتب في ${p}.`],
  [/^At most (\d+) days at a time\.$/, (n) => `بحد أقصى ${n} يوم في المرة.`],
  [/^Punches older than (\d+) days must be added by HR\.$/, (n) => `البصمات الأقدم من ${n} أيام الموارد البشرية هي اللي تضيفها.`],
  [/^Reports can be written up to (\d+) days back\.$/, (n) => `التقارير تتكتب لحد ${n} أيام ورا.`],
  [/^Rate every criterion before sending: (.*)$/, (c) => `قيّم كل المعايير قبل ما تبعت: ${c}`],
  [/^(?:Request|The request|Requisition|This resignation) is already (.+)\.$/, (s) => `الطلب ده ${state(s)} بالفعل.`],
  [/^The candidate is (.+)\.$/, (s) => `المتقدم ${state(s)} بالفعل.`],
  [/^The free plan is for up to (\d+) active employees; you have (\d+)\.$/, (a, b) => `الباقة المجانية لحد ${a} موظفين، وعندك ${b}.`],
  [/^(.+) has it\. Take it back first\.$/, (n) => `العهدة مع ${n}. استلمها الأول.`],
  [/^“(.+)” is required\.$/, (f) => `«${f}» مطلوب.`],
  [/^“(.+)” must be a link \(http…\)\.$/, (f) => `«${f}» لازم يكون لينك يبدأ بـ http.`],
  [/^“(.+)” must be a number\.$/, (f) => `«${f}» لازم يكون رقم.`],
  [/^(\w+\.\w+) must be between (.+) and (.+)\.$/, (f, a, b) => `${f}: لازم يكون بين ${a} و${b}.`],
  [/^(\w+\.\w+) must be a (?:whole )?number\.$/, (f) => `${f}: لازم يكون رقم.`],
  [/^Unknown (?:criterion|fields|report field|rule kind):? .*$/, () => 'فيه بيانات مش معروفة. حدّث الصفحة وجرّب تاني.'],
  [/^(?:No rule pack for|Rule pack for) .*$/, () => 'القيم القانونية للبلد دي مش متحمّلة.'],
  [/^The payroll engine cannot use this entry: (.*)$/, (m) => `حساب الرواتب مش قادر يستخدم القيمة دي: ${m}`],
  [/^ThrottlerException.*$/, () => 'محاولات كتير. استنى دقيقة وجرّب تاني.'],
  [/^Already exists \((.+)\)\.$/, (c) => DUPLICATE.find(([k]) => c.includes(k))?.[1] ?? 'البيانات دي متسجلة قبل كده.'],
  [/^Refers to a record that does not exist .*$/, () => 'فيه اختيار مابقاش موجود. حدّث الصفحة وجرّب تاني.'],
  [/^Value not allowed .*$/, () => 'فيه قيمة مش مسموح بيها.'],
];

/** Names for the fields class-validator complains about. */
const FIELD: Record<string, string> = {
  email: 'الإيميل', password: 'كلمة السر', newPassword: 'كلمة السر الجديدة', currentPassword: 'كلمة السر الحالية',
  fullName: 'الاسم', fullNameEn: 'الاسم بالإنجليزي', ownerName: 'اسمك', companyName: 'اسم الشركة', name: 'الاسم',
  title: 'العنوان', code: 'الكود', phone: 'الموبايل', nationalId: 'الرقم القومي', birthDate: 'تاريخ الميلاد',
  hireDate: 'تاريخ التعيين', basicSalary: 'الأساسي', allowances: 'البدلات', insurableWage: 'الأجر التأميني',
  insuranceNumber: 'الرقم التأميني', bankAccount: 'الحساب البنكي', bankName: 'البنك', jobTitle: 'المسمى الوظيفي',
  departmentId: 'القسم', managerId: 'المدير', shiftId: 'الوردية', employeeId: 'الموظف', role: 'الدور',
  startDate: 'تاريخ البداية', endDate: 'تاريخ النهاية', lastDay: 'آخر يوم', dueDate: 'آخر موعد', date: 'التاريخ',
  period: 'الشهر', startPeriod: 'شهر البداية', amount: 'المبلغ', days: 'عدد الأيام', reason: 'السبب',
  note: 'الملاحظة', details: 'التفاصيل', link: 'اللينك', slug: 'عنوان صفحة الوظايف', startTime: 'وقت البداية',
  endTime: 'وقت النهاية', kind: 'النوع', type: 'النوع', body: 'النص', summary: 'الملخص', value: 'القيمة',
  serial: 'السيريال', totpCode: 'كود التحقق', commercialRegister: 'السجل التجاري', taxNumber: 'الرقم الضريبي',
  addressedTo: 'موجّه لـ',
};

/** Checks whose rule is worth spelling out. */
const CHECK: Array<[RegExp, (...m: string[]) => string]> = [
  [/must be longer than or equal to (\d+) characters/, (n) => `${n} حروف على الأقل`],
  [/must be shorter than or equal to (\d+) characters/, (n) => `${n} حرف بالكتير`],
  [/must not be less than ([\d.]+)/, (n) => `أقل قيمة ${n}`],
  [/must not be greater than ([\d.]+)/, (n) => `أكبر قيمة ${n}`],
  [/must be 14 digits/, () => '14 رقم ويبدأ بـ 2 أو 3'],
  [/Egyptian mobile/, () => 'رقم مصري من 11 رقم (01xxxxxxxxx)'],
  [/IBAN/, () => 'حروف إنجليزي كابيتال وأرقام من غير مسافات'],
  [/must be digits/, () => 'أرقام بس'],
  [/slug must be/, () => 'من 3 لـ 40 حرف إنجليزي صغير أو أرقام أو شرطة'],
  [/start with http/, () => 'لازم يبدأ بـ http:// أو https://'],
  [/should not be empty/, () => 'مطلوب'],
];

/** "login.email must be an email" becomes "الإيميل: مش مظبوط." */
function field(message: string): string | null {
  const m = /^(?:each value in )?([\w.]+) (?:must|should)\b/.exec(message);
  if (!m) return null;
  const key = m[1]!.split('.').filter((p) => !/^\d+$/.test(p)).pop()!;
  for (const [re, text] of CHECK) {
    const c = re.exec(message);
    if (c) return `${FIELD[key] ?? key}: ${text(...c.slice(1))}.`;
  }
  return `${FIELD[key] ?? key}: مش مظبوط.`;
}

/** Arabic for an API message, or null when there is none yet. */
export function arabic(message: string): string | null {
  if (TEXT[message]) return TEXT[message]!;
  for (const [re, text] of PATTERNS) {
    const m = re.exec(message);
    if (m) return text(...m.slice(1));
  }
  return field(message);
}

/** What an error says to the person, in their language. `messages` is the API's answer, if any. */
export function errorText(status: number, messages: string[], lang: 'ar' | 'en'): string {
  if (status === 0) messages = ['Cannot reach the server.'];
  if (lang === 'en') return messages.join(' · ') || `Something went wrong (${status}). Try again.`;
  const known = [...new Set(messages.map((m) => arabic(m) ?? m))].join(' · ');
  if (known) return known;
  if (status === 413) return TEXT['File too large']!;
  if (status === 429) return 'محاولات كتير. استنى دقيقة وجرّب تاني.';
  return status >= 500 ? 'السيرفر مش بيرد دلوقتي. جرّب تاني بعد شوية.' : 'حصلت مشكلة. جرّب تاني.';
}
