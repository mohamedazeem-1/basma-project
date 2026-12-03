import { BadRequestException, Body, Controller, ForbiddenException, Get, Global, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsISO8601, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min, ValidateNested } from 'class-validator';
import { minimumAnnualRaise, pick, round2 } from '@basma/payroll-eg';
import { DbService, type Tx } from '../db/db.service.js';
import { AuditService } from '../audit/audit.module.js';
import { RulesService } from '../rules/rules.service.js';
import { CurrentUser, isHr, Roles, type AuthUser } from '../common/auth-user.js';
import { addDays, todayInCairo } from '../common/dates.js';

export class RaiseQuery {
  @IsOptional() @IsISO8601({ strict: true }) date?: string;
}

export class RaiseItemDto {
  @IsUUID() employeeId: string;
  /** Added to the basic salary each month. */
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export class ApplyRaisesDto {
  @IsISO8601({ strict: true }) effectiveDate: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(5000) @ArrayUnique((i: RaiseItemDto) => i.employeeId) @ValidateNested({ each: true }) @Type(() => RaiseItemDto)
  items: RaiseItemDto[];
}

export interface RaiseCandidate {
  employeeId: string;
  code: string;
  fullName: string;
  hireDate: string;
  basicSalary: number;
  allowances: number;
  /** Insurable wage within the legal limits: the base of the minimum raise. */
  insurableWage: number;
  minimumRaise: number;
  /** Completed a year of service by the date. */
  eligible: boolean;
  lastRaiseDate: string | null;
  /** Already given an annual raise in the twelve months before the date. */
  raisedThisYear: boolean;
}

export interface SalaryChange {
  id: string;
  effectiveDate: string;
  kind: 'annual_raise' | 'promotion' | 'adjustment';
  basicBefore: number;
  basicAfter: number;
  allowancesBefore: number;
  allowancesAfter: number;
  insurableBefore: number | null;
  insurableAfter: number | null;
  note: string | null;
  createdByName: string | null;
  createdAt: string;
}

/** Stores one pay change in the salary history (append-only). */
export async function recordSalaryChange(
  tx: Tx,
  user: AuthUser,
  employeeId: string,
  kind: SalaryChange['kind'],
  effectiveDate: string,
  before: { basic: number; allowances: number; insurable: number | null },
  after: { basic: number; allowances: number; insurable: number | null },
  note?: string | null,
): Promise<void> {
  await tx.query(
    `insert into salary_changes (company_id, employee_id, effective_date, kind, basic_before, basic_after, allowances_before, allowances_after, insurable_before, insurable_after, note, created_by)
     values (app_company_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [employeeId, effectiveDate, kind, before.basic, after.basic, before.allowances, after.allowances, before.insurable, after.insurable, note ?? null, user.userId],
  );
}

@Injectable()
export class SalariesService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly rules: RulesService,
  ) {}

  /**
   * Active employees with the legal minimum annual raise (Labour Law 14/2025: at least 3% of the
   * insurable wage) for a raise taking effect on `date`.
   */
  candidates(user: AuthUser, date = todayInCairo()): Promise<RaiseCandidate[]> {
    return this.db.tenant(user.companyId, (tx) => this.loadCandidates(tx, date));
  }

  /** Adds each raise to the basic salary (and to a set insurable wage) and records it. */
  apply(user: AuthUser, dto: ApplyRaisesDto): Promise<{ applied: number }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const list = new Map((await this.loadCandidates(tx, dto.effectiveDate)).map((c) => [c.employeeId, c]));
      const problems: string[] = [];
      for (const i of dto.items) {
        const c = list.get(i.employeeId);
        if (!c) problems.push(`${i.employeeId}: not an active employee`);
        else if (!c.eligible) problems.push(`${c.code}: less than a year of service on ${dto.effectiveDate}`);
        else if (i.amount + 0.001 < c.minimumRaise) problems.push(`${c.code}: ${i.amount} is below the legal minimum of ${c.minimumRaise}`);
      }
      if (problems.length) throw new BadRequestException(problems);

      for (const i of dto.items) {
        const e = (await tx.query('select * from employees where id = $1 for update', [i.employeeId])).rows[0];
        const after = {
          basic: round2(e.basic_salary + i.amount),
          allowances: e.allowances,
          insurable: e.insurable_wage === null ? null : round2(e.insurable_wage + i.amount),
        };
        await tx.query('update employees set basic_salary = $2, insurable_wage = $3, updated_at = now() where id = $1', [e.id, after.basic, after.insurable]);
        await recordSalaryChange(tx, user, e.id, 'annual_raise', dto.effectiveDate, { basic: e.basic_salary, allowances: e.allowances, insurable: e.insurable_wage }, after, i.note);
        await this.audit.record(tx, user, {
          action: 'employee.raise',
          entity: 'employee',
          entityId: e.id,
          entityLabel: `${e.code} · ${e.full_name}`,
          changes: {
            basicSalary: { from: e.basic_salary, to: after.basic },
            ...(after.insurable !== null ? { insurableWage: { from: e.insurable_wage, to: after.insurable } } : {}),
            effectiveDate: dto.effectiveDate,
          },
        });
      }
      return { applied: dto.items.length };
    });
  }

  history(user: AuthUser, employeeId: string): Promise<SalaryChange[]> {
    if (!(isHr(user) || user.role === 'accountant' || user.employeeId === employeeId)) throw new ForbiddenException();
    return this.db.tenant(user.companyId, async (tx) => {
      if (!(await tx.query('select 1 from employees where id = $1', [employeeId])).rowCount) throw new NotFoundException('Employee not found.');
      const r = await tx.query(
        `select s.*, u.full_name as created_by_name from salary_changes s left join users u on u.id = s.created_by
         where s.employee_id = $1 order by s.effective_date desc, s.created_at desc`,
        [employeeId],
      );
      return r.rows.map((x) => ({
        id: x.id,
        effectiveDate: x.effective_date,
        kind: x.kind,
        basicBefore: x.basic_before,
        basicAfter: x.basic_after,
        allowancesBefore: x.allowances_before,
        allowancesAfter: x.allowances_after,
        insurableBefore: x.insurable_before,
        insurableAfter: x.insurable_after,
        note: x.note,
        createdByName: x.created_by_name,
        createdAt: x.created_at,
      }));
    });
  }

  private async loadCandidates(tx: Tx, date: string): Promise<RaiseCandidate[]> {
    const rules = await this.rules.pack(tx);
    const si = pick(rules.socialInsurance, date, 'social insurance');
    const yearAgo = addDays(date, -365);
    const r = await tx.query(
      `select e.id, e.code, e.full_name, e.hire_date, e.basic_salary, e.allowances, e.insurable_wage,
         (select max(effective_date) from salary_changes s where s.employee_id = e.id and s.kind = 'annual_raise') as last_raise
       from employees e where e.status = 'active' order by e.code`,
    );
    return r.rows.map((e) => {
      const actual = e.insurable_wage ?? e.basic_salary + e.allowances;
      const insurable = Math.min(Math.max(actual, si.minInsurableWage), si.maxInsurableWage);
      // A year of service: hired on or before the same day a year earlier.
      const anniversary = `${Number(date.slice(0, 4)) - 1}${date.slice(4)}`;
      return {
        employeeId: e.id,
        code: e.code,
        fullName: e.full_name,
        hireDate: e.hire_date,
        basicSalary: e.basic_salary,
        allowances: e.allowances,
        insurableWage: insurable,
        minimumRaise: minimumAnnualRaise(insurable, date, rules),
        eligible: e.hire_date <= anniversary,
        lastRaiseDate: e.last_raise,
        raisedThisYear: !!e.last_raise && e.last_raise > yearAgo,
      };
    });
  }
}

@Controller()
export class SalariesController {
  constructor(private readonly salaries: SalariesService) {}

  @Roles('owner', 'hr')
  @Get('raises/annual')
  candidates(@CurrentUser() user: AuthUser, @Query() q: RaiseQuery) {
    return this.salaries.candidates(user, q.date);
  }

  @Roles('owner', 'hr')
  @Post('raises/annual')
  apply(@CurrentUser() user: AuthUser, @Body() dto: ApplyRaisesDto) {
    return this.salaries.apply(user, dto);
  }

  @Get('employees/:id/salary-history')
  history(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.salaries.history(user, id);
  }
}

@Global()
@Module({ controllers: [SalariesController], providers: [SalariesService], exports: [SalariesService] })
export class SalariesModule {}
