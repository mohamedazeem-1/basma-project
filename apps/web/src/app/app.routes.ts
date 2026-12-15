import type { Routes } from '@angular/router';
import { authGuard, guestGuard, myProfileGuard, roleGuard } from './core/auth';
import { adminGuard, adminGuestGuard } from './core/admin-auth';

const HR = roleGuard('owner', 'hr');
const PAYROLL = roleGuard('owner', 'hr', 'accountant');
const MANAGERS = roleGuard('owner', 'hr', 'manager');
const BILLING = roleGuard('owner', 'accountant');
/** Pages about other people. A plain employee is sent home. */
const STAFF = roleGuard('owner', 'hr', 'accountant', 'manager');

export const routes: Routes = [
  { path: 'login', data: { seo: { title: ['دخول', 'Sign in'], description: ['سجّل الدخول إلى حساب شركتك على بصمة.', 'Sign in to your company on Basma.'] } }, canActivate: [guestGuard], loadComponent: () => import('./auth/login').then((m) => m.Login) },
  { path: 'privacy', data: { page: 'privacy', seo: { title: ['سياسة الخصوصية', 'Privacy policy'], description: ['كيف تجمع بصمة البيانات الشخصية وتحميها وفقًا للقانون 151 لسنة 2020.', 'How Basma collects and protects personal data under Law 151 of 2020.'] } }, loadComponent: () => import('./marketing/legal').then((m) => m.LegalPage) },
  { path: 'terms', data: { page: 'terms', seo: { title: ['شروط الاستخدام', 'Terms of service'], description: ['شروط استخدام بصمة: الاشتراك والدفع والبيانات والمسؤولية.', 'Basma terms of service: subscription, payment, data and liability.'] } }, loadComponent: () => import('./marketing/legal').then((m) => m.LegalPage) },
  { path: 'forgot-password', data: { seo: { title: ['نسيت كلمة المرور', 'Forgot password'], noindex: true } }, canActivate: [guestGuard], loadComponent: () => import('./auth/forgot-password').then((m) => m.ForgotPassword) },
  { path: 'reset-password', data: { seo: { title: ['كلمة مرور جديدة', 'New password'], noindex: true } }, loadComponent: () => import('./auth/forgot-password').then((m) => m.ResetPassword) },
  { path: 'signup', data: { seo: { title: ['سجّل شركتك', 'Register your company'], description: ['سجّل شركتك على بصمة وابدأ مجانًا بدون بطاقة دفع.', 'Register your company on Basma and start free, no card needed.'] } }, canActivate: [guestGuard], loadComponent: () => import('./auth/signup').then((m) => m.Signup) },
  // Basma's internal admin panel (staff accounts, separate sign-in).
  { path: 'admin/login', canActivate: [adminGuestGuard], loadComponent: () => import('./admin/admin-login').then((m) => m.AdminLogin) },
  {
    path: 'admin',
    canActivate: [adminGuard],
    loadComponent: () => import('./admin/admin-shell').then((m) => m.AdminShell),
    children: [
      { path: '', loadComponent: () => import('./admin/admin-companies').then((m) => m.AdminCompanies) },
      { path: 'rules', loadComponent: () => import('./admin/admin-rules').then((m) => m.AdminRules) },
      { path: 'billing', loadComponent: () => import('./admin/admin-billing').then((m) => m.AdminBilling) },
    ],
  },
  // Public: a company's careers page.
  { path: 'careers/:slug', data: { seo: { title: ['الوظائف', 'Careers'], description: ['الوظائف المتاحة والتقديم أونلاين.', 'Open jobs; apply online.'] } }, loadComponent: () => import('./careers/careers').then((m) => m.Careers) },
  {
    path: 'app/attendance/qr',
    canActivate: [authGuard, roleGuard('owner', 'hr', 'manager')],
    loadComponent: () => import('./attendance/qr-screen').then((m) => m.QrScreen),
  },
  {
    path: 'app',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/shell').then((m) => m.Shell),
    children: [
      { path: '', loadComponent: () => import('./dashboard/dashboard').then((m) => m.Dashboard) },
      { path: 'me', canActivate: [myProfileGuard], children: [] },
      { path: 'my-attendance', loadComponent: () => import('./me/my-attendance').then((m) => m.MyAttendance) },
      { path: 'account', loadComponent: () => import('./me/account-security').then((m) => m.AccountSecurity) },
      { path: 'my-requests', loadComponent: () => import('./me/my-requests').then((m) => m.MyRequests) },
      { path: 'my-pay', loadComponent: () => import('./me/my-pay').then((m) => m.MyPay) },
      { path: 'employees', canActivate: [STAFF], loadComponent: () => import('./employees/employee-list').then((m) => m.EmployeeList) },
      { path: 'employees/new', canActivate: [HR], loadComponent: () => import('./employees/employee-form').then((m) => m.EmployeeForm) },
      { path: 'employees/:id', loadComponent: () => import('./employees/employee-profile').then((m) => m.EmployeeProfile) },
      { path: 'employees/:id/edit', canActivate: [HR], loadComponent: () => import('./employees/employee-form').then((m) => m.EmployeeForm) },
      {
        path: 'employees/:id/onboarding',
        loadComponent: () => import('./employees/onboarding').then((m) => m.OnboardingPage),
      },
      { path: 'hiring', canActivate: [HR], loadComponent: () => import('./hiring/jobs').then((m) => m.Jobs) },
      { path: 'hiring/requisitions', canActivate: [MANAGERS], loadComponent: () => import('./hiring/requisitions').then((m) => m.Requisitions) },
      { path: 'hiring/jobs/:id', canActivate: [HR], loadComponent: () => import('./hiring/pipeline').then((m) => m.Pipeline) },
      { path: 'hiring/candidates/:id', canActivate: [HR], loadComponent: () => import('./hiring/candidate').then((m) => m.CandidatePage) },
      { path: 'employees/:id/offboarding', canActivate: [HR], loadComponent: () => import('./employees/offboarding').then((m) => m.Offboarding) },
      { path: 'attendance', canActivate: [STAFF], loadComponent: () => import('./attendance/attendance').then((m) => m.Attendance) },
      { path: 'leave', loadComponent: () => import('./leave/leave-requests').then((m) => m.LeaveRequests) },
      {
        path: 'leave/balances',
        canActivate: [roleGuard('owner', 'hr', 'accountant', 'manager')],
        loadComponent: () => import('./leave/leave-balances').then((m) => m.LeaveBalances),
      },
      { path: 'payroll', canActivate: [PAYROLL], loadComponent: () => import('./payroll/payroll-runs').then((m) => m.PayrollRuns) },
      { path: 'payroll/:id', canActivate: [PAYROLL], loadComponent: () => import('./payroll/payroll-run').then((m) => m.PayrollRunPage) },
      {
        path: 'payroll/:runId/employees/:employeeId',
        canActivate: [PAYROLL],
        loadComponent: () => import('./payroll/payslip').then((m) => m.Payslip),
      },
      { path: 'deductions', canActivate: [PAYROLL], loadComponent: () => import('./payroll/deductions').then((m) => m.Deductions) },
      { path: 'raises', canActivate: [HR], loadComponent: () => import('./payroll/raises').then((m) => m.Raises) },
      { path: 'tasks', loadComponent: () => import('./people/tasks').then((m) => m.Tasks) },
      { path: 'reports', loadComponent: () => import('./people/daily-reports').then((m) => m.DailyReports) },
      { path: 'reviews', loadComponent: () => import('./people/reviews').then((m) => m.Reviews) },
      { path: 'reviews/:id', loadComponent: () => import('./people/review').then((m) => m.ReviewPage) },
      { path: 'job-roles', canActivate: [HR], loadComponent: () => import('./people/job-roles').then((m) => m.JobRoles) },
      { path: 'announcements', loadComponent: () => import('./people/announcements').then((m) => m.Announcements) },
      { path: 'assets', canActivate: [HR], loadComponent: () => import('./people/assets').then((m) => m.Assets) },
      { path: 'requests', canActivate: [HR], loadComponent: () => import('./people/hr-requests').then((m) => m.HrRequests) },
      { path: 'schedule', canActivate: [MANAGERS], loadComponent: () => import('./settings/schedule').then((m) => m.Schedule) },
      { path: 'audit', canActivate: [HR], loadComponent: () => import('./settings/audit-log').then((m) => m.AuditLog) },
      { path: 'settings', canActivate: [HR], loadComponent: () => import('./settings/company-settings').then((m) => m.CompanySettings) },
      { path: 'billing', canActivate: [BILLING], loadComponent: () => import('./settings/billing').then((m) => m.BillingPage) },
      { path: 'billing/invoices/:id', canActivate: [BILLING], loadComponent: () => import('./settings/invoice-print').then((m) => m.InvoicePrint) },
    ],
  },
  // The public site: what Basma is, prices, and the free trial.
  { path: '', pathMatch: 'full', loadComponent: () => import('./marketing/landing').then((m) => m.Landing) },
  { path: '**', redirectTo: 'app' },
];
