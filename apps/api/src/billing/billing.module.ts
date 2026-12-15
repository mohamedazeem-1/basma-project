import {
  BadRequestException,
  Body,
  CanActivate,
  Controller,
  Delete,
  ExecutionContext,
  Get,
  Global,
  HttpCode,
  HttpException,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UnauthorizedException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { AuditService } from '../audit/audit.module.js';
import { CurrentUser, PlatformAdmin, Public, Roles, type AuthUser } from '../common/auth-user.js';
import { open as openSealed, sealText } from '../common/crypto.js';
import { config } from '../config.js';
import { DbService, type Tx } from '../db/db.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { createBillingGateway, fakeTokenCallback, fakeTransactionCallback, type BillingGateway, type GatewayEvent, type PayMethod } from './gateway.js';
import {
  GRACE_DAYS,
  hasFeature,
  MAX_CHARGE_ATTEMPTS,
  periodEnd,
  PLANS,
  quote,
  RETRY_HOURS,
  TRIAL_DAYS,
  TRIAL_PLAN,
  VAT_RATE,
  ANNUAL_MONTHS_BILLED,
  type Cycle,
  type PlanId,
  type Quote,
} from './plans.js';

const DAY = 24 * 60 * 60 * 1000;
const STATUSES = ['trialing', 'active', 'past_due', 'read_only'] as const;
type Status = (typeof STATUSES)[number];

// ── DTOs ────────────────────────────────────────────────────────────────────────────────────

export class CheckoutDto {
  @IsIn(['starter', 'basic', 'pro']) plan: 'starter' | 'basic' | 'pro';
  @IsOptional() @IsIn(['monthly', 'annual']) cycle?: Cycle;
  /** Bank transfer (InstaPay) is for annual payments; Basma confirms it by hand. */
  @IsOptional() @IsIn(['card', 'wallet', 'kiosk', 'bank_transfer']) method?: PayMethod | 'bank_transfer';
  /** The web app's billing page to come back to; only our own web addresses are used. */
  @IsOptional() @IsString() @MaxLength(300) returnUrl?: string;
}

export class PayInvoiceDto {
  @IsOptional() @IsIn(['card', 'wallet', 'kiosk']) method?: PayMethod;
  @IsOptional() @IsString() @MaxLength(300) returnUrl?: string;
}

export class ExtendTrialDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(60) days: number;
}

export class RunBillingDto {
  /** Pretend it is this time (tests and support; ignored in production). */
  @IsOptional() @IsDateString() at?: string;
}

// ── Shapes ──────────────────────────────────────────────────────────────────────────────────

export interface Invoice {
  id: string;
  number: string;
  plan: PlanId;
  cycle: Cycle;
  periodStart: string;
  periodEnd: string;
  employees: number;
  billedEmployees: number;
  unitPrice: number;
  subtotal: number;
  vat: number;
  total: number;
  status: 'open' | 'paid' | 'void';
  kind: 'new' | 'renewal';
  method: string | null;
  paidAt: string | null;
  etaStatus: string;
  createdAt: string;
}

export interface BillingStatus {
  plan: PlanId;
  planNameAr: string;
  planNameEn: string;
  cycle: Cycle;
  status: Status;
  readOnly: boolean;
  /** False while payments are not open yet: everything is free and nothing can be paid. */
  paymentsOpen: boolean;
  trialEndsAt: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  graceEndsAt: string | null;
  activeEmployees: number;
  maxEmployees: number | null;
  card: { masked: string; brand: string | null } | null;
  failedAttempts: number;
  openInvoice: Invoice | null;
  /** What each paid plan would cost now, for both cycles. */
  quotes: Record<'basic' | 'pro', Record<Cycle, Quote>>;
  bankTransfer: BankDetails | null;
}

interface BankDetails {
  bankName: string;
  accountName: string;
  iban: string;
  instapay: string | null;
}

const ymd = (d: Date | string | null): string | null => (d === null ? null : typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10));
const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

function toInvoice(r: Record<string, any>): Invoice {
  return {
    id: r.id,
    number: r.number,
    plan: r.plan,
    cycle: r.cycle,
    periodStart: ymd(r.period_start)!,
    periodEnd: ymd(r.period_end)!,
    employees: r.employees,
    billedEmployees: r.billed_employees,
    unitPrice: Number(r.unit_price),
    subtotal: Number(r.subtotal),
    vat: Number(r.vat),
    total: Number(r.total),
    status: r.status,
    kind: r.kind,
    method: r.method,
    paidAt: iso(r.paid_at),
    etaStatus: r.eta_status,
    createdAt: r.created_at.toISOString(),
  };
}

/** Where people land after paying: the web app's billing page. */
function appUrl(): string {
  return config.appUrl;
}

/** The web addresses Basma serves (APP_URL and the CORS origins). */
function webOrigins(): string[] {
  return [appUrl(), ...config.corsOrigins].map((u) => u.replace(/\/$/, ''));
}

