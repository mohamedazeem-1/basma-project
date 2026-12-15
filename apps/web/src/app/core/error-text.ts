/**
 * The API answers in English. This turns its messages into Arabic for the Arabic interface.
 * No Angular here: apps/api/test/messages.test.ts imports this file and fails when the API
 * gains a message that has no Arabic yet.
 */

const TEXT: Record<string, string> = {
  // Signing in and accounts
  'Wrong email or password.': 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
  'Wrong email, password or code.': 'البريد الإلكتروني أو كلمة المرور أو الكود غير صحيح.',
  'Wrong or expired code.': 'الكود غير صحيح أو منتهي. اطلب كودًا جديدًا.',
  'Wrong verification code.': 'الكود غير صحيح. اكتب الكود الظاهر الآن في التطبيق.',
  'Current password is wrong.': 'كلمة المرور الحالية غير صحيحة.',
  'Your session has ended. Sign in again.': 'انتهت الجلسة. سجّل الدخول مرة أخرى.',
  'Your role cannot do this.': 'دورك لا يسمح بذلك.',
  'Basma staff only.': 'هذه الصفحة لفريق بصمة فقط.',
  'This email is already registered.': 'هذا البريد مسجّل من قبل.',
  'This link is wrong or expired. Ask for a new one.': 'الرابط غير صحيح أو منتهي. اطلب رابطًا جديدًا.',
  'Password reset by email is not set up. Ask your company admin.': 'تغيير كلمة المرور بالبريد غير متاح حاليًا. تواصل مع الموارد البشرية في شركتك.',
  'Start the two-factor setup first.': 'ابدأ إعداد التحقق بخطوتين أولًا.',
  'Two-factor sign-in is already on.': 'التحقق بخطوتين مفعّل بالفعل.',
  'Two-factor sign-in is not on.': 'التحقق بخطوتين غير مفعّل.',
  'Sign-in by phone is not set up. Use your email.': 'الدخول برقم الموبايل غير متاح حاليًا. سجّل الدخول بالبريد الإلكتروني.',
  'Could not send the SMS. Try again or use your email.': 'لم تُرسل الرسالة. حاول مرة أخرى أو سجّل الدخول بالبريد الإلكتروني.',
  'Too many codes for this number. Wait a few minutes.': 'طلبت أكوادًا كثيرة لهذا الرقم. انتظر بضع دقائق.',
  'This number is on more than one account. Sign in with your email.': 'هذا الرقم مرتبط بأكثر من حساب. سجّل الدخول بالبريد الإلكتروني.',
  'You must accept the terms of service and privacy policy.': 'يجب الموافقة على شروط الخدمة وسياسة الخصوصية.',
  'Your account is not linked to an employee record.': 'حسابك غير مرتبط بملف موظف.',
  'Change your own account from the Account and security page.': 'عدّل بيانات حسابك من صفحة «حسابي والأمان».',
  'Only the company owner can change this account.': 'صاحب الشركة فقط يمكنه تعديل هذا الحساب.',
  'Only the company owner can give the HR role.': 'صاحب الشركة فقط يمكنه منح دور الموارد البشرية.',
  'This account is stopped. Turn it on first.': 'هذا الحساب موقوف. فعّله أولًا.',
  'This employee already has an account.': 'هذا الموظف لديه حساب بالفعل.',
  'This employee has no account yet.': 'هذا الموظف ليس لديه حساب بعد.',

  // Employees
  'Employee not found.': 'الموظف غير موجود.',
  'Employee is not active.': 'هذا الموظف ليس على رأس العمل.',
  'Unknown employee.': 'الموظف غير موجود.',
  'This employee has left.': 'هذا الموظف ترك الشركة.',
  'This employee was not found or has left.': 'الموظف غير موجود أو ترك الشركة.',
  'Some employees were not found or have left.': 'بعض الموظفين غير موجودين أو تركوا الشركة.',
  'An employee cannot be their own manager.': 'لا يمكن أن يكون الموظف مديرًا لنفسه.',
  'Last day is before the hire date.': 'آخر يوم قبل تاريخ التعيين.',
  'nationalId is not a valid Egyptian national ID.': 'الرقم القومي غير صحيح.',
  'employeeId is required.': 'اختر الموظف.',
  'Department not found.': 'القسم غير موجود.',
  'Unknown department.': 'القسم غير موجود.',
  'Job role not found.': 'الدور الوظيفي غير موجود.',
  'Unknown job role.': 'الدور الوظيفي غير موجود.',
  'A job role with this name already exists.': 'يوجد دور وظيفي بنفس الاسم.',

  // Documents and files
  'Document not found.': 'المستند غير موجود.',
  'You cannot see these documents.': 'لا تملك صلاحية عرض هذه المستندات.',
  'Attach the file (PDF, JPG or PNG).': 'اختر ملف PDF أو صورة.',
  'Only PDF, JPG or PNG files.': 'ملفات PDF أو JPG أو PNG فقط.',
  'The file is larger than 8 MB.': 'الملف أكبر من 8 ميجابايت.',
  'The file is missing.': 'الملف غير موجود.',
  'File too large': 'الملف أكبر من المسموح.',
  'Say what is wrong so the employee can fix it.': 'اكتب سبب الرفض حتى يصحّحه الموظف.',
  'A reviewed document can only be removed by HR.': 'تمت مراجعة المستند. الموارد البشرية فقط يمكنها حذفه.',

  // Attendance
  'Agree to location and selfie at check-in first, or check in with the office QR code.': 'يجب الموافقة على الموقع والسيلفي أولًا، أو سجّل حضورك بكود المكتب.',
  'Location is required for GPS check-in.': 'نحتاج موقعك لتسجيل الحضور بالـGPS.',
  'You are outside the office area.': 'أنت خارج مكان العمل.',
  'The QR code is not valid or has expired. Scan it again.': 'الكود غير صالح أو منتهي. امسحه مرة أخرى.',
  'Invalid punch time.': 'وقت البصمة غير صحيح.',
  'Punch time is in the future.': 'وقت البصمة لم يأتِ بعد.',
  'Attach the photo.': 'أرفق الصورة.',
  'Only JPG or PNG photos.': 'صور JPG أو PNG فقط.',
  'The photo is larger than 2 MB.': 'الصورة أكبر من 2 ميجابايت.',
  'Photo not found.': 'الصورة غير موجودة.',
  'No recent check-in matches this photo.': 'لا توجد بصمة حضور حديثة لهذه الصورة.',

  // Leave
  'Leave request not found.': 'طلب الإجازة غير موجود.',
  'End date is before start date.': 'تاريخ النهاية قبل البداية.',
  'The selected dates are all rest days or holidays.': 'كل الأيام التي اخترتها أيام راحة أو إجازات رسمية.',
  'Overlaps another leave request.': 'يوجد طلب إجازة آخر في نفس الأيام.',
  'Split leave that crosses the new year into two requests.': 'الإجازة تمتد على سنتين. قسّمها على طلبين.',
  'Say which exam (and attach the timetable to your documents).': 'اكتب اسم الامتحان، وارفع الجدول في مستنداتك.',
  'Only HR or the direct manager can decide.': 'القرار للموارد البشرية أو المدير المباشر فقط.',
  'You cannot decide your own request.': 'لا يمكنك اتخاذ القرار في طلبك.',
  'Someone else has to decide on your own request.': 'يجب أن يقرر شخص آخر في طلبك.',
  'You already approved this request; it is waiting for HR.': 'وافقت على هذا الطلب، وهو بانتظار الموارد البشرية.',
  'Maternity leave is for female employees.': 'إجازة الوضع للموظفات فقط.',
  'Hajj leave is given once during service.': 'إجازة الحج مرة واحدة طوال مدة الخدمة.',

  // Shifts and holidays
  'Shift not found.': 'الوردية غير موجودة.',
  'Unknown or switched-off shift.': 'الوردية غير موجودة أو موقوفة.',
  'Attendance was recorded on this shift. Turn it off instead of deleting it.': 'يوجد حضور مسجّل على هذه الوردية. أوقفها بدلًا من حذفها.',
  'The break is as long as the shift.': 'الاستراحة تساوي مدة الوردية كلها.',
  'Holiday not found.': 'الإجازة الرسمية غير موجودة.',
  '"to" is before "from".': 'تاريخ «إلى» قبل «من».',
  'date must be YYYY-MM-DD.': 'التاريخ غير صحيح.',

  // Pay
  'Payroll run not found.': 'كشف الرواتب غير موجود.',
  'Already approved.': 'كشف الرواتب معتمد بالفعل.',
  'Approve the payroll before exporting files.': 'اعتمد كشف الرواتب أولًا ثم نزّل الملفات.',
  'Approve the payroll before exporting the bank file.': 'اعتمد كشف الرواتب أولًا ثم نزّل ملف البنك.',
  'No approved payroll in this quarter.': 'لا يوجد كشف رواتب معتمد في هذا الربع.',
  'gross must be between 1 and 1,000,000.': 'يجب أن يكون الراتب بين 1 و1,000,000.',
  'Loan not found.': 'السلفة غير موجودة.',
  'Give the number of instalments.': 'اكتب عدد الأقساط.',
  'Penalty not found.': 'الجزاء غير موجود.',
  'Give either days or an amount.': 'اكتب عدد أيام أو مبلغًا، واحدًا فقط.',
  'The incident is before the hire date.': 'الواقعة قبل تاريخ التعيين.',
  'The payroll month is before the incident.': 'شهر الخصم قبل الواقعة.',

  // Contracts, assets, letters, resignations
  'Contract not found.': 'العقد غير موجود.',
  'A fixed-term contract needs an end date.': 'العقد محدد المدة يحتاج تاريخ نهاية.',
  'An indefinite contract has no end date.': 'العقد غير محدد المدة ليس له تاريخ نهاية.',
  'The end date must be after the start date.': 'يجب أن يكون تاريخ النهاية بعد تاريخ البداية.',
  'Give the weekly hours of a part-time contract.': 'اكتب ساعات الأسبوع في عقد الدوام الجزئي.',
  'Asset not found.': 'العهدة غير موجودة.',
  'Already returned.': 'أُعيدت العهدة بالفعل.',
  'Nobody holds this asset.': 'هذه العهدة ليست مع أحد.',
  'Returned before it was handed over.': 'تاريخ الإرجاع قبل تاريخ التسليم.',
  'Take the asset back before retiring it.': 'استلم العهدة أولًا ثم أوقفها.',
  'This asset is retired.': 'هذه العهدة خرجت من الخدمة.',
  'Request not found.': 'الطلب غير موجود.',
  'Say what you need.': 'اكتب ما تحتاجه.',
  'There is no letter for this request yet.': 'لم يصدر الخطاب بعد.',
  'Only an experience certificate can be issued after the employee left.': 'الموظف ترك الشركة، لذلك يمكن إصدار شهادة الخبرة فقط.',
  'Resignation not found.': 'الاستقالة غير موجودة.',
  'The last day cannot be in the past.': 'لا يمكن أن يكون آخر يوم قد مضى.',
  'You already have a resignation waiting.': 'لديك استقالة قيد الانتظار بالفعل.',
  'HR has already accepted it. Talk to them to take it back.': 'قبلتها الموارد البشرية بالفعل. تواصل معهم إذا أردت التراجع عنها.',
  'Your employment is not active.': 'أنت لست على رأس العمل.',

  // Announcements and notifications
  'Announcement not found.': 'الإعلان غير موجود.',
  'Notification not found.': 'الإشعار غير موجود.',

  // Tasks and daily reports
  'Task not found.': 'المهمة غير موجودة.',
  'The task is already there.': 'المهمة في هذا المكان بالفعل.',
  'You cannot change this task.': 'لا يمكنك تعديل هذه المهمة.',
  'You can give tasks to yourself, or to your team if you are a manager.': 'يمكنك إسناد مهام لنفسك، أو لفريقك إذا كنت مديرًا.',
  'Only whoever gave this task, the employee’s manager or HR can change it.': 'يمكن التعديل فقط لمن أسند المهمة أو لمدير الموظف أو للموارد البشرية.',
  'Only whoever gave this task, the employee’s manager or HR can delete it.': 'يمكن الحذف فقط لمن أسند المهمة أو لمدير الموظف أو للموارد البشرية.',
  'Hand it in for review; your manager closes it.': 'سلّمها للمراجعة، ومديرك هو من يغلقها.',
  'Say why, so the manager knows.': 'اكتب السبب ليعرفه مديرك.',
  'Write something first.': 'اكتب شيئًا أولًا.',
  'Report not found.': 'التقرير غير موجود.',
  'Only employees write daily reports.': 'التقارير اليومية للموظفين فقط.',
  'You cannot write a report for a day that has not come yet.': 'لا يمكنك كتابة تقرير ليوم لم يأتِ بعد.',
  'This report has been reviewed and can no longer be changed.': 'تمت مراجعة التقرير ولم يعد قابلًا للتعديل.',
  'You cannot review your own report.': 'لا يمكنك مراجعة تقريرك.',
  'You cannot see this employee’s reports.': 'لا تملك صلاحية عرض تقارير هذا الموظف.',
  'Only the employee’s manager or HR can review this report.': 'مدير الموظف أو الموارد البشرية فقط يمكنهم مراجعة التقرير.',

  // Reviews
  'Review not found.': 'التقييم غير موجود.',
  'Review cycle not found.': 'دورة التقييم غير موجودة.',
  'This review cycle is closed.': 'دورة التقييم مغلقة.',
  'This cycle is not open.': 'دورة التقييم غير مفتوحة.',
  'No active employees to review in this cycle.': 'لا يوجد موظفون نشطون لتقييمهم في هذه الدورة.',
  'The criteria weights must add up to 100.': 'يجب أن يكون مجموع أوزان المعايير 100.',
  'The period must end after it starts.': 'يجب أن تكون نهاية الفترة بعد بدايتها.',
  'The due date must be after the period starts.': 'يجب أن يكون آخر موعد بعد بداية الفترة.',
  'Each score must be a whole number from 1 to 5.': 'يجب أن تكون كل درجة رقمًا صحيحًا من 1 إلى 5.',
  'Your self review was already sent.': 'تم إرسال تقييمك لنفسك بالفعل.',
  'You cannot review yourself.': 'لا يمكنك تقييم نفسك هنا.',
  'You cannot see this employee’s reviews.': 'لا تملك صلاحية عرض تقييمات هذا الموظف.',
  'Only the employee’s manager or HR can write this review.': 'مدير الموظف أو الموارد البشرية فقط يمكنهم كتابة التقييم.',
  'This review was already shared with the employee.': 'تمت مشاركة التقييم مع الموظف بالفعل.',
  'The manager has not finished this review yet, or it was already shared.': 'لم ينهِ المدير التقييم بعد، أو تمت مشاركته بالفعل.',

  // Hiring
  'Job not found.': 'الوظيفة غير موجودة.',
  'This job is not open.': 'هذه الوظيفة مغلقة.',
  'Careers page not found.': 'صفحة الوظائف غير موجودة.',
  'Candidate not found.': 'المتقدم غير موجود.',
  'This candidate is already hired.': 'تم تعيين هذا المتقدم بالفعل.',
  'A hired candidate is now an employee record; it cannot be erased here.': 'أصبح المتقدم موظفًا، لذلك لا يمكن حذفه من هنا.',
  'Use the hire action to turn a candidate into an employee.': 'استخدم زر التعيين لتحويل المتقدم إلى موظف.',
  'Mark the offer as accepted before hiring.': 'سجّل قبول العرض أولًا.',
  'A fixed-term offer needs termMonths.': 'العرض محدد المدة يحتاج عدد الأشهر.',
  'No CV for this candidate.': 'لا توجد سيرة ذاتية لهذا المتقدم.',
  'Attach your CV as a PDF.': 'أرفق السيرة الذاتية بصيغة PDF.',
  'The CV must be a PDF file.': 'يجب أن تكون السيرة الذاتية بصيغة PDF.',
  'The CV must be 5 MB or smaller.': 'يجب ألا يزيد حجم السيرة الذاتية على 5 ميجابايت.',
  'A note needs text.': 'اكتب الملاحظة.',
  'experienceMax is less than experienceMin.': 'أقصى خبرة أقل من أدنى خبرة.',
  'salaryMax is less than salaryMin.': 'أقصى راتب أقل من أدنى راتب.',
  'Requisition not found.': 'طلب الاحتياج غير موجود.',
  'Unknown requisition.': 'طلب الاحتياج غير موجود.',
  'Only an approved requisition can be posted.': 'يجب الموافقة على طلب الاحتياج قبل النشر.',
  'This requisition already has a job.': 'لطلب الاحتياج هذا وظيفة منشورة بالفعل.',
  'Say who is being replaced.': 'اكتب اسم الموظف الذي سيحل محله الموظف الجديد.',
  'Managers and HR only.': 'للمديرين والموارد البشرية فقط.',

  // Subscription
  'Invoice not found.': 'الفاتورة غير موجودة.',
  'This invoice is not open.': 'هذه الفاتورة غير مفتوحة.',
  'Bank transfer is for annual payments.': 'التحويل البنكي للدفع السنوي فقط.',
  'Subscriptions are not open yet. Everything is free for now.': 'الاشتراكات غير مفعّلة بعد. كل شيء مجاني حاليًا.',
  'The payment service is not available right now. Try again in a few minutes.': 'خدمة الدفع غير متاحة حاليًا. حاول بعد بضع دقائق.',
  'Bad signature.': 'الطلب غير موثوق.',

  // Legal figures (Basma's own staff)
  'Rule entry not found.': 'القيمة القانونية غير موجودة.',
  'No entry waiting for review there.': 'لا توجد قيمة بانتظار المراجعة هنا.',
  'There is already an entry of this rule from that date. Remove it first if it is scheduled.': 'توجد قيمة بنفس التاريخ. احذفها أولًا إذا لم تبدأ بعد.',
  'This entry is already in force. Add a new dated entry instead.': 'هذه القيمة سارية بالفعل. أضف قيمة جديدة بتاريخ.',
  'Tax brackets must go up in order.': 'يجب أن تكون شرائح الضريبة مرتبة.',
  'The last tax bracket must have no upper limit (upTo: null).': 'يجب أن تكون آخر شريحة ضريبة بدون حد أقصى.',
  'The highest insurable wage must be above the lowest.': 'يجب أن يكون الحد الأقصى للأجر التأميني أعلى من الحد الأدنى.',
  'incomeTax.brackets must list 1 to 20 brackets.': 'اكتب من شريحة إلى 20 شريحة ضريبة.',
  'data must be an object.': 'البيانات غير صحيحة.',

  // General
  'Not found.': 'غير موجود.',
  'Not Found': 'غير موجود.',
  Unauthorized: 'انتهت الجلسة. سجّل الدخول مرة أخرى.',
  Forbidden: 'غير مسموح لك بهذا الإجراء.',
  'Forbidden resource': 'غير مسموح لك بهذا الإجراء.',
  'Invalid value.': 'توجد قيمة غير صحيحة.',
  'Internal server error': 'حدثت مشكلة لدينا. حاول مرة أخرى بعد قليل.',
  'Cannot reach the server.': 'تعذّر الاتصال بالخادم. تأكد من الإنترنت وحاول مرة أخرى.',
};

