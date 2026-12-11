import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { FilesService } from '../files/files.service.js';
import { calculateMonthlyPayroll, round2 } from '@basma/payroll-eg';
import { DbService, type Tx } from '../db/db.service.js';
import type { AuthUser } from '../common/auth-user.js';
import { todayInCairo } from '../common/dates.js';
import { EmployeesService } from '../employees/employees.service.js';
import { OnboardingService } from '../onboarding/onboarding.service.js';
import { RulesService } from '../rules/rules.service.js';
import type {
  AddEventDto,
  ApplyDto,
  CreateCandidateDto,
  CreateJobDto,
  EstimateDto,
  HireDto,
  ListJobsQuery,
  MoveStageDto,
  OfferDto,
  Stage,
  UpdateJobDto,
} from './recruiting.dto.js';

export interface Job {
  id: string;
  title: string;
  departmentId: string | null;
  departmentName: string | null;
  location: string | null;
  contractType: string;
  description: string | null;
  requirements: string | null;
  experienceMin: number | null;
  experienceMax: number | null;
  openings: number;
  salaryMin: number | null;
  salaryMax: number | null;
  showSalary: boolean;
  requisitionId: string | null;
  status: 'draft' | 'open' | 'closed';
  recruiterName: string | null;
  publishedAt: string | null;
  createdAt: string;
  /** Candidates per stage. */
  counts: Partial<Record<Stage, number>>;
  total: number;
  /** Applications in the last 7 days. */
  newThisWeek: number;
}

export interface Candidate {
  id: string;
  jobId: string;
  jobTitle: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  source: string;
  yearsExperience: number | null;
  skills: string | null;
  notes: string | null;
  stage: Stage;
  hasCv: boolean;
  consentAt: string | null;
  offer: Offer | null;
  employeeId: string | null;
  createdAt: string;
  stageChangedAt: string;
  /** Average interview rating. */
  rating: number | null;
  nextInterview: string | null;
}

export interface Offer extends Omit<OfferDto, 'status'> {
  status: 'draft' | 'sent' | 'accepted' | 'declined';
  estimate: Estimate;
  updatedAt: string;
}

export interface Estimate {
  gross: number;
  employeeInsurance: number;
  incomeTax: number;
  martyrsFund: number;
  net: number;
  employerInsurance: number;
  costToCompany: number;
}

export interface CandidateEvent {
  id: string;
  kind: 'note' | 'stage' | 'interview' | 'offer';
  title: string | null;
  note: string | null;
  rating: number | null;
  scheduledAt: string | null;
  byName: string | null;
  at: string;
}

const JOB_SELECT = `
  select j.*, d.name as department_name, u.full_name as recruiter_name,
         coalesce((select jsonb_object_agg(stage, n) from (select stage, count(*)::int n from candidates c where c.job_id = j.id group by stage) s), '{}') as counts,
         (select count(*)::int from candidates c where c.job_id = j.id) as total,
         (select count(*)::int from candidates c where c.job_id = j.id and c.created_at > now() - interval '7 days') as new_this_week
  from jobs j
  left join departments d on d.id = j.department_id
  left join users u on u.id = j.recruiter_id`;

const CANDIDATE_SELECT = `
  select c.id, c.job_id, j.title as job_title, c.full_name, c.phone, c.email, c.source, c.years_experience, c.skills, c.notes,
         c.stage, (c.cv is not null or c.cv_key is not null) as has_cv, c.consent_at, c.offer, c.employee_id, c.created_at, c.stage_changed_at,
         (select round(avg(rating), 1)::float from candidate_events e where e.candidate_id = c.id and e.rating is not null) as rating,
         (select min(scheduled_at) from candidate_events e where e.candidate_id = c.id and e.kind = 'interview' and e.scheduled_at > now()) as next_interview
  from candidates c join jobs j on j.id = c.job_id`;

