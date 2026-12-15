import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Global,
  Header,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { DbService, type Tx } from '../db/db.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { CurrentUser, isHr, Roles, type AuthUser } from '../common/auth-user.js';
import { todayInCairo } from '../common/dates.js';
import { openText } from '../common/crypto.js';
import { esc, longDate, money, printablePage } from '../common/html.js';

const TYPES = ['salary_certificate', 'employment_letter', 'experience_certificate', 'other'] as const;
type RequestType = (typeof TYPES)[number];
const LETTER_TYPES: RequestType[] = ['salary_certificate', 'employment_letter', 'experience_certificate'];

export class CreateRequestDto {
  @IsIn(TYPES) type: RequestType;
  @IsOptional() @IsString() @MaxLength(200) addressedTo?: string;
  @IsOptional() @IsIn(['ar', 'en']) language?: 'ar' | 'en';
  @IsOptional() @IsString() @MaxLength(1000) details?: string;
  /** HR can file a request for an employee (e.g. an experience certificate after they left). */
  @IsOptional() @IsUUID() employeeId?: string;
}

export class DecideRequestDto {
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class RequestsQuery {
  @IsOptional() @IsIn(['pending', 'done', 'rejected', 'cancelled']) status?: string;
  @IsOptional() @IsUUID() employeeId?: string;
}

/** What the letter says, frozen when HR issues it. */
interface LetterData {
  ref: string;
  issuedOn: string;
  company: string;
  companyRegister: string | null;
  employeeName: string;
  employeeNameEn: string | null;
  gender: 'male' | 'female' | null;
  nationalId: string | null;
  jobTitle: string | null;
  hireDate: string;
  lastDay: string | null;
  basicSalary: number;
  allowances: number;
}

export interface EmployeeRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  type: RequestType;
  addressedTo: string | null;
  language: 'ar' | 'en';
  details: string | null;
  status: 'pending' | 'done' | 'rejected' | 'cancelled';
  decidedAt: string | null;
  decisionNote: string | null;
  hasLetter: boolean;
  createdAt: string;
}

const SELECT = `select r.*, e.full_name, e.code from employee_requests r join employees e on e.id = r.employee_id`;

function toRequest(r: Record<string, any>): EmployeeRequest {
  return {
    id: r.id,
    employeeId: r.employee_id,
    employeeName: r.full_name,
    employeeCode: r.code,
    type: r.type,
    addressedTo: r.addressed_to,
    language: r.language,
    details: r.details,
    status: r.status,
    decidedAt: r.decided_at,
    decisionNote: r.decision_note,
    hasLetter: !!r.letter,
    createdAt: r.created_at,
  };
}

const TYPE_AR: Record<RequestType, string> = {
  salary_certificate: 'شهادة مفردات راتب',
  employment_letter: 'خطاب تعريف',
  experience_certificate: 'شهادة خبرة',
  other: 'طلب',
};

