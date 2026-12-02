import { Module } from '@nestjs/common';
import { LeaveModule } from '../leave/leave.module.js';
import { PayrollController } from './payroll.controller.js';
import { PayrollService } from './payroll.service.js';

@Module({ imports: [LeaveModule], controllers: [PayrollController], providers: [PayrollService] })
export class PayrollModule {}
