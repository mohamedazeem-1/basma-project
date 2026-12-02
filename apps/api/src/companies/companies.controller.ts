import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { CurrentUser, Roles, type AuthUser } from '../common/auth-user.js';
import { CompaniesService } from './companies.service.js';
import { CreateDepartmentDto, UpdateCompanyDto } from './companies.dto.js';

@Controller('company')
export class CompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.companies.get(user.companyId);
  }

  @Roles('owner', 'hr')
  @Patch()
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateCompanyDto) {
    return this.companies.update(user.companyId, dto);
  }

  @Get('departments')
  departments(@CurrentUser() user: AuthUser) {
    return this.companies.departments(user.companyId);
  }

  @Roles('owner', 'hr')
  @Post('departments')
  createDepartment(@CurrentUser() user: AuthUser, @Body() dto: CreateDepartmentDto) {
    return this.companies.createDepartment(user.companyId, dto);
  }
}