/** The letter's text, Arabic or English. */
function letterBody(type: RequestType, d: LetterData, addressedTo: string | null, lang: 'ar' | 'en'): { title: string; html: string } {
  const gross = d.basicSalary + d.allowances;
  if (lang === 'en') {
    const name = esc(d.employeeNameEn || d.employeeName);
    const title = d.gender === 'female' ? 'Ms.' : d.gender === 'male' ? 'Mr.' : '';
    const pron = d.gender === 'female' ? 'her' : d.gender === 'male' ? 'his' : 'their';
    const to = esc(addressedTo || 'To whom it may concern');
    const id = d.nationalId ? `, national ID <span class="ltr">${esc(d.nationalId)}</span>,` : '';
    const heading = { salary_certificate: 'Salary certificate', employment_letter: 'Employment letter', experience_certificate: 'Experience certificate', other: 'Letter' }[type];
    let p: string;
    if (type === 'experience_certificate') {
      p = `${esc(d.company)} certifies that ${title} ${name}${id} worked with us${d.jobTitle ? ` as ${esc(d.jobTitle)}` : ''} from ${esc(longDate(d.hireDate, 'en'))} ${d.lastDay ? `to ${esc(longDate(d.lastDay, 'en'))}` : 'to date'}. We wish ${pron === 'their' ? 'them' : pron === 'his' ? 'him' : 'her'} every success.`;
    } else {
      p = `${esc(d.company)} certifies that ${title} ${name}${id} has been working with us${d.jobTitle ? ` as ${esc(d.jobTitle)}` : ''} since ${esc(longDate(d.hireDate, 'en'))}.`;
      if (type === 'salary_certificate') {
        p += ` ${pron[0]!.toUpperCase() + pron.slice(1)} monthly gross salary is EGP <span class="ltr">${money(gross)}</span> (basic <span class="ltr">${money(d.basicSalary)}</span> and allowances <span class="ltr">${money(d.allowances)}</span>).`;
      }
      p += ' This letter was issued at the employee’s request, without any liability on the company.';
    }
    return {
      title: heading,
      html: `<p class="meta">Ref. ${esc(d.ref)} · ${esc(longDate(d.issuedOn, 'en'))}</p><p><strong>${to}</strong></p><h1>${heading}</h1><p>${p}</p><div class="sign"><div>Human Resources<br>${esc(d.company)}</div></div>`,
    };
  }
  const f = d.gender === 'female';
  const who = f ? 'السيدة/' : 'السيد/';
  const id = d.nationalId ? `، رقم قومي <span class="ltr">${esc(d.nationalId)}</span>،` : '';
  const to = esc(addressedTo || 'إلى من يهمه الأمر');
  let p: string;
  if (type === 'experience_certificate') {
    p = `تشهد ${esc(d.company)} بأن ${who} ${esc(d.employeeName)}${id} ${f ? 'عملت' : 'عمل'} لديها${d.jobTitle ? ` بوظيفة ${esc(d.jobTitle)}` : ''} في الفترة من ${esc(longDate(d.hireDate, 'ar'))} ${d.lastDay ? `حتى ${esc(longDate(d.lastDay, 'ar'))}` : 'وحتى تاريخه'}، ${f ? 'وكانت' : 'وكان'} حسن السير والسلوك. وقد أعطيت ${f ? 'لها' : 'له'} هذه الشهادة بناءً على ${f ? 'طلبها' : 'طلبه'}.`;
  } else {
    p = `تشهد ${esc(d.company)} بأن ${who} ${esc(d.employeeName)}${id} ${f ? 'تعمل' : 'يعمل'} لديها${d.jobTitle ? ` بوظيفة ${esc(d.jobTitle)}` : ''} منذ ${esc(longDate(d.hireDate, 'ar'))}`;
    if (type === 'salary_certificate') {
      p += `، ${f ? 'وتتقاضى' : 'ويتقاضى'} أجرًا شهريًا إجماليًا قدره <span class="ltr">${money(gross)}</span> جنيه مصري (أساسي <span class="ltr">${money(d.basicSalary)}</span> وبدلات <span class="ltr">${money(d.allowances)}</span>)`;
    }
    p += `. وقد أعطيت ${f ? 'لها' : 'له'} هذه الشهادة بناءً على ${f ? 'طلبها' : 'طلبه'} لتقديمها إلى ${to} دون أدنى مسئولية على الشركة.`;
  }
  return {
    title: TYPE_AR[type],
    html: `<p class="meta">رقم <bdi>${esc(d.ref)}</bdi> · ${esc(longDate(d.issuedOn, 'ar'))}</p><p><strong>${to}</strong></p><h1>${TYPE_AR[type]}</h1><p>${p}</p><div class="sign"><div>إدارة الموارد البشرية<br>${esc(d.company)}</div></div>`,
  };
}

@Injectable()
export class RequestsService {
  constructor(
    private readonly db: DbService,
    private readonly notifications: NotificationsService,
  ) {}

