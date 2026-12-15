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
  hosting: ['لدى مزوّد استضافة سحابي متعاقد معه', 'with a cloud hosting provider under contract'] as T,
  updated: '2026-12-09',
};

/** Must match TERMS_VERSION in the API. */
export const TERMS_VERSION = '2026-12-09';

export const PRIVACY: LegalSection[] = [
  {
    title: ['من نحن، ومن المسؤول عن بياناتك', 'Who we are, and who is responsible for your data'],
    paragraphs: [
      [
        'بصمة نظام للموارد البشرية والحضور والرواتب للشركات في مصر. توضح هذه السياسة كيف نتعامل مع البيانات الشخصية وفقًا لقانون حماية البيانات الشخصية رقم 151 لسنة 2020.',
        'Basma is an HR, attendance and payroll system for companies in Egypt. This policy explains how we handle personal data under the Personal Data Protection Law No. 151 of 2020.',
      ],
      [
        'بيانات الموظفين التي تُدخلها الشركة في بصمة تكون الشركة (صاحب العمل) مسؤولة عنها (المتحكم)، ونحن نعالجها نيابة عنها ووفقًا لتعليماتها (المعالج). أما بيانات حساب الشركة والفواتير وزوار الموقع فنحن المسؤولون عنها.',
        'For employee data a company enters into Basma, the company (the employer) is the controller and we process it on its behalf and on its instructions (the processor). For company account, billing and website visitor data, we are the controller.',
      ],
    ],
  },
  {
    title: ['البيانات التي نجمعها', 'The data we collect'],
    bullets: [
      ['بيانات حساب الشركة: اسم الشركة، واسم المستخدمين وبريدهم الإلكتروني وأرقام موبايلاتهم.', 'Company account: the company name, and the names, emails and mobile numbers of its users.'],
      [
        'بيانات الموظفين التي تُدخلها الشركة: الاسم، الرقم القومي، بيانات التواصل، الوظيفة والقسم، الراتب والبدلات، الحساب البنكي، بيانات التأمينات، والمستندات مثل صورة البطاقة والشهادات.',
        'Employee data the company enters: name, national ID, contact details, job and department, pay and allowances, bank account, social insurance details, and documents such as ID copies and certificates.',
      ],
      [
        'الحضور: مواعيد الحضور والانصراف، والموقع لحظة البصمة فقط، وصورة سيلفي إذا فعّلتها الشركة.',
        'Attendance: check-in and check-out times, the location at the moment of checking in only, and a selfie if the company turns it on.',
      ],
      [
        'الإجازات والطلبات وتقييمات الأداء والتقارير اليومية والعهد والخطابات.',
        'Leave, requests, performance reviews, daily reports, company assets and letters.',
      ],
      [
        'الدفع: الفواتير وطريقة الدفع. تُكتب بيانات البطاقة لدى Paymob وليس لدينا، ونحتفظ فقط برمز (token) للتجديد التلقائي إذا اخترته.',
        'Payment: invoices and the payment method. Card details are entered at Paymob, not with us; we keep only a token for automatic renewal if you choose it.',
      ],
      ['بيانات تقنية للأمان: عنوان الـ IP وسجل العمليات المهمة (من فعل ماذا ومتى).', 'Technical data for security: IP addresses and a log of important actions (who did what, and when).'],
    ],
  },
  {
    title: ['فيمَ نستخدمها', 'What we use it for'],
    bullets: [
      ['تشغيل الخدمة: الحضور والإجازات وحساب الرواتب والتأمينات والضرائب والتقارير.', 'Running the service: attendance, leave, payroll, insurance and tax calculations, and reports.'],
      ['إرسال إشعارات الخدمة بالبريد الإلكتروني أو الرسائل أو على الموبايل.', 'Sending service notices by email, text message or phone notification.'],
      ['الأمان ومنع الاحتيال، والدعم الفني، والفواتير.', 'Security and fraud prevention, support, and billing.'],
      ['الالتزام بالقانون عندما تطلب جهة رسمية ذلك بشكل قانوني.', 'Complying with the law when an authority lawfully asks.'],
    ],
    paragraphs: [['لا نبيع بياناتك، ولا نستخدمها في الإعلانات.', 'We do not sell your data or use it for advertising.']],
  },
  {
    title: ['الموقع والسيلفي', 'Location and selfies'],
    paragraphs: [
      [
        'يطلب التطبيق الموافقة على الموقع والسيلفي مرة واحدة قبل أول بصمة. يُقرأ الموقع لحظة البصمة فقط، وليس طوال اليوم. ومن لا يوافق يمكنه تسجيل الحضور بكود QR في المكتب. يرى صور السيلفي الموظف ومديره والموارد البشرية، وتُحذف تلقائيًا بعد 90 يومًا.',
        'The app asks for consent to location and selfies once, before the first check-in. Location is read only at the moment of checking in, not during the day. Anyone who declines can check in with the QR code at the office. Selfies are seen by the employee, their manager and HR, and are deleted automatically after 90 days.',
      ],
    ],
  },
  {
    title: ['من يرى البيانات', 'Who sees the data'],
    bullets: [
      [
        'داخل الشركة، كل شخص حسب دوره: يرى الموظف بياناته، ويرى المدير فريقه بدون الرقم القومي والرواتب، وترى الموارد البشرية والمحاسب ما يحتاجه عملهم.',
        'Within the company, by role: employees see their own data, managers see their team without national IDs or pay, and HR and accounting see what their work needs.',
      ],
      ['فريق بصمة: فقط عندما يكون ذلك ضروريًا للدعم الفني أو الأمان.', 'The Basma team: only when needed for support or security.'],
      [
        'مزوّدو خدمات يعملون لحسابنا: الاستضافة، وPaymob للدفع، ومزوّد البريد الإلكتروني، ومزوّد الرسائل، وخدمة إشعارات الموبايل، وخدمة تسجيل الأعطال (تصلها تفاصيل العطل التقنية ورقم المستخدم فقط، بدون بيانات الموظفين). يحصل كل منهم على ما يحتاجه فقط.',
        'Service providers working for us: hosting, Paymob for payments, our email provider, our text message provider, the phone notification service, and an error reporting service (it receives technical details of the error and a user number only, no employee data). Each gets only what it needs.',
      ],
      ['الجهات الرسمية عندما يُلزم القانون بذلك.', 'Authorities, when the law requires it.'],
    ],
  },
  {
    title: ['كيف نحمي البيانات', 'How we protect it'],
    bullets: [
      ['كل الاتصال مشفّر (HTTPS).', 'All connections are encrypted (HTTPS).'],
      [
        'الرقم القومي والحساب البنكي والسيلفي والمستندات والسير الذاتية مشفّرة داخل قاعدة البيانات.',
        'National IDs, bank accounts, selfies, documents and CVs are encrypted inside the database.',
      ],
      ['بيانات كل شركة معزولة عن الشركات الأخرى على مستوى قاعدة البيانات.', 'Each company’s data is kept apart from other companies at the database level.'],
      ['سجل لكل تعديل مهم، والتحقق بخطوتين، والخروج من كل الأجهزة.', 'A log of every important change, two-step sign-in, and signing out of all devices.'],
    ],
  },
  {
    title: ['مكان البيانات', 'Where the data is kept'],
    paragraphs: [
      [
        `البيانات مخزّنة ${LEGAL.hosting[0]}. إذا احتجنا إلى نقل بيانات خارج مصر، فسيتم ذلك فقط بالشروط والتصاريح التي يتطلبها القانون 151 لسنة 2020.`,
        `The data is kept ${LEGAL.hosting[1]}. If we ever need to move data outside Egypt, it will only be under the conditions and permits Law 151 of 2020 requires.`,
      ],
    ],
  },
  {
    title: ['مدة احتفاظنا بالبيانات', 'How long we keep it'],
    paragraphs: [
      [
        'نحتفظ بالبيانات طوال مدة اشتراك الشركة. إذا توقف الاشتراك، تبقى البيانات محفوظة حتى تعود الشركة أو تنزّل نسخة منها. إذا طلبت الشركة حذف حسابها، نحذف البيانات عدا ما يُلزمنا القانون بالاحتفاظ به (مثل سجلات الرواتب والضرائب) للمدة التي يحددها القانون.',
        'We keep data while the company’s subscription is active. If the subscription stops, the data stays so the company can come back or download a copy. If the company asks us to delete its account, we delete the data except what the law requires us to keep (such as payroll and tax records) for as long as the law requires.',
      ],
    ],
  },
  {
    title: ['حقوقك', 'Your rights'],
    paragraphs: [
      [
        'من حقك أن تعرف البيانات التي لدينا عنك وتحصل على نسخة منها، وأن تصحّحها، وأن تطلب حذفها أو تعترض على استخدامها في الحدود التي يسمح بها القانون. يمكن للموظف تنزيل نسخة من بياناته من الموقع أو التطبيق. ولأن الشركة هي المسؤولة عن بيانات موظفيها، تُوجَّه الطلبات الأخرى أولًا إلى الموارد البشرية في شركتك، ونحن نساعدهم على تنفيذها.',
        'You have the right to know what data we hold about you and get a copy, to correct it, and to ask for it to be deleted or object to its use within the limits of the law. Employees can download a copy of their data from the website or the app. Since the company is the controller of its employees’ data, other requests go to your company’s HR first, and we help them carry them out.',
      ],
      [
        'إذا كانت لديك شكوى، يمكنك التواصل معنا، أو تقديم شكوى إلى مركز حماية البيانات الشخصية.',
        'If you have a complaint, contact us, or file one with the Personal Data Protection Centre.',
      ],
    ],
  },
  {
    title: ['الكوكيز', 'Cookies'],
    paragraphs: [
      [
        'لا نستخدم ملفات تعريف الارتباط (كوكيز) للإعلانات أو التتبّع. يحفظ الموقع في المتصفح بيانات الدخول واختيار اللغة والمظهر فقط.',
        'We use no advertising or tracking cookies. The website stores only your sign-in, language and theme choices in your browser.',
      ],
    ],
  },
  {
    title: ['التعديلات والتواصل', 'Changes and contact'],
    paragraphs: [
      [
        'إذا غيّرنا هذه السياسة سنكتب تاريخ التعديل في الأعلى، وإذا كان التغيير مهمًا سنبلّغ أصحاب الحسابات. لأي سؤال عن بياناتك راسلنا على',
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
        'هذه الشروط اتفاق بين بصمة والشركة التي تسجّل حسابًا. ويؤكد من يسجّل أنه مفوّض بالموافقة نيابة عن الشركة. استخدام الخدمة يعني الموافقة على هذه الشروط وعلى سياسة الخصوصية.',
        'These terms are an agreement between Basma and the company that opens an account. The person who signs up confirms they may agree on the company’s behalf. Using the service means accepting these terms and the privacy policy.',
      ],
    ],
  },
  {
    title: ['الخدمة', 'The service'],
    paragraphs: [
      [
        'تقدّم بصمة أدوات للحضور والإجازات والرواتب والتأمينات والضرائب والتوظيف وتقييم الأداء. الحسابات مبنية على القوانين والقرارات المعروفة لنا ونحدّثها، لكنها ليست استشارة قانونية أو ضريبية. الشركة مسؤولة عن مراجعة الرواتب والإقرارات قبل الصرف أو التقديم.',
        'Basma provides tools for attendance, leave, payroll, social insurance, tax, hiring and performance reviews. Calculations follow the laws and decrees we know of and keep updated, but they are not legal or tax advice. The company is responsible for reviewing payroll and filings before paying or submitting them.',
      ],
    ],
  },
  {
    title: ['الحساب والأمان', 'Accounts and security'],
    bullets: [
      ['الشركة مسؤولة عن المستخدمين الذين تضيفهم وعن صلاحياتهم.', 'The company is responsible for the users it adds and their roles.'],
      ['حافظوا على كلمات المرور، وننصح أصحاب الصلاحيات المالية بتفعيل التحقق بخطوتين.', 'Keep passwords safe; we recommend two-step sign-in for anyone who can see or change pay.'],
      ['أبلغونا فورًا إذا اشتبهتم في دخول أحد إلى حساب بدون إذن.', 'Tell us at once if you think someone got into an account without permission.'],
    ],
  },
  {
    title: ['بيانات الموظفين', 'Employee data'],
    paragraphs: [
      [
        'الشركة هي المسؤولة عن بيانات موظفيها، ويجب أن يكون لديها سند قانوني لجمعها وأن تُبلغ الموظفين به. ونحن نعالج هذه البيانات فقط لتقديم الخدمة ووفقًا لسياسة الخصوصية.',
        'The company is the controller of its employees’ data and must have a legal basis to collect it and tell its employees. We process that data only to provide the service and as described in the privacy policy.',
      ],
    ],
  },
  {
    title: ['الاستخدام المسموح', 'Acceptable use'],
    bullets: [
      ['يُمنع استخدام الخدمة في أي أمر مخالف للقانون.', 'Do not use the service for anything unlawful.'],
      ['يُمنع محاولة اختراق الخدمة أو الوصول إلى بيانات شركة أخرى أو تعطيلها.', 'Do not try to break into the service, reach another company’s data, or disrupt it.'],
      ['يُمنع إعادة بيع الخدمة بدون اتفاق مكتوب معنا.', 'Do not resell the service without a written agreement with us.'],
    ],
  },
  {
    title: ['الاشتراك والدفع', 'Subscription and payment'],
    bullets: [
      ['الباقات والأسعار معلنة بالجنيه المصري في صفحة الأسعار، وتُضاف إليها ضريبة القيمة المضافة 14%.', 'Plans and prices are published in Egyptian pounds on the pricing page; 14% VAT is added.'],
      ['يحصل الحساب الجديد على 14 يومًا تجربة بدون بطاقة دفع.', 'New accounts get a 14-day trial with no card needed.'],
      [
        'إذا حفظت بطاقة، يتجدد الاشتراك تلقائيًا في موعده. يمكنك إيقاف التجديد التلقائي بحذف البطاقة من صفحة الاشتراك، ويستمر الاشتراك حتى نهاية الفترة المدفوعة.',
        'If you save a card, the subscription renews automatically when due. You can stop automatic renewal by removing the card on the subscription page; the subscription runs to the end of the paid period.',
      ],
      [
        'إذا لم تُدفع الفاتورة، توجد مهلة 7 أيام، بعدها يصبح الحساب للقراءة فقط حتى الدفع. لا تُحذف البيانات بسبب التأخير.',
        'If an invoice is not paid, there is a 7-day grace period; after that the account is read-only until payment. Data is not deleted because of late payment.',
      ],
      ['المبالغ المدفوعة عن فترة بدأت لا تُسترد، إلا إذا نص القانون على غير ذلك.', 'Amounts paid for a period that has started are not refunded, unless the law says otherwise.'],
    ],
  },
  {
    title: ['التشغيل والدعم', 'Availability and support'],
    paragraphs: [
      [
        'نعمل على أن تكون الخدمة متاحة طوال الوقت، لكنها قد تتوقف لفترات قصيرة للصيانة أو لأسباب خارجة عن إرادتنا. ونبلّغ عن الصيانة المخططة مسبقًا قدر الإمكان.',
        'We work to keep the service running at all times, but it may stop briefly for maintenance or for reasons beyond our control. We announce planned maintenance ahead when we can.',
      ],
    ],
  },
  {
    title: ['الملكية', 'Ownership'],
    paragraphs: [
      [
        'بيانات الشركة ملك للشركة، ويمكنها تنزيلها في أي وقت. أما البرنامج نفسه وعلامة بصمة فهما ملك لنا.',
        'The company’s data belongs to the company, which can download it at any time. The software and the Basma brand belong to us.',
      ],
    ],
  },
  {
    title: ['حدود المسؤولية', 'Limits of liability'],
    paragraphs: [
      [
        'في الحدود التي يسمح بها القانون، لا تتجاوز مسؤوليتنا عن أي مطالبة ما دفعته الشركة لنا خلال الـ 12 شهرًا السابقة، ولسنا مسؤولين عن الخسائر غير المباشرة مثل فوات الربح.',
        'As far as the law allows, our liability for any claim will not exceed what the company paid us in the previous 12 months, and we are not liable for indirect loss such as lost profit.',
      ],
    ],
  },
  {
    title: ['الإنهاء', 'Ending the agreement'],
    paragraphs: [
      [
        'يمكن للشركة إيقاف استخدام الخدمة في أي وقت. وقد نوقف حسابًا عند حدوث مخالفة جسيمة لهذه الشروط بعد إبلاغ صاحب الحساب، إلا في حالة وجود خطر عاجل.',
        'The company may stop using the service at any time. We may suspend an account for a serious breach of these terms after telling the account owner, unless there is an urgent risk.',
      ],
    ],
  },
  {
    title: ['القانون والتعديلات', 'Law and changes'],
    paragraphs: [
      [
        'تخضع هذه الشروط للقانون المصري، وتختص بها محاكم القاهرة. إذا غيّرنا الشروط سنبلّغ أصحاب الحسابات قبل سريان التغيير. لأي سؤال راسلنا على',
        'These terms are governed by Egyptian law, and the courts of Cairo have jurisdiction. If we change the terms we tell account owners before the change applies. For any question, write to',
      ],
    ],
  },
];