/** A return address from the client, if it is a page of our own web app; else the default. */
function safeReturn(url: string | undefined): string {
  if (url) {
    try {
      const u = new URL(url);
      if (webOrigins().includes(u.origin)) return `${u.origin}${u.pathname}`;
    } catch {
      // Not a URL: use the default.
    }
  }
  return `${appUrl()}/app/billing`;
}

function bankDetails(): BankDetails | null {
  const { BILLING_BANK_NAME: bankName, BILLING_BANK_ACCOUNT_NAME: accountName, BILLING_BANK_IBAN: iban } = process.env;
  if (!bankName || !accountName || !iban) return null;
  return { bankName, accountName, iban, instapay: process.env.BILLING_INSTAPAY ?? null };
}

/** Postgres dates come back as local-midnight Date objects; read them as calendar dates. */
function dateText(d: Date | string): string {
  if (typeof d === 'string') return d.slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// ── Service ─────────────────────────────────────────────────────────────────────────────────

interface CachedSub {
  plan: PlanId;
  status: Status;
  at: number;
}

@Injectable()
export class BillingService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Billing');
  readonly gateway: BillingGateway = createBillingGateway();
  private readonly cache = new Map<string, CachedSub>();
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly db: DbService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /** Renewals, retries and grace periods: once at start-up, then every hour. */
  onModuleInit(): void {
    if (process.env.BILLING_JOB === 'off') return;
    const run = () => this.runCycle(new Date()).catch((err) => this.log.warn(`Billing job failed: ${err.message}`));
    void run();
    this.timer = setInterval(run, 60 * 60 * 1000);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  /** False with BILLING_PROVIDER=off (the launch period, before Paymob is set up). */
  get paymentsOpen(): boolean {
    return this.gateway.name !== 'off';
  }

  plans() {
    return {
      paymentsOpen: this.paymentsOpen,
      currency: 'EGP',
      vatRate: VAT_RATE,
      annualMonthsBilled: ANNUAL_MONTHS_BILLED,
      trialDays: TRIAL_DAYS,
      trialPlan: TRIAL_PLAN,
      plans: Object.values(PLANS),
    };
  }

  /** The new company's trial; called inside the sign-up transaction. */
  async startTrial(tx: Tx, companyId: string): Promise<void> {
    await tx.query(
      `insert into subscriptions (company_id, plan, status, trial_ends_at) values ($1, $2, 'trialing', now() + make_interval(days => $3))`,
      [companyId, TRIAL_PLAN, TRIAL_DAYS],
    );
  }

  /** Plan and status for the access guard, cached briefly. */
  async access(companyId: string): Promise<CachedSub> {
    if (!this.paymentsOpen) return { plan: TRIAL_PLAN, status: 'active', at: Date.now() };
    const hit = this.cache.get(companyId);
    if (hit && Date.now() - hit.at < Number(process.env.BILLING_CACHE_MS ?? 15_000)) return hit;
    const r = await this.db.tenant(companyId, (tx) => tx.query('select plan, status from subscriptions where company_id = $1', [companyId]));
    // A company from before billing existed and somehow without a row: treat as a trial.
    const row = r.rows[0] ?? { plan: TRIAL_PLAN, status: 'trialing' };
    const v = { plan: row.plan, status: row.status, at: Date.now() };
    this.cache.set(companyId, v);
    return v;
  }

  countActive(companyId: string): Promise<number> {
    return this.db.tenant(companyId, (tx) => this.activeEmployees(tx));
  }

  async activeEmployees(tx: Tx): Promise<number> {
    return (await tx.query(`select count(*)::int as n from employees where status = 'active'`)).rows[0].n;
  }

  status(user: AuthUser): Promise<BillingStatus> {
    return this.db.tenant(user.companyId, async (tx) => {
      const s = await this.load(tx, user.companyId);
      const n = await this.activeEmployees(tx);
      const open = await tx.query(`select * from invoices where status = 'open' order by created_at desc limit 1`);
      const plan = PLANS[s.plan as PlanId];
      return {
        plan: s.plan,
        planNameAr: plan.nameAr,
        planNameEn: plan.nameEn,
        cycle: s.cycle,
        status: s.status,
        readOnly: this.paymentsOpen && s.status === 'read_only',
        paymentsOpen: this.paymentsOpen,
        trialEndsAt: iso(s.trial_ends_at),
        periodStart: s.period_start ? dateText(s.period_start) : null,
        periodEnd: s.period_end ? dateText(s.period_end) : null,
        graceEndsAt: iso(s.grace_ends_at),
        activeEmployees: n,
        maxEmployees: plan.maxEmployees,
        card: s.card_masked ? { masked: s.card_masked, brand: s.card_brand } : null,
        failedAttempts: s.failed_attempts,
        openInvoice: open.rows[0] ? toInvoice(open.rows[0]) : null,
        quotes: {
          basic: { monthly: quote('basic', 'monthly', n), annual: quote('basic', 'annual', n) },
          pro: { monthly: quote('pro', 'monthly', n), annual: quote('pro', 'annual', n) },
        },
        bankTransfer: bankDetails(),
      };
    });
  }

  private async load(tx: Tx, companyId: string, lock = false) {
    const r = await tx.query(`select * from subscriptions where company_id = $1 ${lock ? 'for update' : ''}`, [companyId]);
    if (r.rows[0]) return r.rows[0];
    await this.startTrial(tx, companyId);
    return (await tx.query(`select * from subscriptions where company_id = $1 ${lock ? 'for update' : ''}`, [companyId])).rows[0];
  }

  invoices(user: AuthUser): Promise<Invoice[]> {
    return this.db.tenant(user.companyId, async (tx) => (await tx.query('select * from invoices order by created_at desc limit 100')).rows.map(toInvoice));
  }

  /** One invoice with what a printed tax invoice needs. */
  invoice(user: AuthUser, id: string) {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query('select * from invoices where id = $1', [id]);
      if (!r.rows[0]) throw new NotFoundException('Invoice not found.');
      const c = (await tx.query('select name, name_en, tax_card_number, commercial_register from companies where id = $1', [user.companyId])).rows[0];
      return {
        ...toInvoice(r.rows[0]),
        customer: { name: c.name, nameEn: c.name_en, taxCardNumber: c.tax_card_number, commercialRegister: c.commercial_register },
        seller: {
          name: process.env.BILLING_SELLER_NAME ?? 'بصمة',
          taxNumber: process.env.BILLING_SELLER_TAX_NUMBER ?? null,
          address: process.env.BILLING_SELLER_ADDRESS ?? null,
        },
        vatRate: VAT_RATE,
      };
    });
  }

  private async newInvoice(tx: Tx, companyId: string, q: Quote, start: string, kind: 'new' | 'renewal', method: string | null): Promise<Record<string, any>> {
    const year = start.slice(0, 4);
    const r = await tx.query(
      `insert into invoices (company_id, number, plan, cycle, period_start, period_end, employees, billed_employees,
                             unit_price, subtotal, vat, total, kind, method)
       values ($1, 'BSM-' || $2 || '-' || lpad(nextval('invoice_number_seq')::text, 6, '0'), $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       returning *`,
      [companyId, year, q.plan, q.cycle, start, periodEnd(start, q.cycle), q.employees, q.billedEmployees, q.unitPrice, q.subtotal, q.vat, q.total, kind, method],
    );
    return r.rows[0];
  }

  private async customer(tx: Tx, companyId: string) {
    const r = await tx.query(
      `select u.full_name, u.email, e.phone from users u left join employees e on e.user_id = u.id
       where u.company_id = $1 and u.role = 'owner' and u.is_active order by u.created_at limit 1`,
      [companyId],
    );
    const o = r.rows[0] ?? { full_name: 'Basma customer', email: 'billing@basma.app', phone: null };
    const [first, ...rest] = String(o.full_name).trim().split(/\s+/);
    return { firstName: first ?? 'NA', lastName: rest.join(' ') || 'NA', email: o.email, phone: o.phone ?? 'NA' };
  }

  private async owners(tx: Tx): Promise<string[]> {
    return (await tx.query(`select id from users where role in ('owner', 'accountant') and is_active`)).rows.map((r) => r.id);
  }

  /** Choose a plan: Starter switches at once; paid plans make an invoice and a payment link. */
  checkout(user: AuthUser, dto: CheckoutDto) {
    this.assertOpen();
    const cycle: Cycle = dto.cycle ?? 'monthly';
    const method = dto.method ?? 'card';
    return this.db.tenant(user.companyId, async (tx) => {
      const s = await this.load(tx, user.companyId, true);
      const n = await this.activeEmployees(tx);
      if (dto.plan === 'starter') {
        const max = PLANS.starter.maxEmployees!;
        if (n > max) throw new BadRequestException(`The free plan is for up to ${max} active employees; you have ${n}.`);
        await tx.query(
          `update subscriptions set plan = 'starter', cycle = 'monthly', status = 'active', trial_ends_at = null, period_start = null,
             period_end = null, failed_attempts = 0, next_attempt_at = null, grace_ends_at = null, updated_at = now() where company_id = $1`,
          [user.companyId],
        );
        await tx.query(`update invoices set status = 'void' where status = 'open'`);
        await this.audit.record(tx, user, { action: 'subscription.plan', entity: 'subscription', entityLabel: PLANS.starter.nameAr, changes: { plan: { from: s.plan, to: 'starter' } } });
        this.cache.delete(user.companyId);
        return { done: true as const };
      }
      if (method === 'bank_transfer' && cycle !== 'annual') throw new BadRequestException('Bank transfer is for annual payments.');
      // An unpaid invoice for another choice is replaced by this one.
      await tx.query(`update invoices set status = 'void' where status = 'open' and kind = 'new'`);
      const q = quote(dto.plan, cycle, n);
      const today = new Date().toISOString().slice(0, 10);
      const inv = await this.newInvoice(tx, user.companyId, q, today, 'new', method);
      await this.audit.record(tx, user, {
        action: 'subscription.checkout',
        entity: 'subscription',
        entityId: inv.id,
        entityLabel: inv.number,
        changes: { plan: { from: s.plan, to: dto.plan }, cycle: { from: s.cycle, to: cycle }, total: { from: null, to: q.total } },
      });
      if (method === 'bank_transfer') return { invoice: toInvoice(inv), bankTransfer: bankDetails() };
      const url = await this.startPayment(tx, user.companyId, inv, method, dto.returnUrl);
      return { invoice: toInvoice(inv), url };
    });
  }

  private assertOpen(): void {
    if (!this.paymentsOpen) throw new HttpException('Subscriptions are not open yet. Everything is free for now.', 409);
  }

  /** A payment link for an invoice that is still open (a renewal that was not collected). */
  pay(user: AuthUser, id: string, dto: PayInvoiceDto) {
    this.assertOpen();
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query(`select * from invoices where id = $1 for update`, [id]);
      const inv = r.rows[0];
      if (!inv) throw new NotFoundException('Invoice not found.');
      if (inv.status !== 'open') throw new BadRequestException('This invoice is not open.');
      return { url: await this.startPayment(tx, user.companyId, inv, dto.method ?? 'card', dto.returnUrl) };
    });
  }

  private async startPayment(tx: Tx, companyId: string, inv: Record<string, any>, method: PayMethod, returnUrl?: string): Promise<string> {
    const plan = PLANS[inv.plan as PlanId];
    let link: { url: string; orderId: string };
    try {
      link = await this.gateway.checkout({
        invoiceId: inv.id,
        invoiceNumber: inv.number,
        amountCents: Math.round(Number(inv.total) * 100),
        description: `Basma ${plan.nameEn} (${inv.cycle})`,
        method,
        customer: await this.customer(tx, companyId),
        returnUrl: safeReturn(returnUrl),
      });
    } catch (err) {
      this.log.error(`Checkout failed: ${(err as Error).message}`);
      throw new HttpException('The payment service is not available right now. Try again in a few minutes.', 502);
    }
    await tx.query(`update invoices set provider_order_id = $2, method = $3 where id = $1`, [inv.id, link.orderId, method]);
    await tx.query(`insert into payment_attempts (company_id, invoice_id, method, provider_order_id) values ($1, $2, $3, $4)`, [companyId, inv.id, method, link.orderId]);
    return link.url;
  }

  /** Stops automatic renewal: renewals then wait for the owner to pay. */
  removeCard(user: AuthUser) {
    return this.db.tenant(user.companyId, async (tx) => {
      await tx.query(`update subscriptions set card_token = null, card_masked = null, card_brand = null, updated_at = now() where company_id = $1`, [user.companyId]);
      await this.audit.record(tx, user, { action: 'subscription.card_removed', entity: 'subscription' });
      return { ok: true };
    });
  }

  // ── Gateway callbacks ─────────────────────────────────────────────────────────────────────

  async callback(body: unknown, hmac: string | undefined): Promise<{ ok: true; duplicate?: true }> {
    const event = this.gateway.parseCallback(body, hmac);
    if (!event) throw new UnauthorizedException('Bad signature.');
    return this.apply(event);
  }

  private apply(event: GatewayEvent): Promise<{ ok: true; duplicate?: true }> {
    return this.db.transaction(async (tx) => {
      const fresh = await tx.query(
        `insert into billing_events (provider, kind, external_id) values ($1, $2, $3) on conflict do nothing returning 1`,
        [this.gateway.name, event.kind, event.id],
      );
      if (!fresh.rowCount) return { ok: true as const, duplicate: true as const };
      const found = (await tx.query('select * from billing_invoice_by_order($1)', [event.orderId])).rows[0];
      if (!found) {
        this.log.warn(`Callback for unknown order ${event.orderId}`);
        return { ok: true as const };
      }
      await tx.query(`select set_config('app.company_id', $1, true)`, [found.company_id]);
      if (event.kind === 'token') {
        await tx.query(
          `update subscriptions set card_token = $2, card_masked = $3, card_brand = $4, updated_at = now() where company_id = $1`,
          [found.company_id, sealText(event.token), event.masked, event.brand],
        );
        return { ok: true as const };
      }
      const inv = (await tx.query('select * from invoices where id = $1 for update', [found.invoice_id])).rows[0];
      const status = event.success ? 'succeeded' : event.pending ? 'pending' : 'failed';
      await tx.query(
        `update payment_attempts set status = $2, error = $3 where provider_order_id = $1`,
        [event.orderId, status, status === 'failed' ? 'Declined at checkout' : null],
      );
      if (!event.success || inv.status !== 'open') return { ok: true as const };
      if (event.amountCents !== Math.round(Number(inv.total) * 100)) {
        this.log.error(`Order ${event.orderId}: paid ${event.amountCents} cents, invoice ${inv.number} is ${inv.total}`);
        return { ok: true as const };
      }
      await this.markPaid(tx, found.company_id, inv, inv.method ?? event.method ?? 'card', event.id);
      return { ok: true as const };
    });
  }

  /** The invoice is paid: its period becomes the subscription's current period. */
  private async markPaid(tx: Tx, companyId: string, inv: Record<string, any>, method: string, txnId: string | null): Promise<void> {
    await tx.query(
      `update invoices set status = 'paid', paid_at = now(), method = $2, provider_txn_id = $3, eta_status = 'pending' where id = $1`,
      [inv.id, method, txnId],
    );
    await tx.query(
      `update subscriptions set plan = $2, cycle = $3, status = 'active', trial_ends_at = null, period_start = $4, period_end = $5,
         failed_attempts = 0, next_attempt_at = null, grace_ends_at = null, updated_at = now() where company_id = $1`,
      [companyId, inv.plan, inv.cycle, dateText(inv.period_start), dateText(inv.period_end)],
    );
    this.cache.delete(companyId);
    await this.notifications.notify(tx, companyId, await this.owners(tx), {
      category: 'billing',
      titleAr: 'وصلنا الدفع',
      titleEn: 'Payment received',
      bodyAr: `تم دفع فاتورة ${inv.number} بقيمة ${Number(inv.total).toFixed(2)} ج.م. شكرًا!`,
      bodyEn: `Invoice ${inv.number} for EGP ${Number(inv.total).toFixed(2)} is paid. Thank you!`,
      link: 'billing',
    });
  }

  // ── The billing job ───────────────────────────────────────────────────────────────────────

  /** Ends trials, renews periods, retries failed charges and turns accounts read-only. */
  async runCycle(now: Date): Promise<{ companies: number }> {
    if (!this.paymentsOpen) return this.holdTrials(now);
    const due = await this.db.transaction(async (tx) => (await tx.query('select company_id from billing_due($1)', [now])).rows.map((r) => r.company_id as string));
    for (const companyId of due) {
      try {
        await this.db.tenant(companyId, (tx) => this.advance(tx, companyId, now));
      } catch (err) {
        this.log.error(`Billing for ${companyId} failed: ${(err as Error).message}`);
      }
      this.cache.delete(companyId);
    }
    return { companies: due.length };
  }

  /**
   * While payments are closed no trial runs down: each is kept at least TRIAL_DAYS long, so on
   * the day payments open every company still has a full trial to choose a plan.
   */
  private async holdTrials(now: Date): Promise<{ companies: number }> {
    const soon = new Date(now.getTime() + TRIAL_DAYS * DAY);
    const until = new Date(soon.getTime() + DAY);
    const due = await this.db.transaction(async (tx) => (await tx.query('select company_id from billing_due($1)', [soon])).rows.map((r) => r.company_id as string));
    let companies = 0;
    for (const companyId of due) {
      const r = await this.db.tenant(companyId, (tx) =>
        tx.query(`update subscriptions set trial_ends_at = $2, updated_at = now() where company_id = $1 and status = 'trialing'`, [companyId, until]),
      );
      companies += r.rowCount ?? 0;
    }
    return { companies };
  }

  private async advance(tx: Tx, companyId: string, now: Date): Promise<void> {
    const s = await this.load(tx, companyId, true);
    const owners = await this.owners(tx);
    const tell = (titleAr: string, titleEn: string, bodyAr: string, bodyEn: string) =>
      this.notifications.notify(tx, companyId, owners, { category: 'billing', titleAr, titleEn, bodyAr, bodyEn, link: 'billing' });

    if (s.status === 'trialing' && s.trial_ends_at <= now) {
      const n = await this.activeEmployees(tx);
      if (n <= PLANS.starter.maxEmployees!) {
        await tx.query(`update subscriptions set plan = 'starter', status = 'active', trial_ends_at = null, updated_at = now() where company_id = $1`, [companyId]);
        await tell('انتهت التجربة', 'Your trial has ended', 'أصبح حسابك على الباقة المجانية (حتى 5 موظفين). يمكنك الترقية في أي وقت.', 'You are now on the free plan (up to 5 employees). Upgrade any time.');
        return;
      }
      const grace = new Date(s.trial_ends_at.getTime() + GRACE_DAYS * DAY);
      await tx.query(`update subscriptions set status = 'past_due', grace_ends_at = $2, updated_at = now() where company_id = $1`, [companyId, grace]);
      await tell(
        'انتهت التجربة · اختر باقة',
        'Your trial has ended · choose a plan',
        `لديك ${GRACE_DAYS} أيام لاختيار باقة والدفع، بعدها يصبح الحساب للقراءة فقط. لن تُحذف بياناتك.`,
        `You have ${GRACE_DAYS} days to choose a plan and pay; after that the account becomes read-only. No data is deleted.`,
      );
      return;
    }

    if (s.status === 'active' && s.plan !== 'starter' && s.period_end && dateText(s.period_end) <= now.toISOString().slice(0, 10)) {
      const start = dateText(s.period_end);
      const plan = s.plan as PlanId;
      if (PLANS[plan].pricePerEmployee === null) return; // Enterprise renews by contract.
      const inv = await this.newInvoice(tx, companyId, quote(plan, s.cycle, await this.activeEmployees(tx)), start, 'renewal', null);
      const grace = new Date(new Date(`${start}T00:00:00Z`).getTime() + GRACE_DAYS * DAY);
      await tx.query(`update subscriptions set grace_ends_at = $2 where company_id = $1`, [companyId, grace]);
      if (s.card_token) {
        await this.charge(tx, companyId, { ...s, grace_ends_at: grace }, inv, now, tell);
      } else {
        await tx.query(`update subscriptions set status = 'past_due', updated_at = now() where company_id = $1`, [companyId]);
        await tell(
          'فاتورة التجديد جاهزة',
          'Your renewal invoice is ready',
          `فاتورة ${inv.number} بقيمة ${Number(inv.total).toFixed(2)} ج.م. ادفعها خلال ${GRACE_DAYS} أيام ليستمر الحساب في العمل.`,
          `Invoice ${inv.number} for EGP ${Number(inv.total).toFixed(2)}. Pay within ${GRACE_DAYS} days to keep the account running.`,
        );
      }
      return;
    }

    if (s.status === 'past_due') {
      if (s.grace_ends_at && s.grace_ends_at <= now) {
        await tx.query(`update subscriptions set status = 'read_only', next_attempt_at = null, updated_at = now() where company_id = $1`, [companyId]);
        await tell(
          'أصبح الحساب للقراءة فقط',
          'The account is now read-only',
          'لم يصلنا الدفع، لذلك أصبح الحساب للقراءة فقط. كل بياناتك محفوظة، ويعود الحساب للعمل فور الدفع.',
          'We have not received payment, so the account is read-only. All your data is kept; paying turns it back on.',
        );
        return;
      }
      if (s.next_attempt_at && s.next_attempt_at <= now && s.card_token && s.failed_attempts < MAX_CHARGE_ATTEMPTS) {
        const inv = (await tx.query(`select * from invoices where status = 'open' and kind = 'renewal' order by created_at desc limit 1 for update`)).rows[0];
        if (inv) await this.charge(tx, companyId, s, inv, now, tell);
        else await tx.query(`update subscriptions set next_attempt_at = null where company_id = $1`, [companyId]);
      }
    }
  }

  /** Charges the saved card for a renewal invoice; on failure retries later, up to 3 times. */
  private async charge(
    tx: Tx,
    companyId: string,
    s: Record<string, any>,
    inv: Record<string, any>,
    now: Date,
    tell: (a: string, b: string, c: string, d: string) => Promise<void>,
  ): Promise<void> {
    const token = openSealed(s.card_token).toString('utf8');
    const result = await this.gateway
      .chargeSavedCard({
        invoiceId: inv.id,
        invoiceNumber: inv.number,
        amountCents: Math.round(Number(inv.total) * 100),
        description: `Basma ${PLANS[inv.plan as PlanId].nameEn} renewal`,
        customer: await this.customer(tx, companyId),
        token,
      })
      .catch((err: Error) => ({ orderId: '', status: 'failed' as const, error: err.message, transactionId: undefined }));
    await tx.query(
      `insert into payment_attempts (company_id, invoice_id, method, provider_order_id, status, error) values ($1, $2, 'saved_card', $3, $4, $5)`,
      [companyId, inv.id, result.orderId || null, result.status === 'paid' ? 'succeeded' : result.status, result.error ?? null],
    );
    if (result.orderId) await tx.query(`update invoices set provider_order_id = $2 where id = $1`, [inv.id, result.orderId]);
    if (result.status === 'paid') {
      await this.markPaid(tx, companyId, inv, 'saved_card', result.transactionId ?? null);
      return;
    }
    if (result.status === 'pending') {
      // The callback settles it; look again later in case it never comes.
      await tx.query(`update subscriptions set status = 'past_due', next_attempt_at = $2, updated_at = now() where company_id = $1`, [companyId, new Date(now.getTime() + RETRY_HOURS * 3600_000)]);
      return;
    }
    const attempts = s.failed_attempts + 1;
    const next = attempts < MAX_CHARGE_ATTEMPTS ? new Date(now.getTime() + RETRY_HOURS * 3600_000) : null;
    await tx.query(
      `update subscriptions set status = 'past_due', failed_attempts = $2, next_attempt_at = $3, updated_at = now() where company_id = $1`,
      [companyId, attempts, next],
    );
    await tell(
      'تعذّر الخصم من البطاقة',
      'We could not charge your card',
      next
        ? `فشلت المحاولة ${attempts} من ${MAX_CHARGE_ATTEMPTS}. سنحاول مرة أخرى، أو ادفع فاتورة ${inv.number} بنفسك أو غيّر البطاقة.`
        : `فشلت ${MAX_CHARGE_ATTEMPTS} محاولات. ادفع فاتورة ${inv.number} بنفسك قبل أن يصبح الحساب للقراءة فقط.`,
      next
        ? `Attempt ${attempts} of ${MAX_CHARGE_ATTEMPTS} failed. We will try again, or pay invoice ${inv.number} yourself or change the card.`
        : `${MAX_CHARGE_ATTEMPTS} attempts failed. Pay invoice ${inv.number} yourself before the account becomes read-only.`,
    );
  }

  // ── Basma staff (admin panel) ─────────────────────────────────────────────────────────────

  async adminList() {
    const r = await this.db.transaction((tx) => tx.query('select * from admin_subscriptions()'));
    return r.rows.map((x) => ({
      companyId: x.company_id,
      name: x.name,
      plan: x.plan,
      cycle: x.cycle,
      status: x.status,
      trialEndsAt: iso(x.trial_ends_at),
      periodEnd: x.period_end ? dateText(x.period_end) : null,
      graceEndsAt: iso(x.grace_ends_at),
      hasCard: x.has_card,
      employees: Number(x.employees),
      paidTotal: Number(x.paid_total),
      openTotal: Number(x.open_total),
      lastPaidAt: iso(x.last_paid_at),
    }));
  }

  adminInvoices(companyId: string): Promise<Invoice[]> {
    return this.db.tenant(companyId, async (tx) => (await tx.query('select * from invoices order by created_at desc limit 100')).rows.map(toInvoice));
  }

  /** A bank transfer or InstaPay payment Basma has seen arrive. */
  adminMarkPaid(companyId: string, invoiceId: string) {
    return this.db.tenant(companyId, async (tx) => {
      const inv = (await tx.query('select * from invoices where id = $1 for update', [invoiceId])).rows[0];
      if (!inv) throw new NotFoundException('Invoice not found.');
      if (inv.status !== 'open') throw new BadRequestException('This invoice is not open.');
      await this.markPaid(tx, companyId, inv, inv.method === 'bank_transfer' ? 'bank_transfer' : 'manual', null);
      return { ok: true };
    });
  }

  adminExtendTrial(companyId: string, days: number) {
    return this.db.tenant(companyId, async (tx) => {
      const s = await this.load(tx, companyId, true);
      const from = s.status === 'trialing' && s.trial_ends_at > new Date() ? s.trial_ends_at : new Date();
      await tx.query(
        `update subscriptions set status = 'trialing', plan = $4, trial_ends_at = $2::timestamptz + make_interval(days => $3), grace_ends_at = null,
           next_attempt_at = null, updated_at = now() where company_id = $1`,
        [companyId, from, days, TRIAL_PLAN],
      );
      this.cache.delete(companyId);
      return { ok: true };
    });
  }
}