function toJob(r: Record<string, any>): Job {
  return {
    id: r.id,
    title: r.title,
    departmentId: r.department_id,
    departmentName: r.department_name,
    location: r.location,
    contractType: r.contract_type,
    description: r.description,
    requirements: r.requirements,
    experienceMin: r.experience_min,
    experienceMax: r.experience_max,
    openings: r.openings,
    salaryMin: r.salary_min,
    salaryMax: r.salary_max,
    showSalary: r.show_salary,
    requisitionId: r.requisition_id,
    status: r.status,
    recruiterName: r.recruiter_name,
    publishedAt: r.published_at,
    createdAt: r.created_at,
    counts: r.counts ?? {},
    total: r.total ?? 0,
    newThisWeek: r.new_this_week ?? 0,
  };
}

function toCandidate(r: Record<string, any>): Candidate {
  return {
    id: r.id,
    jobId: r.job_id,
    jobTitle: r.job_title,
    fullName: r.full_name,
    phone: r.phone,
    email: r.email,
    source: r.source,
    yearsExperience: r.years_experience,
    skills: r.skills,
    notes: r.notes,
    stage: r.stage,
    hasCv: r.has_cv,
    consentAt: r.consent_at,
    offer: r.offer,
    employeeId: r.employee_id,
    createdAt: r.created_at,
    stageChangedAt: r.stage_changed_at,
    rating: r.rating,
    nextInterview: r.next_interview,
  };
}

const JOB_COLUMNS: Record<string, string> = {
  title: 'title',
  departmentId: 'department_id',
  location: 'location',
  contractType: 'contract_type',
  description: 'description',
  requirements: 'requirements',
  experienceMin: 'experience_min',
  experienceMax: 'experience_max',
  openings: 'openings',
  status: 'status',
  salaryMin: 'salary_min',
  salaryMax: 'salary_max',
  showSalary: 'show_salary',
};

/** A CV must be a real PDF (checked by its first bytes, not the file name) of at most 5 MB. */
export const CV_MAX_BYTES = 5 * 1024 * 1024;
export function isPdf(buf: Buffer): boolean {
  return buf.length > 4 && buf.subarray(0, 5).toString('latin1') === '%PDF-';
}

@Injectable()
export class RecruitingService {
  constructor(
    private readonly db: DbService,
    private readonly rules: RulesService,
    private readonly employees: EmployeesService,
    private readonly onboarding: OnboardingService,
    private readonly files: FilesService,
  ) {}

  // ── Jobs ─────────────────────────────────────────────────────────────────────

