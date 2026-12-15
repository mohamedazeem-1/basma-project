import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.module.js';
import { hashPassword } from '../auth/password.js';
import type { AuthUser, Role } from '../common/auth-user.js';
import { DbService, type Tx } from '../db/db.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { EmployeeLoginDto, UpdateLoginDto } from './employees.dto.js';

export interface EmployeeLogin {
  email: string;
  role: Role;
  active: boolean;
  twoFactorEnabled: boolean;
  /** False when the signed-in user may look but not change it (their own, the owner's, HR looking at HR). */
  canManage: boolean;
}

interface UserRow {
  id: string;
  email: string;
  role: Role;
  is_active: boolean;
  totp_enabled: boolean;
}

/** Only the owner hands out the HR role; otherwise HR could make itself helpers no one approved. */
export function assertCanGiveRole(user: AuthUser, role: Role | undefined): void {
  if (role === 'hr' && user.role !== 'owner') throw new ForbiddenException('Only the company owner can give the HR role.');
}

/** True when a unique-index error is about the sign-in email. */
export function isEmailTaken(err: unknown): boolean {
  const e = err as { code?: string; constraint?: string };
  return e.code === '23505' && e.constraint === 'users_email_uq';
}

/**
 * An employee's sign-in, managed from their profile: create it later, change its role or email,
 * stop it, set a new password. HR manages everyone except the owner and other HR accounts, so a
 * password reset can never be used to enter an account with the same or more power.
 */