const STATE: Record<string, string> = {
  pending: 'قيد الانتظار',
  approved: 'موافق عليه',
  rejected: 'مرفوض',
  cancelled: 'ملغي',
  accepted: 'مقبول',
  withdrawn: 'مسحوب',
  done: 'منتهٍ',
  hired: 'تم تعيينه',
};
const state = (s: string): string => STATE[s] ?? s;

/** Unique indexes, by a part of their name. */
const DUPLICATE: Array<[string, string]> = [
  ['users_email', 'هذا البريد مسجّل من قبل.'],
  ['national_id', 'هذا الرقم القومي مسجّل لموظف آخر.'],
  ['employees_company_id_code', 'كود الموظف هذا مستخدم من قبل.'],
  ['slug', 'هذا العنوان مستخدم. اختر عنوانًا آخر.'],
  ['departments', 'يوجد قسم بنفس الاسم.'],
  ['shifts', 'توجد وردية بنفس الاسم.'],
  ['holidays', 'توجد إجازة رسمية في نفس اليوم.'],
];

const PATTERNS: Array<[RegExp, (...m: string[]) => string]> = [
  [/^Not enough leave balance: (-?[\d.]+) day\(s\) available\.$/, (n) => `الرصيد غير كافٍ. المتاح ${n} يوم.`],
  [/^Casual leave is limited to ([\d.]+) day\(s\) a year\.$/, (n) => `العارضة بحد أقصى ${n} أيام في السنة.`],
  [/^Hajj leave is up to (\d+) days\.$/, (n) => `إجازة الحج حتى ${n} يوم.`],
  [/^Hajj leave needs (\d+) years of service\.$/, (n) => `إجازة الحج تحتاج ${n} سنوات خدمة.`],
  [/^Maternity leave can be taken (\d+) times during service\.$/, (n) => `إجازة الوضع بحد أقصى ${n} مرات طوال مدة الخدمة.`],
  [/^Maternity leave is up to (\d+) days\.$/, (n) => `إجازة الوضع حتى ${n} يوم.`],
  [/^Payroll for (.+?) is already approved(?:; (?:start from the next month|pick a later month))?\.$/, (p) => `كشف رواتب ${p} معتمد بالفعل. اختر شهرًا بعده.`],
  [/^Adjustment for an employee not paid in (.+?): .*$/, (p) => `يوجد تعديل لموظف ليس له راتب في ${p}.`],
  [/^At most (\d+) days at a time\.$/, (n) => `بحد أقصى ${n} يوم في المرة.`],
  [/^Punches older than (\d+) days must be added by HR\.$/, (n) => `البصمات الأقدم من ${n} أيام تضيفها الموارد البشرية فقط.`],
  [/^Reports can be written up to (\d+) days back\.$/, (n) => `تُكتب التقارير حتى ${n} أيام سابقة.`],
  [/^Rate every criterion before sending: (.*)$/, (c) => `قيّم كل المعايير قبل الإرسال: ${c}`],
  [/^(?:Request|The request|Requisition|This resignation) is already (.+)\.$/, (s) => `هذا الطلب ${state(s)} بالفعل.`],
  [/^The candidate is (.+)\.$/, (s) => `المتقدم ${state(s)} بالفعل.`],
  [/^The free plan is for up to (\d+) active employees; you have (\d+)\.$/, (a, b) => `الباقة المجانية حتى ${a} موظفين، ولديك ${b}.`],
  [/^(.+) has it\. Take it back first\.$/, (n) => `العهدة مع ${n}. استلمها أولًا.`],
  [/^“(.+)” is required\.$/, (f) => `«${f}» مطلوب.`],
  [/^“(.+)” must be a link \(http…\)\.$/, (f) => `«${f}» يجب أن يكون رابطًا يبدأ بـ http.`],
  [/^“(.+)” must be a number\.$/, (f) => `«${f}» يجب أن يكون رقمًا.`],
  [/^(\w+\.\w+) must be between (.+) and (.+)\.$/, (f, a, b) => `${f}: يجب أن يكون بين ${a} و${b}.`],
  [/^(\w+\.\w+) must be a (?:whole )?number\.$/, (f) => `${f}: يجب أن يكون رقمًا.`],
  [/^Unknown (?:criterion|fields|report field|rule kind):? .*$/, () => 'توجد بيانات غير معروفة. حدّث الصفحة وحاول مرة أخرى.'],
  [/^(?:No rule pack for|Rule pack for) .*$/, () => 'القيم القانونية لهذه الدولة غير محمّلة.'],
  [/^The payroll engine cannot use this entry: (.*)$/, (m) => `لا يمكن لحساب الرواتب استخدام هذه القيمة: ${m}`],
  [/^ThrottlerException.*$/, () => 'محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.'],
  [/^Already exists \((.+)\)\.$/, (c) => DUPLICATE.find(([k]) => c.includes(k))?.[1] ?? 'هذه البيانات مسجّلة من قبل.'],
  [/^Refers to a record that does not exist .*$/, () => 'أحد الاختيارات لم يعد موجودًا. حدّث الصفحة وحاول مرة أخرى.'],
  [/^Value not allowed .*$/, () => 'توجد قيمة غير مسموح بها.'],
];