  create(user: AuthUser, dto: CreateRequestDto): Promise<EmployeeRequest> {
    const employeeId = dto.employeeId && isHr(user) ? dto.employeeId : user.employeeId;
    if (!employeeId) throw new ForbiddenException('Your account is not linked to an employee record.');
    if (dto.type === 'other' && !dto.details?.trim()) throw new BadRequestException('Say what you need.');
    return this.db.tenant(user.companyId, async (tx) => {
      const emp = (await tx.query('select id, full_name, status from employees where id = $1', [employeeId])).rows[0];
      if (!emp) throw new NotFoundException('Employee not found.');
      if (emp.status !== 'active' && dto.type !== 'experience_certificate') throw new BadRequestException('Only an experience certificate can be issued after the employee left.');
      const r = await tx.query(
        `insert into employee_requests (company_id, employee_id, type, addressed_to, language, details) values (app_company_id(), $1, $2, $3, $4, $5) returning id`,
        [employeeId, dto.type, dto.addressedTo ?? null, dto.language ?? 'ar', dto.details ?? null],
      );
      if (!isHr(user)) {
        await this.notifications.notify(tx, user.companyId, await this.notifications.hrUsers(tx), {
          category: 'requests',
          titleAr: `${TYPE_AR[dto.type]} — ${emp.full_name}`,
          titleEn: `${dto.type.replace(/_/g, ' ')} — ${emp.full_name}`,
          bodyAr: dto.addressedTo ?? undefined,
          bodyEn: dto.addressedTo ?? undefined,
          link: 'hr-requests',
        }, user.userId);
      }
      return this.one(tx, r.rows[0].id);
    });
  }

  list(user: AuthUser, q: RequestsQuery): Promise<EmployeeRequest[]> {
    return this.db.tenant(user.companyId, async (tx) => {
      const params: unknown[] = [];
      const where: string[] = [];
      if (q.status) where.push(`r.status = $${params.push(q.status)}`);
      if (q.employeeId) where.push(`r.employee_id = $${params.push(q.employeeId)}`);
      return (await tx.query(`${SELECT} ${where.length ? `where ${where.join(' and ')}` : ''} order by (r.status = 'pending') desc, r.created_at desc limit 300`, params)).rows.map(toRequest);
    });
  }

  mine(user: AuthUser): Promise<EmployeeRequest[]> {
    if (!user.employeeId) throw new ForbiddenException('Your account is not linked to an employee record.');
    return this.db.tenant(user.companyId, async (tx) => (await tx.query(`${SELECT} where r.employee_id = $1 order by r.created_at desc`, [user.employeeId])).rows.map(toRequest));
  }

  /** HR marks the request done; for a letter, the figures are frozen into it now. */
  issue(user: AuthUser, id: string, dto: DecideRequestDto): Promise<EmployeeRequest> {
    return this.db.tenant(user.companyId, async (tx) => {
      const req = await this.pending(tx, id);
      let letter: LetterData | null = null;
      if (LETTER_TYPES.includes(req.type)) {
        const e = (await tx.query('select * from employees where id = $1', [req.employee_id])).rows[0];
        const co = (await tx.query('select name, commercial_register from companies where id = app_company_id()')).rows[0];
        const n = (await tx.query(`select count(*)::int as n from employee_requests where letter is not null`)).rows[0].n as number;
        const today = todayInCairo();
        letter = {
          ref: `HR-${today.slice(0, 4)}-${String(n + 1).padStart(4, '0')}`,
          issuedOn: today,
          company: co.name,
          companyRegister: co.commercial_register,
          employeeName: e.full_name,
          employeeNameEn: e.full_name_en,
          gender: e.gender,
          nationalId: openText(e.national_id_enc) || null,
          jobTitle: e.job_title,
          hireDate: e.hire_date,
          lastDay: e.termination_date,
          basicSalary: e.basic_salary,
          allowances: e.allowances,
        };
      }
      await tx.query(`update employee_requests set status = 'done', decided_by = $2, decided_at = now(), decision_note = $3, letter = $4 where id = $1`, [
        id,
        user.userId,
        dto.note ?? null,
        letter ? JSON.stringify(letter) : null,
      ]);
      await this.notifications.notify(tx, user.companyId, [await this.notifications.userOf(tx, req.employee_id)], {
        category: 'requests',
        titleAr: `${TYPE_AR[req.type as RequestType]} جاهزة`,
        titleEn: 'Your request is done',
        bodyAr: letter ? 'يمكنك تنزيلها من الطلبات' : (dto.note ?? undefined),
        bodyEn: letter ? 'Download it from your requests' : (dto.note ?? undefined),
        link: 'letters',
      }, user.userId);
      return this.one(tx, id);
    });
  }