@Injectable()
export class LoginsService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  get(user: AuthUser, employeeId: string): Promise<{ login: EmployeeLogin | null }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const emp = await this.employee(tx, employeeId);
      return { login: emp.user_id ? this.view(user, await this.account(tx, emp.user_id)) : null };
    });
  }

  async create(user: AuthUser, employeeId: string, dto: EmployeeLoginDto): Promise<{ login: EmployeeLogin | null }> {
    const role = dto.role ?? 'employee';
    assertCanGiveRole(user, role);
    const passwordHash = await hashPassword(dto.password);
    await this.db.tenant(user.companyId, async (tx) => {
      const emp = await this.employee(tx, employeeId, true);
      if (emp.user_id) throw new ConflictException('This employee already has an account.');
      if (emp.status !== 'active') throw new BadRequestException('Employee is not active.');
      const r = await this.unique(() =>
        tx.query<{ id: string }>('insert into users (company_id, email, password_hash, full_name, role) values ($1, $2, $3, $4, $5) returning id', [
          user.companyId,
          dto.email.trim(),
          passwordHash,
          emp.full_name,
          role,
        ]),
      );
      await tx.query('update employees set user_id = $2, updated_at = now() where id = $1', [employeeId, r.rows[0]!.id]);
      await this.record(tx, user, emp, 'login.create', { email: dto.email.trim(), role });
    });
    return this.get(user, employeeId);
  }

  async update(user: AuthUser, employeeId: string, dto: UpdateLoginDto): Promise<{ login: EmployeeLogin | null }> {
    await this.db.tenant(user.companyId, async (tx) => {
      const { emp, account } = await this.managed(tx, user, employeeId);
      if (dto.role && dto.role !== account.role) assertCanGiveRole(user, dto.role);
      if (dto.active && emp.status !== 'active') throw new BadRequestException('Employee is not active.');
      const changes: Record<string, unknown> = {};
      const email = dto.email?.trim();
      if (email && email !== account.email) changes.email = { from: account.email, to: email };
      if (dto.role && dto.role !== account.role) changes.role = { from: account.role, to: dto.role };
      if (dto.active !== undefined && dto.active !== account.is_active) changes.active = { from: account.is_active, to: dto.active };
      if (dto.twoFactorOff && account.totp_enabled) changes.twoFactor = { from: true, to: false };
      if (!Object.keys(changes).length) return;
      // Every change ends the open sessions, so the new role or the stop takes effect at once.
      await this.unique(() =>
        tx.query(
          `update users set email = $2, role = $3, is_active = $4,
             totp_enabled = case when $5 then false else totp_enabled end,
             totp_secret = case when $5 then null else totp_secret end,
             session_version = session_version + 1
           where id = $1`,
          [account.id, email || account.email, dto.role ?? account.role, dto.active ?? account.is_active, !!dto.twoFactorOff],
        ),
      );
      if (changes.email || changes.active) await this.dropResetLinks(tx, account.id);
      await this.record(tx, user, emp, 'login.update', changes);
    });
    return this.get(user, employeeId);
  }

  /** A new password from HR, for someone who forgot theirs. Signs them out everywhere. */
  async setPassword(user: AuthUser, employeeId: string, password: string): Promise<{ ok: true }> {
    const hash = await hashPassword(password);
    await this.db.tenant(user.companyId, async (tx) => {
      const { emp, account } = await this.managed(tx, user, employeeId);
      if (!account.is_active) throw new BadRequestException('This account is stopped. Turn it on first.');
      await tx.query('update users set password_hash = $2, session_version = session_version + 1 where id = $1', [account.id, hash]);
      await this.dropResetLinks(tx, account.id);
      await this.record(tx, user, emp, 'login.password');
      await this.notifications.notify(
        tx,
        user.companyId,
        [account.id],
        {
          category: 'people',
          titleAr: 'غيّرت الموارد البشرية كلمة المرور الخاصة بك',
          titleEn: 'HR set a new password for you',
          bodyAr: 'اختر كلمة مرور جديدة لا يعرفها غيرك من صفحة حسابي والأمان.',
          bodyEn: 'Choose a new one only you know from the Account and security page.',
          link: 'account',
        },
        user.userId,
      );
    });
    return { ok: true };
  }

  private canManage(user: AuthUser, account: UserRow): boolean {
    if (account.id === user.userId || account.role === 'owner') return false;
    return user.role === 'owner' || account.role !== 'hr';
  }

  private view(user: AuthUser, a: UserRow): EmployeeLogin {
    return { email: a.email, role: a.role, active: a.is_active, twoFactorEnabled: a.totp_enabled, canManage: this.canManage(user, a) };
  }

  private async managed(tx: Tx, user: AuthUser, employeeId: string) {
    const emp = await this.employee(tx, employeeId, true);
    if (!emp.user_id) throw new NotFoundException('This employee has no account yet.');
    const account = await this.account(tx, emp.user_id);
    if (account.id === user.userId) throw new ForbiddenException('Change your own account from the Account and security page.');
    if (!this.canManage(user, account)) throw new ForbiddenException('Only the company owner can change this account.');
    return { emp, account };
  }

  private async employee(tx: Tx, id: string, lock = false) {
    const r = await tx.query<{ id: string; user_id: string | null; code: string; full_name: string; status: string }>(
      `select id, user_id, code, full_name, status from employees where id = $1${lock ? ' for update' : ''}`,
      [id],
    );
    if (!r.rows[0]) throw new NotFoundException('Employee not found.');
    return r.rows[0];
  }

  private async account(tx: Tx, userId: string): Promise<UserRow> {
    return (await tx.query<UserRow>('select id, email, role, is_active, totp_enabled from users where id = $1', [userId])).rows[0]!;
  }

  private async dropResetLinks(tx: Tx, userId: string): Promise<void> {
    await tx.query('update password_reset_tokens set used_at = now() where user_id = $1 and used_at is null', [userId]);
  }

  private async record(tx: Tx, user: AuthUser, emp: { id: string; code: string; full_name: string }, action: string, changes?: Record<string, unknown>) {
    await this.audit.record(tx, user, { action, entity: 'employee', entityId: emp.id, entityLabel: `${emp.code} · ${emp.full_name}`, ...(changes ? { changes } : {}) });
  }

  private async unique<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (isEmailTaken(err)) throw new ConflictException('This email is already registered.');
      throw err;
    }
  }
}