  summary(user: AuthUser) {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(
        `select
           (select count(*)::int from jobs where status = 'open') as "openJobs",
           (select count(*)::int from candidates where created_at > now() - interval '7 days') as "newThisWeek",
           (select count(*)::int from candidate_events where kind = 'interview'
              and (scheduled_at at time zone 'Africa/Cairo')::date = (now() at time zone 'Africa/Cairo')::date) as "interviewsToday",
           (select count(*)::int from candidates where stage = 'offer' and offer ->> 'status' = 'sent') as "offersPending"`,
      );
      return r.rows[0];
    });
  }

  listJobs(user: AuthUser, q: ListJobsQuery): Promise<Job[]> {
    return this.db.tenant(user.companyId, async (tx) => {
      const status = q.status ?? 'all';
      const r = await tx.query(
        `${JOB_SELECT} ${status === 'all' ? '' : 'where j.status = $1'} order by (j.status = 'open') desc, j.created_at desc`,
        status === 'all' ? [] : [status],
      );
      return r.rows.map(toJob);
    });
  }

  getJob(user: AuthUser, id: string): Promise<Job> {
    return this.db.tenant(user.companyId, (tx) => this.jobRow(tx, id));
  }

  createJob(user: AuthUser, dto: CreateJobDto): Promise<Job> {
    this.checkExperience(dto);
    return this.db.tenant(user.companyId, async (tx) => {
      const values = this.jobValues(dto);
      if (dto.requisitionId) {
        const req = (await tx.query('select status from job_requisitions where id = $1 for update', [dto.requisitionId])).rows[0];
        if (!req) throw new BadRequestException('Unknown requisition.');
        if (req.status !== 'approved') throw new ConflictException('Only an approved requisition can be posted.');
        if ((await tx.query('select 1 from jobs where requisition_id = $1', [dto.requisitionId])).rowCount) throw new ConflictException('This requisition already has a job.');
        values.requisitionId = dto.requisitionId;
      }
      const column = (k: string) => (k === 'requisitionId' ? 'requisition_id' : JOB_COLUMNS[k]!);
      const cols = Object.keys(values).map(column);
      const open = dto.status === 'open';
      const r = await tx.query<{ id: string }>(
        `insert into jobs (company_id, recruiter_id, published_at${cols.map((c) => `, ${c}`).join('')})
         values ($1, $2, ${open ? 'now()' : 'null'}${cols.map((_, i) => `, $${i + 3}`).join('')}) returning id`,
        [user.companyId, user.userId, ...Object.values(values)],
      );
      return this.jobRow(tx, r.rows[0]!.id);
    });
  }

  updateJob(user: AuthUser, id: string, dto: UpdateJobDto): Promise<Job> {
    return this.db.tenant(user.companyId, async (tx) => {
      const current = await this.jobRow(tx, id);
      this.checkExperience({ experienceMin: current.experienceMin, experienceMax: current.experienceMax, salaryMin: current.salaryMin, salaryMax: current.salaryMax, ...dto });
      const values = this.jobValues(dto);
      const keys = Object.keys(values);
      if (keys.length) {
        const sets = keys.map((k, i) => `${JOB_COLUMNS[k]} = $${i + 2}`);
        if (dto.status === 'open' && !current.publishedAt) sets.push('published_at = now()');
        if (dto.status === 'closed' && current.status !== 'closed') sets.push('closed_at = now()');
        if (dto.status === 'open') sets.push('closed_at = null');
        await tx.query(`update jobs set ${sets.join(', ')}, updated_at = now() where id = $1`, [id, ...Object.values(values)]);
      }
      return this.jobRow(tx, id);
    });
  }

  // ── Candidates ───────────────────────────────────────────────────────────────

  listCandidates(user: AuthUser, jobId: string): Promise<Candidate[]> {
    return this.db.tenant(user.companyId, async (tx) => {
      await this.jobRow(tx, jobId);
      const r = await tx.query(`${CANDIDATE_SELECT} where c.job_id = $1 order by c.stage_changed_at desc`, [jobId]);
      return r.rows.map(toCandidate);
    });
  }

  addCandidate(user: AuthUser, jobId: string, dto: CreateCandidateDto): Promise<Candidate> {
    return this.db.tenant(user.companyId, async (tx) => {
      await this.jobRow(tx, jobId);
      const r = await tx.query<{ id: string }>(
        `insert into candidates (company_id, job_id, full_name, phone, email, source, years_experience, skills, notes)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
        [user.companyId, jobId, dto.fullName.trim(), dto.phone ?? null, dto.email ?? null, dto.source ?? 'manual', dto.yearsExperience ?? null, dto.skills ?? null, dto.notes ?? null],
      );
      await this.log(tx, r.rows[0]!.id, user, 'stage', 'applied', null);
      return this.candidateRow(tx, r.rows[0]!.id);
    });
  }

  getCandidate(user: AuthUser, id: string): Promise<Candidate & { events: CandidateEvent[] }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const c = await this.candidateRow(tx, id);
      const e = await tx.query(
        `select e.*, u.full_name as by_name from candidate_events e left join users u on u.id = e.by_user
         where e.candidate_id = $1 order by e.at desc`,
        [id],
      );
      const events: CandidateEvent[] = e.rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        title: r.title,
        note: r.note,
        rating: r.rating,
        scheduledAt: r.scheduled_at,
        byName: r.by_name,
        at: r.at,
      }));
      return { ...c, events };
    });
  }

  cv(user: AuthUser, id: string): Promise<{ data: Buffer; name: string; type: string }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query('select cv, cv_key, cv_name, cv_type from candidates where id = $1', [id]);
      const row = r.rows[0];
      const data = row ? await this.files.read(row.cv, row.cv_key) : null;
      if (!data) throw new NotFoundException('No CV for this candidate.');
      return { data, name: row.cv_name ?? 'cv.pdf', type: row.cv_type ?? 'application/pdf' };
    });
  }

  moveStage(user: AuthUser, id: string, dto: MoveStageDto): Promise<Candidate> {
    return this.db.tenant(user.companyId, async (tx) => {
      const c = await this.candidateRow(tx, id);
      if (c.stage === 'hired') throw new BadRequestException('This candidate is already hired.');
      if (dto.stage === 'hired') throw new BadRequestException('Use the hire action to turn a candidate into an employee.');
      if (c.stage === dto.stage) return c;
      await tx.query(`update candidates set stage = $2, stage_changed_at = now() where id = $1`, [id, dto.stage]);
      await this.log(tx, id, user, 'stage', dto.stage, dto.note ?? null);
      return this.candidateRow(tx, id);
    });
  }

  addEvent(user: AuthUser, id: string, dto: AddEventDto): Promise<Candidate> {
    if (dto.kind === 'note' && !dto.note?.trim()) throw new BadRequestException('A note needs text.');
    return this.db.tenant(user.companyId, async (tx) => {
      await this.candidateRow(tx, id);
      await tx.query(
        `insert into candidate_events (company_id, candidate_id, kind, title, note, rating, scheduled_at, by_user)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [user.companyId, id, dto.kind, dto.title ?? null, dto.note ?? null, dto.rating ?? null, dto.scheduledAt ?? null, user.userId],
      );
      return this.candidateRow(tx, id);
    });
  }

  /** Erases an applicant's personal data (data-protection request, or a rejected applicant's file after hiring closes). */
  erase(user: AuthUser, id: string): Promise<void> {
    return this.db.tenant(user.companyId, async (tx) => {
      const c = await this.candidateRow(tx, id);
      if (c.stage === 'hired') throw new BadRequestException('A hired candidate is now an employee record; it cannot be erased here.');
      await tx.query('delete from candidates where id = $1', [id]);
    });
  }

  // ── Offer and hire ───────────────────────────────────────────────────────────

  estimate(user: AuthUser, dto: EstimateDto): Promise<Estimate> {
    return this.db.tenant(user.companyId, (tx) => this.calc(tx, dto.basicSalary, dto.allowances ?? 0, dto.date ?? todayInCairo()));
  }

  saveOffer(user: AuthUser, id: string, dto: OfferDto): Promise<Candidate> {
    if (dto.contractType === 'fixed_term' && !dto.termMonths) throw new BadRequestException('A fixed-term offer needs termMonths.');
    return this.db.tenant(user.companyId, async (tx) => {
      const c = await this.candidateRow(tx, id);
      if (['hired', 'rejected', 'withdrawn'].includes(c.stage)) throw new BadRequestException(`The candidate is ${c.stage}.`);
      const status = dto.status ?? c.offer?.status ?? 'draft';
      const estimate = await this.calc(tx, dto.basicSalary, dto.allowances ?? 0, dto.startDate);
      const offer: Offer = { ...dto, allowances: dto.allowances ?? 0, status, estimate, updatedAt: new Date().toISOString() };
      await tx.query(
        `update candidates set offer = $2, stage = case when stage in ('applied', 'screening', 'interview') then 'offer' else stage end,
                stage_changed_at = case when stage <> 'offer' then now() else stage_changed_at end
         where id = $1`,
        [id, JSON.stringify(offer)],
      );
      const title = c.offer?.status !== status ? status : 'updated';
      await this.log(tx, id, user, 'offer', title, null);
      return this.candidateRow(tx, id);
    });
  }

  /** Turns a candidate who accepted the offer into an employee and opens the onboarding checklist. */
  hire(user: AuthUser, id: string, dto: HireDto): Promise<{ employeeId: string }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const c = await this.candidateRow(tx, id);
      if (c.stage === 'hired') throw new ConflictException('This candidate is already hired.');
      if (!c.offer || c.offer.status !== 'accepted') throw new BadRequestException('Mark the offer as accepted before hiring.');
      const job = await this.jobRow(tx, c.jobId);
      const employee = await this.employees.createInTx(tx, user, {
        code: dto.code,
        fullName: c.fullName,
        ...(dto.nationalId ? { nationalId: dto.nationalId } : {}),
        ...(c.phone ? { phone: c.phone } : {}),
        ...(c.email ? { email: c.email } : {}),
        ...(dto.departmentId ?? job.departmentId ? { departmentId: (dto.departmentId ?? job.departmentId)! } : {}),
        ...(dto.managerId ? { managerId: dto.managerId } : {}),
        jobTitle: c.offer.jobTitle,
        hireDate: dto.hireDate ?? c.offer.startDate,
        basicSalary: c.offer.basicSalary,
        allowances: c.offer.allowances ?? 0,
        ...(dto.login ? { login: dto.login } : {}),
      });
      await tx.query(`update candidates set stage = 'hired', stage_changed_at = now(), employee_id = $2 where id = $1`, [id, employee.id]);
      await this.log(tx, id, user, 'stage', 'hired', null);
      await this.onboarding.createInTx(tx, employee.id, ['salary', ...(dto.login ? ['app_invite'] : [])], user.userId);
      // Close the job once every opening is filled.
      await tx.query(
        `update jobs set status = 'closed', closed_at = now(), updated_at = now()
         where id = $1 and status = 'open' and openings <= (select count(*) from candidates where job_id = $1 and stage = 'hired')`,
        [c.jobId],
      );
      return { employeeId: employee.id };
    });
  }

  // ── Public careers page ──────────────────────────────────────────────────────

  async careers(slug: string) {
    const company = await this.companyBySlug(slug);
    return this.db.tenant(company.id, async (tx) => {
      const r = await tx.query(
        `select j.id, j.title, d.name as department, j.location, j.contract_type as "contractType", j.description, j.requirements,
                j.experience_min as "experienceMin", j.experience_max as "experienceMax", j.published_at as "publishedAt",
                case when j.show_salary then j.salary_min end as "salaryMin", case when j.show_salary then j.salary_max end as "salaryMax"
         from jobs j left join departments d on d.id = j.department_id
         where j.status = 'open' order by j.published_at desc`,
      );
      return { company: { name: company.name, nameEn: company.name_en, aboutAr: company.careers?.aboutAr ?? '', aboutEn: company.careers?.aboutEn ?? '' }, jobs: r.rows };
    });
  }

  async apply(slug: string, jobId: string, dto: ApplyDto, cv: { buffer: Buffer; originalname: string; size: number } | undefined): Promise<{ ok: true }> {
    if (!cv) throw new BadRequestException('Attach your CV as a PDF.');
    if (cv.size > CV_MAX_BYTES) throw new BadRequestException('The CV must be 5 MB or smaller.');
    if (!isPdf(cv.buffer)) throw new BadRequestException('The CV must be a PDF file.');
    const company = await this.companyBySlug(slug);
    const key = await this.files.save(company.id, 'cvs', cv.buffer);
    return this.db.tenant(company.id, async (tx) => {
      const j = await tx.query(`select id from jobs where id = $1 and status = 'open'`, [jobId]);
      if (!j.rows[0]) throw new NotFoundException('This job is not open.');
      // One application per email per job; a resend just replaces the CV.
      const existing = await tx.query<{ id: string }>(`select id from candidates where job_id = $1 and lower(email) = lower($2)`, [jobId, dto.email]);
      const name = cv.originalname.replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 120) || 'cv.pdf';
      if (existing.rows[0]) {
        await tx.query(`update candidates set cv = null, cv_key = $2, cv_name = $3, cv_type = 'application/pdf', consent_at = now() where id = $1`, [existing.rows[0].id, key, name]);
        return { ok: true as const };
      }
      const r = await tx.query<{ id: string }>(
        `insert into candidates (company_id, job_id, full_name, phone, email, source, years_experience, consent_at, cv_key, cv_name, cv_type)
         values ($1, $2, $3, $4, $5, 'careers', $6, now(), $7, $8, 'application/pdf') returning id`,
        [company.id, jobId, dto.fullName.trim(), dto.phone, dto.email.trim(), dto.yearsExperience ?? null, key, name],
      );
      await tx.query(`insert into candidate_events (company_id, candidate_id, kind, title) values ($1, $2, 'stage', 'applied')`, [company.id, r.rows[0]!.id]);
      return { ok: true as const };
    }).catch((err) => {
      this.files.discard(key);
      throw err;
    });
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  private async companyBySlug(slug: string): Promise<{ id: string; name: string; name_en: string | null; careers: { aboutAr?: string; aboutEn?: string } }> {
    if (!/^[a-z0-9-]{3,40}$/i.test(slug)) throw new NotFoundException('Careers page not found.');
    const r = await this.db.pool.query('select * from careers_company($1)', [slug]);
    if (!r.rows[0]) throw new NotFoundException('Careers page not found.');
    return r.rows[0];
  }

  private async calc(tx: Tx, basic: number, allowances: number, date: string): Promise<Estimate> {
    const rules = await this.rules.pack(tx);
    const gross = round2(basic + allowances);
    const r = calculateMonthlyPayroll({ date, gross, insurableWage: gross, rules });
    return {
      gross: r.gross,
      employeeInsurance: r.employeeInsurance,
      incomeTax: r.incomeTax,
      martyrsFund: r.martyrsFund,
      net: r.net,
      employerInsurance: r.employerInsurance,
      costToCompany: r.costToCompany,
    };
  }

  private async log(tx: Tx, candidateId: string, user: AuthUser, kind: 'stage' | 'offer', title: string, note: string | null) {
    await tx.query(`insert into candidate_events (company_id, candidate_id, kind, title, note, by_user) values ($1, $2, $3, $4, $5, $6)`, [
      user.companyId,
      candidateId,
      kind,
      title,
      note,
      user.userId,
    ]);
  }

  private async jobRow(tx: Tx, id: string): Promise<Job> {
    const r = await tx.query(`${JOB_SELECT} where j.id = $1`, [id]);
    if (!r.rows[0]) throw new NotFoundException('Job not found.');
    return toJob(r.rows[0]);
  }

  private async candidateRow(tx: Tx, id: string): Promise<Candidate> {
    const r = await tx.query(`${CANDIDATE_SELECT} where c.id = $1`, [id]);
    if (!r.rows[0]) throw new NotFoundException('Candidate not found.');
    return toCandidate(r.rows[0]);
  }

  private jobValues(dto: UpdateJobDto): Record<string, unknown> {
    const values: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(dto)) if (k in JOB_COLUMNS && v !== undefined) values[k] = typeof v === 'string' ? v.trim() : v;
    return values;
  }

  private checkExperience(d: { experienceMin?: number | null; experienceMax?: number | null; salaryMin?: number | null; salaryMax?: number | null }) {
    if (d.experienceMin != null && d.experienceMax != null && d.experienceMax < d.experienceMin) {
      throw new BadRequestException('experienceMax is less than experienceMin.');
    }
    if (d.salaryMin != null && d.salaryMax != null && d.salaryMax < d.salaryMin) {
      throw new BadRequestException('salaryMax is less than salaryMin.');
    }
  }
}
