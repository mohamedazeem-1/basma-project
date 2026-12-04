import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Global,
  Header,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsISO8601, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { DbService, type Tx } from '../db/db.service.js';
import { AuditService } from '../audit/audit.module.js';
import { CurrentUser, isHr, Roles, type AuthUser } from '../common/auth-user.js';
import { addDays, todayInCairo } from '../common/dates.js';
import { openText } from '../common/crypto.js';
import { esc, longDate, money, printablePage } from '../common/html.js';

export class CreateContractDto {
  @IsIn(['indefinite', 'fixed']) term: 'indefinite' | 'fixed';
  @IsIn(['full_time', 'part_time', 'remote']) pattern: 'full_time' | 'part_time' | 'remote';
  @IsISO8601({ strict: true }) startDate: string;
  @IsOptional() @IsISO8601({ strict: true }) endDate?: string;
  @IsInt() @Min(0) @Max(6) probationMonths: number;
  @IsOptional() @IsString() @MaxLength(120) jobTitle?: string;
  /** Defaults to the employee's current pay. */
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) basicSalary?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) allowances?: number;
  @IsOptional() @IsInt() @Min(1) @Max(48) weeklyHours?: number;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class ExpiringQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) days?: number;
}

export interface ContractWarning {
  code: 'PROBATION_OVER_3_MONTHS' | 'PROBATION_REPEATED' | 'FIXED_TERM_RENEWED';
  message: string;
}

export interface Contract {
  id: string;
  employeeId: string;
  employeeCode?: string;
  employeeName?: string;
  term: 'indefinite' | 'fixed';
  pattern: 'full_time' | 'part_time' | 'remote';
  startDate: string;
  endDate: string | null;
  probationMonths: number;
  probationEnds: string | null;
  jobTitle: string | null;
  basicSalary: number;
  allowances: number;
  weeklyHours: number | null;
  notes: string | null;
  status: 'active' | 'superseded' | 'ended';
  createdAt: string;
  warnings?: ContractWarning[];
}

/** "شهر واحد", "شهرين", "3 شهور" … */
function arMonths(n: number): string {
  return n === 1 ? 'شهر واحد' : n === 2 ? 'شهرين' : `${n} شهور`;
}

/** start + n months − 1 day (the last day of probation). */
function probationEnd(start: string, months: number): string | null {
  if (!months) return null;
  const [y, m, d] = start.split('-').map(Number) as [number, number, number];
  const end = new Date(Date.UTC(y, m - 1 + months, d));
  return addDays(end.toISOString().slice(0, 10), -1);
}

function toContract(r: Record<string, any>): Contract {
  return {
    id: r.id,
    employeeId: r.employee_id,
    ...(r.code ? { employeeCode: r.code, employeeName: r.full_name } : {}),
    term: r.term,
    pattern: r.pattern,
    startDate: r.start_date,
    endDate: r.end_date,
    probationMonths: r.probation_months,
    probationEnds: probationEnd(r.start_date, r.probation_months),
    jobTitle: r.job_title,
    basicSalary: r.basic_salary,
    allowances: r.allowances,
    weeklyHours: r.weekly_hours,
    notes: r.notes,
    status: r.status,
    createdAt: r.created_at,
  };
}

const PATTERN_AR = { full_time: 'دوام كامل', part_time: 'دوام جزئي', remote: 'عن بُعد' } as const;

