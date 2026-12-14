import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { config } from './config.js';
import { DbModule } from './db/db.module.js';
import { AuthGuard } from './common/auth.guard.js';
import { AuthModule } from './auth/auth.module.js';
import { CompaniesModule } from './companies/companies.module.js';
import { EmployeesModule } from './employees/employees.module.js';
import { RulesModule } from './rules/rules.module.js';
import { AttendanceModule } from './attendance/attendance.module.js';
import { LeaveModule } from './leave/leave.module.js';
import { PayrollModule } from './payroll/payroll.module.js';
import { OnboardingModule } from './onboarding/onboarding.module.js';
import { RecruitingModule } from './recruiting/recruiting.module.js';
import { AdminModule } from './admin/admin.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { DocumentsModule } from './documents/documents.module.js';
import { ResignationsModule } from './resignations/resignations.module.js';
import { AuditModule } from './audit/audit.module.js';
import { ScheduleModule } from './schedule/schedule.module.js';
import { DeductionsModule } from './deductions/deductions.module.js';
import { SalariesModule } from './salaries/salaries.module.js';
import { ContractsModule } from './contracts/contracts.module.js';
import { AssetsModule } from './assets/assets.module.js';
import { RequestsModule } from './requests/requests.module.js';
import { AnnouncementsModule } from './announcements/announcements.module.js';
import { RequisitionsModule } from './requisitions/requisitions.module.js';
import { BillingModule, SubscriptionGuard } from './billing/billing.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { ReviewsModule } from './reviews/reviews.module.js';
import { TasksModule } from './tasks/tasks.module.js';
import { HealthController } from './health.controller.js';
import { SiteController } from './site.controller.js';
import { ClientErrorsController } from './monitoring/client-errors.controller.js';

@Module({
  imports: [
    JwtModule.register({
      global: true,
      secret: config.jwtSecret,
      signOptions: { expiresIn: config.jwtExpiresIn as `${number}h`, issuer: 'basma', audience: 'basma-api' },
      verifyOptions: { issuer: 'basma', audience: 'basma-api', algorithms: ['HS256'] },
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: Number(process.env.RATE_LIMIT_PER_MINUTE ?? 300) }]),
    DbModule,
    AuditModule,
    ScheduleModule,
    DeductionsModule,
    SalariesModule,
    ContractsModule,
    AssetsModule,
    RequestsModule,
    AnnouncementsModule,
    RequisitionsModule,
    BillingModule,
    ReportsModule,
    ReviewsModule,
    TasksModule,
    NotificationsModule,
    RulesModule,
    CompaniesModule,
    EmployeesModule,
    AuthModule,
    AttendanceModule,
    LeaveModule,
    PayrollModule,
    OnboardingModule,
    RecruitingModule,
    AdminModule,
    DocumentsModule,
    ResignationsModule,
  ],
  controllers: [HealthController, SiteController, ClientErrorsController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    // After AuthGuard: needs the signed-in user.
    { provide: APP_GUARD, useExisting: SubscriptionGuard },
  ],
})
export class AppModule {}