  reject(user: AuthUser, id: string, dto: DecideRequestDto): Promise<EmployeeRequest> {
    return this.db.tenant(user.companyId, async (tx) => {
      const req = await this.pending(tx, id);
      await tx.query(`update employee_requests set status = 'rejected', decided_by = $2, decided_at = now(), decision_note = $3 where id = $1`, [id, user.userId, dto.note ?? null]);
      await this.notifications.notify(tx, user.companyId, [await this.notifications.userOf(tx, req.employee_id)], {
        category: 'requests',
        titleAr: `رُفض طلب ${TYPE_AR[req.type as RequestType]}`,
        titleEn: 'Your request was declined',
        bodyAr: dto.note ?? undefined,
        bodyEn: dto.note ?? undefined,
        link: 'letters',
      }, user.userId);
      return this.one(tx, id);
    });
  }

  cancel(user: AuthUser, id: string): Promise<EmployeeRequest> {
    return this.db.tenant(user.companyId, async (tx) => {
      const req = await this.pending(tx, id);
      if (req.employee_id !== user.employeeId && !isHr(user)) throw new ForbiddenException();
      await tx.query(`update employee_requests set status = 'cancelled', decided_at = now() where id = $1`, [id]);
      return this.one(tx, id);
    });
  }

  /** The issued letter as a printable page (the employee, or HR). */
  letter(user: AuthUser, id: string): Promise<string> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = (await tx.query('select * from employee_requests where id = $1', [id])).rows[0];
      if (!r || (!isHr(user) && r.employee_id !== user.employeeId)) throw new NotFoundException('Request not found.');
      if (!r.letter) throw new ConflictException('There is no letter for this request yet.');
      const d = r.letter as LetterData;
      const { title, html } = letterBody(r.type, d, r.addressed_to, r.language);
      return printablePage({
        lang: r.language,
        title,
        company: d.company,
        companyLine: d.companyRegister ? (r.language === 'ar' ? `سجل تجاري ${d.companyRegister}` : `C.R. ${d.companyRegister}`) : '',
        body: html,
      });
    });
  }

  private async pending(tx: Tx, id: string): Promise<Record<string, any>> {
    const r = (await tx.query('select * from employee_requests where id = $1 for update', [id])).rows[0];
    if (!r) throw new NotFoundException('Request not found.');
    if (r.status !== 'pending') throw new ConflictException(`The request is already ${r.status}.`);
    return r;
  }

  private async one(tx: Tx, id: string): Promise<EmployeeRequest> {
    return toRequest((await tx.query(`${SELECT} where r.id = $1`, [id])).rows[0]);
  }
}

@Controller('requests')
export class RequestsController {
  constructor(private readonly requests: RequestsService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateRequestDto) {
    return this.requests.create(user, dto);
  }

  @Get('me')
  mine(@CurrentUser() user: AuthUser) {
    return this.requests.mine(user);
  }

  @Roles('owner', 'hr')
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: RequestsQuery) {
    return this.requests.list(user, q);
  }

  @Roles('owner', 'hr')
  @HttpCode(200)
  @Post(':id/issue')
  issue(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideRequestDto) {
    return this.requests.issue(user, id, dto);
  }

  @Roles('owner', 'hr')
  @HttpCode(200)
  @Post(':id/reject')
  reject(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideRequestDto) {
    return this.requests.reject(user, id, dto);
  }

  @HttpCode(200)
  @Post(':id/cancel')
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.requests.cancel(user, id);
  }

  @Get(':id/letter')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'")
  letter(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.requests.letter(user, id);
  }
}

@Global()
@Module({ controllers: [RequestsController], providers: [RequestsService], exports: [RequestsService] })
export class RequestsModule {}
