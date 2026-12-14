import { Global, Module } from '@nestjs/common';
import { EmployeesController } from './employees.controller.js';
import { EmployeesService } from './employees.service.js';
import { LoginsService } from './logins.service.js';

@Global()
@Module({ controllers: [EmployeesController], providers: [EmployeesService, LoginsService], exports: [EmployeesService] })
export class EmployeesModule {}