// ── Access: read-only accounts, plan features, the free plan's employee limit ──────────────

const PAYROLL_PATHS = /^(payroll|loans|penalties|raises)(\/|$)|^employees\/[^/]+\/salary-history/;
const SHIFT_WRITES = /^(shifts|rota)(\/|$)/;
const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

function paymentRequired(code: string, message: string): HttpException {
  return new HttpException({ statusCode: 402, code, message }, 402);
}

/** Runs after AuthGuard (registered after it in AppModule). */
@Injectable()
export class SubscriptionGuard implements CanActivate {
  constructor(private readonly billing: BillingService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<{ user?: AuthUser; method: string; path: string }>();
    const user = req.user;
    if (!user) return true; // Public, admin-panel and sign-in routes.
    const path = req.path.replace(/^\/api\/v1\//, '');
    if (/^(billing|auth|notifications)(\/|$)/.test(path)) return true;
    const sub = await this.billing.access(user.companyId);
    const write = !READS.has(req.method);
    if (sub.status === 'read_only' && write) {
      throw paymentRequired('read_only', 'The account is read-only until the subscription is paid.');
    }
    if (!hasFeature(sub.plan, 'payroll') && PAYROLL_PATHS.test(path)) {
      throw paymentRequired('plan_feature', 'Payroll is not part of your plan. Upgrade to use it.');
    }
    if (write && !hasFeature(sub.plan, 'advanced_shifts') && SHIFT_WRITES.test(path)) {
      throw paymentRequired('plan_feature', 'Shifts and the rota are part of the Pro plan.');
    }
    const max = PLANS[sub.plan].maxEmployees;
    if (max !== null && req.method === 'POST' && path === 'employees') {
      const n = await this.billing.countActive(user.companyId);
      if (n >= max) throw paymentRequired('plan_limit', `Your plan allows up to ${max} active employees. Upgrade to add more.`);
    }
    return true;
  }
}

// ── Routes ──────────────────────────────────────────────────────────────────────────────────

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

@Controller('billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  /** Plans and prices, for the marketing site and the billing page. */
  @Public()
  @Get('plans')
  plans() {
    return this.billing.plans();
  }

  /** Everyone signed in sees the plan and whether the account is read-only. */
  @Get('subscription')
  status(@CurrentUser() user: AuthUser) {
    return this.billing.status(user);
  }

  @Roles('owner')
  @Post('checkout')
  checkout(@CurrentUser() user: AuthUser, @Body() dto: CheckoutDto) {
    return this.billing.checkout(user, dto);
  }

  @Roles('owner', 'accountant')
  @Get('invoices')
  invoices(@CurrentUser() user: AuthUser) {
    return this.billing.invoices(user);
  }

  @Roles('owner', 'accountant')
  @Get('invoices/:id')
  invoice(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.billing.invoice(user, id);
  }

  @Roles('owner', 'accountant')
  @HttpCode(200)
  @Post('invoices/:id/pay')
  pay(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PayInvoiceDto) {
    return this.billing.pay(user, id, dto);
  }

  @Roles('owner')
  @Delete('card')
  removeCard(@CurrentUser() user: AuthUser) {
    return this.billing.removeCard(user);
  }

  /** Paymob's transaction-processed and card-token callbacks. Trusted only with a valid HMAC. */
  @Public()
  @HttpCode(200)
  @Post('paymob/callback')
  callback(@Body() body: unknown, @Query('hmac') hmac?: string) {
    return this.billing.callback(body, hmac);
  }

  /** Development only: a stand-in for Paymob's checkout page. */
  @Public()
  @Get('fake-checkout')
  fakePage(@Query() q: Record<string, string>, @Res() res: any) {
    if (this.billing.gateway.name !== 'fake') throw new NotFoundException();
    const amount = (Number(q.amount) / 100).toFixed(2);
    const form = (ok: boolean, label: string, color: string) =>
      `<form method="post"><input type="hidden" name="order" value="${esc(q.order ?? '')}"><input type="hidden" name="amount" value="${esc(q.amount ?? '')}">
       <input type="hidden" name="method" value="${esc(q.method ?? 'card')}"><input type="hidden" name="back" value="${esc(q.back ?? '')}"><input type="hidden" name="ok" value="${ok ? '1' : '0'}">
       ${ok && q.method === 'card' ? '<label><input type="checkbox" name="save" value="1" checked> احفظ البطاقة للتجديد التلقائي</label>' : ''}
       <button style="background:${color}">${label}</button></form>`;
    res
      .type('html')
      .send(`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>دفع تجريبي</title>
<style>body{font-family:system-ui;max-width:420px;margin:60px auto;padding:0 16px;color:#1d2a3a}button{color:#fff;border:0;border-radius:8px;padding:12px 18px;font-size:16px;width:100%;margin-top:10px;cursor:pointer}label{display:block;margin-top:12px}.box{border:1px solid #dde3ea;border-radius:12px;padding:20px}</style>
<div class="box"><h2>صفحة دفع تجريبية</h2><p>دي بديل لصفحة Paymob في بيئة التطوير. مفيش فلوس حقيقية.</p><p><b>${amount} ج.م</b> · ${esc(q.method ?? 'card')}</p>
${form(true, 'ادفع', '#0f766e')}${form(false, 'ارفض الدفع', '#b91c1c')}</div></html>`);
  }

  @Public()
  @Post('fake-checkout')
  async fakePay(@Body() b: Record<string, string>, @Res() res: any) {
    if (this.billing.gateway.name !== 'fake') throw new NotFoundException();
    const ok = b.ok === '1';
    const t = fakeTransactionCallback(String(b.order ?? ""), Number(b.amount), ok, b.method || 'card');
    await this.billing.callback(t.body, t.hmac);
    if (ok && b.save === '1') {
      const k = fakeTokenCallback(String(b.order ?? ""), `tok_${Date.now()}`);
      await this.billing.callback(k.body, k.hmac);
    }
    const back = safeReturn(typeof b.back === 'string' ? b.back : undefined);
    res.redirect(303, `${back}?payment=${ok ? 'success' : 'failed'}`);
  }
}

@PlatformAdmin()
@Controller('admin/billing')
export class AdminBillingController {
  constructor(private readonly billing: BillingService) {}

