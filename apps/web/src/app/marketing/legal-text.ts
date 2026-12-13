/**
 * Privacy policy and terms of service. A DRAFT written from what the system does; a lawyer must
 * review it before launch (docs/legal-review.md). Change LEGAL when the company details are known,
 * and TERMS_VERSION here and in apps/api/src/auth/auth.service.ts when the terms change.
 */

type T = [ar: string, en: string];

export interface LegalSection {
  title: T;
  paragraphs?: T[];
  bullets?: T[];
}

/**
 * Fill in before launch: the legal entity, its address and where data lives. The contact address
 * comes from the server's CONTACT_EMAIL setting.
 */
export const LEGAL = {
  /** The company that runs Basma, as registered. */
  entity: ['بصمة', 'Basma'] as T,
  /** Commercial registration and address, shown at the end of both pages. Empty = hidden. */
  address: ['', ''] as T,
  /** Where the servers are. */
  hosting: ['عند مزوّد استضافة سحابي متعاقدين معاه', 'with a cloud hosting provider under contract'] as T,
  updated: '2026-12-09',
};

/** Must match TERMS_VERSION in the API. */
export const TERMS_VERSION = '2026-12-09';

export const PRIVACY: LegalSection[] = [
  {
    title: ['مين إحنا، ومين المسؤول عن بياناتك', 'Who we are, and who is responsible for your data'],
    paragraphs: [
      [
        'بصمة نظام للموارد البشرية والحضور والمرتبات للشركات في مصر. السياسة دي بتشرح إزاي بنتعامل مع البيانات الشخصية طبقًا لقانون حماية البيانات الشخصية رقم 151 لسنة 2020.',
        'Basma is an HR, attendance and payroll system for companies in Egypt. This policy explains how we handle personal data under the Personal Data Protection Law No. 151 of 2020.',
      ],
      [
        'بيانات الموظفين اللي الشركة بتدخلها في بصمة، الشركة (صاحب العمل) هي المسؤولة عنها (المتحكم)، وإحنا بنعالجها نيابة عنها وحسب تعليماتها (المعالج). أما بيانات حساب الشركة والفواتير وزوار الموقع، فإحنا المسؤولين عنها.',
        'For employee data a company enters into Basma, the company (the employer) is the controller and we process it on its behalf and on its instructions (the processor). For company account, billing and website visitor data, we are the controller.',
      ],
    ],
  },
  {
    title: ['البيانات اللي بنجمعها', 'The data we collect'],
    bullets: [
      ['بيانات حساب الشركة: اسم الشركة، واسم وإيميل وموبايل المستخدمين.', 'Company account: the company name, and the names, emails and mobile numbers of its users.'],
      [
        'بيانات الموظفين اللي الشركة بتدخلها: الاسم، الرقم القومي، بيانات التواصل، الوظيفة والقسم، المرتب والبدلات، الحساب البنكي، بيانات التأمينات، والمستندات زي صورة البطاقة والشهادات.',
        'Employee data the company enters: name, national ID, contact details, job and department, pay and allowances, bank account, social insurance details, and documents such as ID copies and certificates.',
      ],
      [
        'الحضور: مواعيد الحضور والانصراف، والموقع لحظة البصمة بس، وصورة سيلفي لو الشركة فعّلتها.',
        'Attendance: check-in and check-out times, the location at the moment of checking in only, and a selfie if the company turns it on.',
      ],
      [
        'الإجازات والطلبات وتقييمات الأداء والتقارير اليومية والعهد والخطابات.',
        'Leave, requests, performance reviews, daily reports, company assets and letters.',
      ],
      [
        'الدفع: الفواتير وطريقة الدفع. بيانات الكارت بتتكتب عند Paymob مش عندنا، وإحنا بنحتفظ برمز (token) بس عشان التجديد التلقائي لو اخترته.',
        'Payment: invoices and the payment method. Card details are entered at Paymob, not with us; we keep only a token for automatic renewal if you choose it.',
      ],
      ['بيانات تقنية للأمان: عنوان الـ IP وسجل العمليات المهمة (مين عمل إيه وإمتى).', 'Technical data for security: IP addresses and a log of important actions (who did what, and when).'],
    ],
  },
  {
    title: ['بنستخدمها في إيه', 'What we use it for'],
    bullets: [
      ['تشغيل الخدمة: الحضور والإجازات وحساب المرتبات والتأمينات والضرايب والتقارير.', 'Running the service: attendance, leave, payroll, insurance and tax calculations, and reports.'],
      ['إرسال إشعارات الخدمة بالإيميل أو الرسايل أو على الموبايل.', 'Sending service notices by email, text message or phone notification.'],
      ['الأمان ومنع الاحتيال، والدعم الفني، والفواتير.', 'Security and fraud prevention, support, and billing.'],
      ['الالتزام بالقانون لما جهة رسمية تطلب بشكل قانوني.', 'Complying with the law when an authority lawfully asks.'],
    ],
    paragraphs: [['مبنبيعش بياناتك، ومبنستخدمهاش في إعلانات.', 'We do not sell your data or use it for advertising.']],
  },
  {
    title: ['الموقع والسيلفي', 'Location and selfies'],
    paragraphs: [
      [
        'التطبيق بيطلب الموافقة على الموقع والسيلفي مرة واحدة قبل أول بصمة. الموقع بيتقري لحظة البصمة بس، مش طول اليوم. اللي مش موافق يقدر يبصم بكود QR في المكتب. صور السيلفي بيشوفها الموظف ومديره والـ HR، وبتتمسح لوحدها بعد 90 يوم.',
        'The app asks for consent to location and selfies once, before the first check-in. Location is read only at the moment of checking in, not during the day. Anyone who declines can check in with the QR code at the office. Selfies are seen by the employee, their manager and HR, and are deleted automatically after 90 days.',
      ],
    ],
  },
  {
    title: ['مين بيشوف البيانات', 'Who sees the data'],
    bullets: [
      [
        'جوه الشركة، كل واحد حسب دوره: الموظف بيشوف بياناته، والمدير بيشوف فريقه من غير الرقم القومي والمرتبات، والـ HR والمحاسب بيشوفوا اللي شغلهم محتاجه.',
        'Within the company, by role: employees see their own data, managers see their team without national IDs or pay, and HR and accounting see what their work needs.',
      ],
      ['فريق بصمة: بس لما يكون ده لازم للدعم الفني أو الأمان.', 'The Basma team: only when needed for support or security.'],
      [
        'مزوّدي خدمات بيشتغلوا لحسابنا: الاستضافة، Paymob للدفع، مزوّد الإيميل، مزوّد الرسايل، خدمة إشعارات الموبايل، وخدمة تسجيل الأعطال (بتوصلها تفاصيل العطل التقنية ورقم المستخدم بس، من غير بيانات الموظفين). كل واحد بياخد اللي محتاجه بس.',
        'Service providers working for us: hosting, Paymob for payments, our email provider, our text message provider, the phone notification service, and an error reporting service (it receives technical details of the error and a user number only, no employee data). Each gets only what it needs.',
      ],
      ['الجهات الرسمية لما القانون يلزم.', 'Authorities, when the law requires it.'],
    ],
  },
  {
    title: ['إزاي بنحمي البيانات', 'How we protect it'],
    bullets: [
      ['كل الاتصال مشفّر (HTTPS).', 'All connections are encrypted (HTTPS).'],
      [
        'الرقم القومي والحساب البنكي والسيلفي والمستندات والسير الذاتية متشفّرة جوه قاعدة البيانات.',
        'National IDs, bank accounts, selfies, documents and CVs are encrypted inside the database.',
      ],
      ['بيانات كل شركة معزولة عن الشركات التانية على مستوى قاعدة البيانات.', 'Each company’s data is kept apart from other companies at the database level.'],
      ['سجل لكل تعديل مهم، والتحقق بخطوتين، والخروج من كل الأجهزة.', 'A log of every important change, two-step sign-in, and signing out of all devices.'],
    ],
  },
  {
    title: ['مكان البيانات', 'Where the data is kept'],
    paragraphs: [
      [
        `البيانات متخزنة ${LEGAL.hosting[0]}. لو احتجنا ننقل بيانات برا مصر، ده هيحصل بس بالشروط والتصاريح اللي قانون 151 لسنة 2020 بيطلبها.`,
        `The data is kept ${LEGAL.hosting[1]}. If we ever need to move data outside Egypt, it will only be under the conditions and permits Law 151 of 2020 requires.`,
      ],
    ],
  },
  {
    title: ['بنحتفظ بالبيانات قد إيه', 'How long we keep it'],
    paragraphs: [
      [
        'بنحتفظ بالبيانات طول ما اشتراك الشركة شغال. لو الاشتراك وقف، البيانات بتفضل موجودة عشان الشركة ترجع أو تنزّل نسخة منها. لو الشركة طلبت مسح حسابها، بنمسح البيانات إلا اللي القانون بيلزم بالاحتفاظ بيه (زي سجلات المرتبات والضرايب) للمدة اللي القانون بيحددها.',
        'We keep data while the company’s subscription is active. If the subscription stops, the data stays so the company can come back or download a copy. If the company asks us to delete its account, we delete the data except what the law requires us to keep (such as payroll and tax records) for as long as the law requires.',
      ],
    ],
  },
  {
    title: ['حقوقك', 'Your rights'],
    paragraphs: [
      [
        'من حقك تعرف إيه البيانات اللي عندنا عنك وتاخد نسخة منها، وتصحّحها، وتطلب مسحها أو تعترض على استخدامها في الحدود اللي القانون بيسمح بيها. الموظف يقدر ينزّل نسخة من بياناته من الموقع أو التطبيق. ولأن الشركة هي المسؤولة عن بيانات موظفيها، الطلبات التانية بتروح للـ HR في شركتك الأول، وإحنا بنساعدهم ينفّذوها.',
        'You have the right to know what data we hold about you and get a copy, to correct it, and to ask for it to be deleted or object to its use within the limits of the law. Employees can download a copy of their data from the website or the app. Since the company is the controller of its employees’ data, other requests go to your company’s HR first, and we help them carry them out.',
      ],
      [
        'لو عندك شكوى، تقدر تتواصل معانا، أو تقدّم شكوى لمركز حماية البيانات الشخصية.',
        'If you have a complaint, contact us, or file one with the Personal Data Protection Centre.',
      ],
    ],
  },
  {
    title: ['الكوكيز', 'Cookies'],
    paragraphs: [
      [
        'مبنستخدمش كوكيز إعلانات ولا تتبّع. الموقع بيحفظ في المتصفح بيانات الدخول واختيار اللغة والشكل بس.',
        'We use no advertising or tracking cookies. The website stores only your sign-in, language and theme choices in your browser.',
      ],
    ],
  },
  {
    title: ['التعديلات والتواصل', 'Changes and contact'],
    paragraphs: [
      [
        'لو غيّرنا السياسة دي هنكتب تاريخ التعديل فوق، ولو التغيير مهم هنبلّغ أصحاب الحسابات. لأي سؤال عن بياناتك ابعتلنا على',
        'If we change this policy we update the date at the top, and we tell account owners about important changes. For any question about your data, write to',
      ],
    ],
  },
];

