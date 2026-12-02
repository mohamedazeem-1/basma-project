import { Global, Module } from '@nestjs/common';
import { EmployeesController } from './employees.controller.js';
import { EmployeesService } from './employees.service.js';

@Global()
@Module({ controllers: [EmployeesController], providers: [EmployeesService], exports: [EmployeesService] })
export class EmployeesModule {}