/** Names for the fields class-validator complains about. */
const FIELD: Record<string, string> = {
  email: 'البريد الإلكتروني', password: 'كلمة المرور', newPassword: 'كلمة المرور الجديدة', currentPassword: 'كلمة المرور الحالية',
  fullName: 'الاسم', fullNameEn: 'الاسم بالإنجليزية', ownerName: 'اسمك', companyName: 'اسم الشركة', name: 'الاسم',
  title: 'العنوان', code: 'الكود', phone: 'الموبايل', nationalId: 'الرقم القومي', birthDate: 'تاريخ الميلاد',
  hireDate: 'تاريخ التعيين', basicSalary: 'الأساسي', allowances: 'البدلات', insurableWage: 'الأجر التأميني',
  insuranceNumber: 'الرقم التأميني', bankAccount: 'الحساب البنكي', bankName: 'البنك', jobTitle: 'المسمى الوظيفي',
  departmentId: 'القسم', managerId: 'المدير', shiftId: 'الوردية', employeeId: 'الموظف', role: 'الدور',
  startDate: 'تاريخ البداية', endDate: 'تاريخ النهاية', lastDay: 'آخر يوم', dueDate: 'آخر موعد', date: 'التاريخ',
  period: 'الشهر', startPeriod: 'شهر البداية', amount: 'المبلغ', days: 'عدد الأيام', reason: 'السبب',
  note: 'الملاحظة', details: 'التفاصيل', link: 'الرابط', slug: 'عنوان صفحة الوظائف', startTime: 'وقت البداية',
  endTime: 'وقت النهاية', kind: 'النوع', type: 'النوع', body: 'النص', summary: 'الملخص', value: 'القيمة',
  serial: 'السيريال', totpCode: 'كود التحقق', commercialRegister: 'السجل التجاري', taxNumber: 'الرقم الضريبي',
  addressedTo: 'موجّه لـ',
};