  @Get('subscriptions')
  list() {
    return this.billing.adminList();
  }

  @Get('companies/:companyId/invoices')
  invoices(@Param('companyId', ParseUUIDPipe) companyId: string) {
    return this.billing.adminInvoices(companyId);
  }

  @HttpCode(200)
  @Post('companies/:companyId/invoices/:id/mark-paid')
  markPaid(@Param('companyId', ParseUUIDPipe) companyId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.billing.adminMarkPaid(companyId, id);
  }

  @HttpCode(200)
  @Post('companies/:companyId/extend-trial')
  extendTrial(@Param('companyId', ParseUUIDPipe) companyId: string, @Body() dto: ExtendTrialDto) {
    return this.billing.adminExtendTrial(companyId, dto.days);
  }

  /** Runs the billing job now (it also runs every hour). */
  @HttpCode(200)
  @Post('run')
  run(@Body() dto: RunBillingDto) {
    const at = dto.at && process.env.NODE_ENV !== 'production' ? new Date(dto.at) : new Date();
    return this.billing.runCycle(at);
  }
}

@Global()
@Module({
  controllers: [BillingController, AdminBillingController],
  providers: [BillingService, SubscriptionGuard],
  exports: [BillingService, SubscriptionGuard],
})
export class BillingModule {}
