import { BadRequestException, ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { calculateMonthlyPayroll, type CountryRulePack, type PayrollResult } from '@basma/payroll-eg';
import { DbService, type Tx } from '../db/db.service.js';
import { RulesService } from '../rules/rules.service.js';
import { RULE_KINDS, type RuleKind } from '../rules/rule-kinds.js';
import { DUMMY_HASH, verifyPassword } from '../auth/password.js';
import { verifyTotp } from '../auth/totp.js';
import { todayInCairo } from '../common/dates.js';
import type { AdminTokenPayload } from '../common/auth.guard.js';
import type { AdminUser } from '../common/auth-user.js';
import { validateRuleData } from './rule-validation.js';
import type { AddRuleDto, AdminLoginDto, RuleDraftDto } from './admin.dto.js';

export interface AdminProfile {
  id: string;
  email: string;
  fullName: string;
}

export type RuleStatus = 'in_force' | 'scheduled' | 'superseded';

export interface AdminRuleEntry {
  kind: RuleKind;
  from: string;
  data: Record<string, unknown>;
  source: string;
  needsReview: boolean;
  status: RuleStatus;
}

export interface RuleChange {
  id: string;
  kind: string;
  from: string;
  action: 'add' | 'remove' | 'review';
  data: Record<string, unknown> | null;
  source: string | null;
  note: string | null;
  by: string | null;
  at: string;
}

export interface PreviewCase {
  gross: number;
  before: Pick<PayrollResult, 'net' | 'incomeTax' | 'employeeInsurance' | 'costToCompany'>;
  after: Pick<PayrollResult, 'net' | 'incomeTax' | 'employeeInsurance' | 'costToCompany'>;
}

export interface RulePreview {
  /** Payroll calculations the new pack went through without an error. */
  checked: number;
  /** The entry starts before today: draft payroll runs recalculated now will use it. */
  retroactive: boolean;
  cases: PreviewCase[];
}

export interface AdminCompany {
  id: string;
  name: string;
  nameEn: string | null;
  slug: string | null;
  createdAt: string;
  employees: number;
  users: number;
  lastPayroll: string | null;
  openJobs: number;
}

/** Monthly gross salaries the preview runs: around the minimum wage, the insurance cap, and high earners. */
const SAMPLE_GROSS = [7000, 8500, 10000, 16700, 25000, 50000, 120000];
/** Extra salaries only used to check that the engine does not fail. */
const CHECK_GROSS = [0, 1, 2700, 3000, 5000, 12000, 20000, 40000, 75000, 100000, 250000, 1000000];

@Injectable()
export class AdminService {
  constructor(
    private readonly db: DbService,
    private readonly jwt: JwtService,
    private readonly rules: RulesService,
  ) {}

  // ── Sign-in ────────────────────────────────────────────────────────────────

  async login(dto: AdminLoginDto): Promise<{ accessToken: string; admin: AdminProfile }> {
    const row = await this.db.transaction(async (tx) => {
      const r = await tx.query<{ id: string; email: string; full_name: string; password_hash: string; totp_secret: string; is_active: boolean }>(
        'select id, email, full_name, password_hash, totp_secret, is_active from platform_admins where lower(email) = lower($1)',
        [dto.email.trim()],
      );
      return r.rows[0];
    });
    const ok = await verifyPassword(dto.password, row?.password_hash ?? DUMMY_HASH);
    // One message for every failure, so the form does not reveal which part was wrong.
    if (!row || !ok || !row.is_active || !verifyTotp(row.totp_secret, dto.totpCode)) {
      throw new UnauthorizedException('Wrong email, password or code.');
    }
    await this.db.transaction((tx) => tx.query('update platform_admins set last_login_at = now() where id = $1', [row.id]));
    const payload: AdminTokenPayload = { sub: row.id, typ: 'platform-admin' };
    return {
      accessToken: await this.jwt.signAsync(payload, { expiresIn: '2h' }),
      admin: { id: row.id, email: row.email, fullName: row.full_name },
    };
  }

  me(admin: AdminUser): Promise<AdminProfile> {
    return this.db.transaction(async (tx) => {
      const r = await tx.query('select id, email, full_name from platform_admins where id = $1 and is_active', [admin.adminId]);
      const a = r.rows[0];
      if (!a) throw new UnauthorizedException();
      return { id: a.id, email: a.email, fullName: a.full_name };
    });
  }

  // ── Companies ──────────────────────────────────────────────────────────────

  companies(): Promise<AdminCompany[]> {
    return this.db.transaction(async (tx) => {
      const r = await tx.query('select * from admin_companies()');
      return r.rows.map((c) => ({
        id: c.id,
        name: c.name,
        nameEn: c.name_en,
        slug: c.slug,
        createdAt: c.created_at,
        employees: Number(c.employees),
        users: Number(c.users),
        lastPayroll: c.last_payroll,
        openJobs: Number(c.open_jobs),
      }));
    });
  }

  // ── Rule packs ─────────────────────────────────────────────────────────────

  rulePack(country: string): Promise<{ country: string; today: string; entries: AdminRuleEntry[]; changes: RuleChange[] }> {
    const c = this.country(country);
    return this.db.transaction(async (tx) => {
      const today = todayInCairo();
      const r = await tx.query(
        'select kind, effective_from, data, source, needs_review from rule_entries where country = $1 order by kind, effective_from',
        [c],
      );
      const entries: AdminRuleEntry[] = [];
      for (const kind of RULE_KINDS) {
        const rows = r.rows.filter((x) => x.kind === kind);
        const inForce = rows.filter((x) => x.effective_from <= today).at(-1);
        for (const x of rows) {
          entries.push({
            kind,
            from: x.effective_from,
            data: x.data,
            source: x.source,
            needsReview: x.needs_review,
            status: x.effective_from > today ? 'scheduled' : x === inForce ? 'in_force' : 'superseded',
          });
        }
      }
      return { country: c, today, entries, changes: await this.changes(tx, c) };
    });
  }

  /** Checks a draft entry and shows what it does to sample payslips. Saves nothing. */
  preview(country: string, dto: RuleDraftDto): Promise<RulePreview> {
    const c = this.country(country);
    return this.db.transaction(async (tx) => this.tryEntry(tx, c, dto));
  }

  async add(admin: AdminUser, country: string, dto: AddRuleDto): Promise<RulePreview> {
    const c = this.country(country);
    return this.db.transaction(async (tx) => {
      const preview = await this.tryEntry(tx, c, dto);
      const data = validateRuleData(dto.kind, dto.data);
      try {
        await tx.query(
          `insert into rule_entries (country, kind, effective_from, data, source, needs_review) values ($1, $2, $3, $4, $5, $6)`,
          [c, dto.kind, dto.from, JSON.stringify(data), dto.source.trim(), dto.needsReview ?? false],
        );
      } catch (err) {
        if ((err as { code?: string }).code === '23505') {
          throw new ConflictException('There is already an entry of this rule from that date. Remove it first if it is scheduled.');
        }
        throw err;
      }
      await this.log(tx, admin, c, dto.kind, dto.from, 'add', data, dto.source.trim(), dto.note);
      return preview;
    });
  }

  /** Removes a scheduled entry (one that has not started applying yet). */
  async remove(admin: AdminUser, country: string, kind: string, from: string, note?: string): Promise<void> {
    const c = this.country(country);
    const k = this.kind(kind);
    if (from <= todayInCairo()) throw new BadRequestException('This entry is already in force. Add a new dated entry instead.');
    await this.db.transaction(async (tx) => {
      const r = await tx.query('delete from rule_entries where country = $1 and kind = $2 and effective_from = $3 returning data, source', [c, k, from]);
      if (!r.rowCount) throw new NotFoundException('Rule entry not found.');
      await this.log(tx, admin, c, k, from, 'remove', r.rows[0].data, r.rows[0].source, note);
    });
  }

  /** Records that a lawyer or accountant has confirmed an entry. */
  async review(admin: AdminUser, country: string, kind: string, from: string, note?: string): Promise<void> {
    const c = this.country(country);
    const k = this.kind(kind);
    await this.db.transaction(async (tx) => {
      const r = await tx.query(
        'update rule_entries set needs_review = false where country = $1 and kind = $2 and effective_from = $3 and needs_review returning id',
        [c, k, from],
      );
      if (!r.rowCount) throw new NotFoundException('No entry waiting for review there.');
      await this.log(tx, admin, c, k, from, 'review', null, null, note);
    });
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  /** Validates the entry, puts it into a copy of the pack, and runs the payroll engine on both. */
  private async tryEntry(tx: Tx, country: string, dto: RuleDraftDto): Promise<RulePreview> {
    const data = validateRuleData(dto.kind, dto.data);
    const current = await this.rules.pack(tx, country);
    const next = structuredClone(current) as CountryRulePack;
    const list = next[dto.kind] as unknown as Record<string, unknown>[];
    const at = list.findIndex((e) => e['from'] === dto.from);
    const entry = { ...data, from: dto.from, source: 'draft' };
    if (at >= 0) list[at] = entry;
    else list.push(entry);

    const today = todayInCairo();
    const dates = [...new Set([dto.from, today])];
    let checked = 0;
    const pick = (r: PayrollResult) => ({ net: r.net, incomeTax: r.incomeTax, employeeInsurance: r.employeeInsurance, costToCompany: r.costToCompany });
    const cases: PreviewCase[] = [];
    try {
      for (const date of dates) {
        for (const gross of [...SAMPLE_GROSS, ...CHECK_GROSS]) {
          const r = calculateMonthlyPayroll({ date, gross, insurableWage: gross, rules: next });
          if (![r.net, r.incomeTax, r.employeeInsurance, r.costToCompany].every(Number.isFinite)) throw new Error(`not a number for ${gross}`);
          checked++;
        }
      }
      for (const gross of SAMPLE_GROSS) {
        cases.push({
          gross,
          before: pick(calculateMonthlyPayroll({ date: dto.from, gross, insurableWage: gross, rules: current })),
          after: pick(calculateMonthlyPayroll({ date: dto.from, gross, insurableWage: gross, rules: next })),
        });
      }
    } catch (err) {
      throw new BadRequestException(`The payroll engine cannot use this entry: ${(err as Error).message}`);
    }
    return { checked, retroactive: dto.from < today, cases };
  }

  private async changes(tx: Tx, country: string): Promise<RuleChange[]> {
    const r = await tx.query(
      `select c.id, c.kind, c.effective_from, c.action, c.data, c.source, c.note, a.full_name, c.at
       from rule_changes c left join platform_admins a on a.id = c.admin_id
       where c.country = $1 order by c.at desc limit 100`,
      [country],
    );
    return r.rows.map((x) => ({
      id: x.id,
      kind: x.kind,
      from: x.effective_from,
      action: x.action,
      data: x.data,
      source: x.source,
      note: x.note,
      by: x.full_name,
      at: x.at,
    }));
  }

  private async log(
    tx: Tx,
    admin: AdminUser,
    country: string,
    kind: string,
    from: string,
    action: RuleChange['action'],
    data: Record<string, unknown> | null,
    source: string | null,
    note?: string,
  ): Promise<void> {
    await tx.query(
      `insert into rule_changes (country, kind, effective_from, action, data, source, note, admin_id) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [country, kind, from, action, data ? JSON.stringify(data) : null, source, note?.trim() || null, admin.adminId],
    );
  }

  private country(c: string): string {
    // Only Egypt has a rule pack and an engine today.
    if (c.toUpperCase() !== 'EG') throw new NotFoundException(`No rule pack for ${c}.`);
    return 'EG';
  }

  private kind(k: string): RuleKind {
    if (!(RULE_KINDS as readonly string[]).includes(k)) throw new NotFoundException(`Unknown rule kind ${k}.`);
    return k as RuleKind;
  }
}