/** Checks whose rule is worth spelling out. */
const CHECK: Array<[RegExp, (...m: string[]) => string]> = [
  [/must be longer than or equal to (\d+) characters/, (n) => `${n} حروف على الأقل`],
  [/must be shorter than or equal to (\d+) characters/, (n) => `${n} حرف كحد أقصى`],
  [/must not be less than ([\d.]+)/, (n) => `أقل قيمة ${n}`],
  [/must not be greater than ([\d.]+)/, (n) => `أكبر قيمة ${n}`],
  [/must be 14 digits/, () => '14 رقمًا ويبدأ بـ 2 أو 3'],
  [/Egyptian mobile/, () => 'رقم مصري من 11 رقمًا (01xxxxxxxxx)'],
  [/IBAN/, () => 'حروف إنجليزية كبيرة وأرقام بدون مسافات'],
  [/must be digits/, () => 'أرقام فقط'],
  [/slug must be/, () => 'من 3 إلى 40 حرفًا إنجليزيًا صغيرًا أو أرقامًا أو شرطة'],
  [/start with http/, () => 'يجب أن يبدأ بـ http:// أو https://'],
  [/should not be empty/, () => 'مطلوب'],
];

/** "login.email must be an email" becomes "البريد الإلكتروني: غير صحيح." */
function field(message: string): string | null {
  const m = /^(?:each value in )?([\w.]+) (?:must|should)\b/.exec(message);
  if (!m) return null;
  const key = m[1]!.split('.').filter((p) => !/^\d+$/.test(p)).pop()!;
  for (const [re, text] of CHECK) {
    const c = re.exec(message);
    if (c) return `${FIELD[key] ?? key}: ${text(...c.slice(1))}.`;
  }
  return `${FIELD[key] ?? key}: غير صحيح.`;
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
  if (status === 429) return 'محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.';
  return status >= 500 ? 'الخادم لا يستجيب حاليًا. حاول مرة أخرى بعد قليل.' : 'حدثت مشكلة. حاول مرة أخرى.';
}