export const TERMS: LegalSection[] = [
  {
    title: ['الموافقة على الشروط', 'Accepting these terms'],
    paragraphs: [
      [
        'الشروط دي اتفاق بين بصمة والشركة اللي بتسجّل حساب. اللي بيسجّل بيأكد إنه مفوّض يوافق نيابة عن الشركة. استخدام الخدمة معناه الموافقة على الشروط دي وعلى سياسة الخصوصية.',
        'These terms are an agreement between Basma and the company that opens an account. The person who signs up confirms they may agree on the company’s behalf. Using the service means accepting these terms and the privacy policy.',
      ],
    ],
  },
  {
    title: ['الخدمة', 'The service'],
    paragraphs: [
      [
        'بصمة بتقدّم أدوات للحضور والإجازات والمرتبات والتأمينات والضرايب والتوظيف وتقييم الأداء. الحسابات معمولة على القوانين والقرارات اللي إحنا عارفينها وبنحدّثها، لكنها مش استشارة قانونية أو ضريبية. الشركة مسؤولة إنها تراجع المرتبات والإقرارات قبل الصرف أو التقديم.',
        'Basma provides tools for attendance, leave, payroll, social insurance, tax, hiring and performance reviews. Calculations follow the laws and decrees we know of and keep updated, but they are not legal or tax advice. The company is responsible for reviewing payroll and filings before paying or submitting them.',
      ],
    ],
  },
  {
    title: ['الحساب والأمان', 'Accounts and security'],
    bullets: [
      ['الشركة مسؤولة عن المستخدمين اللي بتضيفهم وصلاحياتهم.', 'The company is responsible for the users it adds and their roles.'],
      ['حافظوا على كلمات السر، وننصح أصحاب الصلاحيات المالية يفعّلوا التحقق بخطوتين.', 'Keep passwords safe; we recommend two-step sign-in for anyone who can see or change pay.'],
      ['بلّغونا فورًا لو شكّيتوا إن حد دخل حساب من غير إذن.', 'Tell us at once if you think someone got into an account without permission.'],
    ],
  },
  {
    title: ['بيانات الموظفين', 'Employee data'],
    paragraphs: [
      [
        'الشركة هي المسؤولة عن بيانات موظفيها، ولازم يكون عندها سند قانوني لجمعها وتبلّغ الموظفين بيه. إحنا بنعالج البيانات دي بس لتقديم الخدمة وحسب سياسة الخصوصية.',
        'The company is the controller of its employees’ data and must have a legal basis to collect it and tell its employees. We process that data only to provide the service and as described in the privacy policy.',
      ],
    ],
  },
  {
    title: ['الاستخدام المسموح', 'Acceptable use'],
    bullets: [
      ['ممنوع استخدام الخدمة في أي حاجة مخالفة للقانون.', 'Do not use the service for anything unlawful.'],
      ['ممنوع محاولة اختراق الخدمة أو الوصول لبيانات شركة تانية أو تعطيلها.', 'Do not try to break into the service, reach another company’s data, or disrupt it.'],
      ['ممنوع إعادة بيع الخدمة من غير اتفاق مكتوب معانا.', 'Do not resell the service without a written agreement with us.'],
    ],
  },
  {
    title: ['الاشتراك والدفع', 'Subscription and payment'],
    bullets: [
      ['الباقات والأسعار معلنة بالجنيه المصري في صفحة الأسعار، وبتتضاف عليها ضريبة القيمة المضافة 14%.', 'Plans and prices are published in Egyptian pounds on the pricing page; 14% VAT is added.'],
      ['الحساب الجديد بياخد 14 يوم تجربة من غير كارت.', 'New accounts get a 14-day trial with no card needed.'],
      [
        'لو حفظت كارت، الاشتراك بيتجدد لوحده في ميعاده. تقدر توقف التجديد التلقائي بمسح الكارت من صفحة الاشتراك، والاشتراك بيكمل لآخر الفترة المدفوعة.',
        'If you save a card, the subscription renews automatically when due. You can stop automatic renewal by removing the card on the subscription page; the subscription runs to the end of the paid period.',
      ],
      [
        'لو الفاتورة ماتدفعتش، فيه مهلة 7 أيام، وبعدها الحساب بيبقى للقراءة بس لحد الدفع. البيانات مبتتمسحش بسبب التأخير.',
        'If an invoice is not paid, there is a 7-day grace period; after that the account is read-only until payment. Data is not deleted because of late payment.',
      ],
      ['المبالغ المدفوعة عن فترة بدأت مش بتترد، إلا لو القانون بيقول غير كده.', 'Amounts paid for a period that has started are not refunded, unless the law says otherwise.'],
    ],
  },
  {
    title: ['التشغيل والدعم', 'Availability and support'],
    paragraphs: [
      [
        'بنشتغل عشان الخدمة تكون شغالة طول الوقت، لكن ممكن تقف لفترات قصيرة للصيانة أو لأسباب خارجة عن إرادتنا. بنبلّغ عن الصيانة المخططة قبلها على قد ما نقدر.',
        'We work to keep the service running at all times, but it may stop briefly for maintenance or for reasons beyond our control. We announce planned maintenance ahead when we can.',
      ],
    ],
  },
  {
    title: ['الملكية', 'Ownership'],
    paragraphs: [
      [
        'بيانات الشركة ملك الشركة، وتقدر تنزّلها في أي وقت. البرنامج نفسه وعلامة بصمة ملكنا.',
        'The company’s data belongs to the company, which can download it at any time. The software and the Basma brand belong to us.',
      ],
    ],
  },
  {
    title: ['حدود المسؤولية', 'Limits of liability'],
    paragraphs: [
      [
        'في حدود اللي القانون بيسمح بيه، مسؤوليتنا عن أي مطالبة مش هتعدّي اللي الشركة دفعته لينا في الـ 12 شهر اللي قبلها، ومش مسؤولين عن الخسارة غير المباشرة زي فوات الربح.',
        'As far as the law allows, our liability for any claim will not exceed what the company paid us in the previous 12 months, and we are not liable for indirect loss such as lost profit.',
      ],
    ],
  },
  {
    title: ['الإنهاء', 'Ending the agreement'],
    paragraphs: [
      [
        'الشركة تقدر توقف استخدام الخدمة في أي وقت. إحنا ممكن نوقف حساب لو حصلت مخالفة جسيمة للشروط دي بعد ما نبلّغ صاحب الحساب، إلا لو فيه خطر عاجل.',
        'The company may stop using the service at any time. We may suspend an account for a serious breach of these terms after telling the account owner, unless there is an urgent risk.',
      ],
    ],
  },
  {
    title: ['القانون والتعديلات', 'Law and changes'],
    paragraphs: [
      [
        'الشروط دي خاضعة للقانون المصري، ومحاكم القاهرة هي المختصة. لو غيّرنا الشروط هنبلّغ أصحاب الحسابات قبل ما التغيير يسري. لأي سؤال ابعتلنا على',
        'These terms are governed by Egyptian law, and the courts of Cairo have jurisdiction. If we change the terms we tell account owners before the change applies. For any question, write to',
      ],
    ],
  },
];