@Injectable()
export class ContractsService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
  ) {}

  list(user: AuthUser, employeeId: string): Promise<Contract[]> {
    if (!isHr(user) && user.employeeId !== employeeId) throw new ForbiddenException();
    return this.db.tenant(user.companyId, async (tx) => {
      await this.employee(tx, employeeId);
      return (await tx.query('select * from employment_contracts where employee_id = $1 order by start_date desc, created_at desc', [employeeId])).rows.map(toContract);
    });
  }

  /** Adds a contract; the employee's previous active contract is superseded by it. */
  create(user: AuthUser, employeeId: string, dto: CreateContractDto): Promise<Contract> {
    if (dto.term === 'fixed' && !dto.endDate) throw new BadRequestException('A fixed-term contract needs an end date.');
    if (dto.term === 'indefinite' && dto.endDate) throw new BadRequestException('An indefinite contract has no end date.');
    if (dto.endDate && dto.endDate <= dto.startDate) throw new BadRequestException('The end date must be after the start date.');
    if (dto.pattern === 'part_time' && !dto.weeklyHours) throw new BadRequestException('Give the weekly hours of a part-time contract.');
    return this.db.tenant(user.companyId, async (tx) => {
      const emp = await this.employee(tx, employeeId);
      if (emp.status !== 'active') throw new BadRequestException('This employee has left.');
      const previous = (await tx.query(`select * from employment_contracts where employee_id = $1 and status = 'active'`, [employeeId])).rows;
      await tx.query(`update employment_contracts set status = 'superseded' where employee_id = $1 and status = 'active'`, [employeeId]);
      const r = await tx.query(
        `insert into employment_contracts (company_id, employee_id, term, pattern, start_date, end_date, probation_months, job_title, basic_salary, allowances, weekly_hours, notes, created_by)
         values (app_company_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning *`,
        [
          employeeId,
          dto.term,
          dto.pattern,
          dto.startDate,
          dto.endDate ?? null,
          dto.probationMonths,
          dto.jobTitle ?? emp.job_title,
          dto.basicSalary ?? emp.basic_salary,
          dto.allowances ?? emp.allowances,
          dto.weeklyHours ?? null,
          dto.notes ?? null,
          user.userId,
        ],
      );
      await tx.query('update employees set work_mode = $2, updated_at = now() where id = $1', [employeeId, dto.pattern === 'remote' ? 'remote' : 'onsite']);
      await this.audit.record(tx, user, {
        action: 'contract.create',
        entity: 'employee',
        entityId: employeeId,
        entityLabel: `${emp.code} · ${emp.full_name}`,
        changes: { term: dto.term, pattern: dto.pattern, startDate: dto.startDate, endDate: dto.endDate ?? null, probationMonths: dto.probationMonths },
      });
      const warnings: ContractWarning[] = [];
      if (dto.probationMonths > 3) warnings.push({ code: 'PROBATION_OVER_3_MONTHS', message: 'Probation is limited to 3 months under Labour Law 14/2025.' });
      if (dto.probationMonths > 0 && previous.length) {
        warnings.push({ code: 'PROBATION_REPEATED', message: 'An employee cannot be put on probation twice with the same employer.' });
      }
      if (dto.term === 'fixed' && previous.some((p) => p.term === 'fixed')) {
        warnings.push({ code: 'FIXED_TERM_RENEWED', message: 'Renewing a fixed-term contract: check how many renewals the law allows before it becomes indefinite.' });
      }
      return { ...toContract(r.rows[0]), warnings };
    });
  }

  /**
   * Fixed-term contracts ending (or already ended while the employee is still active) and
   * probation periods ending within `days`.
   */
  expiring(user: AuthUser, days = 60) {
    return this.db.tenant(user.companyId, async (tx) => {
      const today = todayInCairo();
      const until = addDays(today, days);
      const rows = (
        await tx.query(
          `select c.*, e.code, e.full_name from employment_contracts c join employees e on e.id = c.employee_id
           where c.status = 'active' and e.status = 'active' order by c.start_date`,
        )
      ).rows.map(toContract);
      return {
        contracts: rows.filter((c) => c.endDate && c.endDate <= until).sort((a, b) => a.endDate!.localeCompare(b.endDate!)),
        probations: rows.filter((c) => c.probationEnds && c.probationEnds >= today && c.probationEnds <= until).sort((a, b) => a.probationEnds!.localeCompare(b.probationEnds!)),
        today,
      };
    });
  }

  /** The contract as a printable page (Arabic, as Egyptian employment contracts are). */
  document(user: AuthUser, id: string): Promise<string> {
    return this.db.tenant(user.companyId, async (tx) => {
      const c = (await tx.query('select * from employment_contracts where id = $1', [id])).rows[0];
      if (!c) throw new NotFoundException('Contract not found.');
      if (!isHr(user) && user.employeeId !== c.employee_id) throw new NotFoundException('Contract not found.');
      const e = await this.employee(tx, c.employee_id);
      const co = (await tx.query('select name, commercial_register, tax_card_number, insurance_number from companies where id = app_company_id()')).rows[0];
      const k = toContract(c);
      const nid = openText(e.national_id_enc);
      const termText =
        k.term === 'fixed'
          ? `عقد محدد المدة يبدأ من ${esc(longDate(k.startDate, 'ar'))} وينتهي في ${esc(longDate(k.endDate, 'ar'))}`
          : `عقد غير محدد المدة يبدأ من ${esc(longDate(k.startDate, 'ar'))}`;
      const body = `
<h1>عقد عمل</h1>
<p>إنه في يوم ${esc(longDate(c.created_at.toISOString?.() ?? String(c.created_at), 'ar'))} تحرر هذا العقد بين كل من:</p>
<p><strong>الطرف الأول (صاحب العمل):</strong> ${esc(co.name)}${co.commercial_register ? `، سجل تجاري رقم <span class="ltr">${esc(co.commercial_register)}</span>` : ''}.</p>
<p><strong>الطرف الثاني (العامل):</strong> ${esc(e.full_name)}${nid ? `، رقم قومي <span class="ltr">${esc(nid)}</span>` : ''}.</p>
<p>وقد اتفق الطرفان، وهما بكامل أهليتهما، على ما يلي طبقًا لأحكام قانون العمل رقم 14 لسنة 2025:</p>
<table>
  <tr><td>الوظيفة</td><td>${esc(k.jobTitle || '—')}</td></tr>
  <tr><td>نوع العقد</td><td>${termText}</td></tr>
  <tr><td>نظام العمل</td><td>${PATTERN_AR[k.pattern]}${k.weeklyHours ? ` — ${k.weeklyHours} ساعة أسبوعيًا` : ''}</td></tr>
  <tr><td>فترة الاختبار</td><td>${k.probationMonths ? `${arMonths(k.probationMonths)} تنتهي في ${esc(longDate(k.probationEnds, 'ar'))}` : 'بدون فترة اختبار'}</td></tr>
  <tr><td>الأجر الأساسي الشهري</td><td><span class="ltr">${money(k.basicSalary)}</span> جنيه مصري</td></tr>
  <tr><td>البدلات الشهرية</td><td><span class="ltr">${money(k.allowances)}</span> جنيه مصري</td></tr>
</table>
<h2>أحكام عامة</h2>
<ol>
  <li>يلتزم الطرف الثاني بأداء العمل المتفق عليه بنفسه وفقًا لتعليمات الطرف الأول ولوائح العمل المعتمدة.</li>
  <li>يُصرف الأجر شهريًا، وتُستقطع منه اشتراكات التأمينات الاجتماعية وضريبة كسب العمل طبقًا للقانون.</li>
  <li>يستحق الطرف الثاني الإجازات والعلاوة الدورية وأجر العمل الإضافي المقررة في قانون العمل.</li>
  <li>يلتزم الطرف الأول بالاشتراك عن الطرف الثاني في التأمينات الاجتماعية من تاريخ بدء العمل.</li>
  <li>ينتهي هذا العقد وفقًا للأحكام المنصوص عليها في قانون العمل رقم 14 لسنة 2025.</li>
  ${k.notes ? `<li>${esc(k.notes)}</li>` : ''}
</ol>
<p>تحرر هذا العقد من أربع نسخ، يحتفظ كل طرف بنسخة، وتودع نسخة لدى مكتب التأمينات الاجتماعية المختص، ونسخة لدى الجهة الإدارية المختصة.</p>
<div class="sign"><div>الطرف الأول<br>${esc(co.name)}</div><div>الطرف الثاني<br>${esc(e.full_name)}</div></div>`;
      return printablePage({
        lang: 'ar',
        title: `عقد عمل — ${e.full_name}`,
        company: co.name,
        companyLine: co.tax_card_number ? `بطاقة ضريبية ${co.tax_card_number}` : '',
        body,
        footer: 'نموذج من بصمة — يُراجع مع المستشار القانوني قبل التوقيع',
      });
    });
  }

  private async employee(tx: Tx, id: string): Promise<Record<string, any>> {
    const r = await tx.query('select * from employees where id = $1', [id]);
    if (!r.rows[0]) throw new NotFoundException('Employee not found.');
    return r.rows[0];
  }
}

@Controller()
export class ContractsController {
  constructor(private readonly contracts: ContractsService) {}

  @Roles('owner', 'hr')
  @Get('contracts/expiring')
  expiring(@CurrentUser() user: AuthUser, @Query() q: ExpiringQuery) {
    return this.contracts.expiring(user, q.days);
  }

  @Get('contracts/:id/document')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'")
  document(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.contracts.document(user, id);
  }

  @Get('employees/:id/contracts')
  list(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.contracts.list(user, id);
  }

  @Roles('owner', 'hr')
  @Post('employees/:id/contracts')
  create(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateContractDto) {
    return this.contracts.create(user, id, dto);
  }
}

@Global()
@Module({ controllers: [ContractsController], providers: [ContractsService], exports: [ContractsService] })
export class ContractsModule {}
