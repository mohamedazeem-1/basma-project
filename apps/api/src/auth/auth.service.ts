import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { DbService, type Tx } from '../db/db.service.js';
import { BillingService } from '../billing/billing.module.js';
import type { AccessTokenPayload } from '../common/auth.guard.js';
import type { AuthUser, Role } from '../common/auth-user.js';
import { DUMMY_HASH, hashPassword, verifyPassword } from './password.js';
import { generateTotpSecret, otpauthUrl, verifyTotp } from './totp.js';
import type { ChangePasswordDto, LoginDto, RegisterCompanyDto } from './auth.dto.js';

/** The terms and privacy policy the owner accepts at sign-up. Same as TERMS_VERSION in the web app. */
export const TERMS_VERSION = '2026-12-09';

/** Roles that should turn on two-factor sign-in (they can see salaries or change payroll). */
const ADMIN_ROLES: Role[] = ['owner', 'hr', 'accountant'];

export interface SessionUser {
  id: string;
  companyId: string;
  fullName: string;
  email: string;
  role: Role;
  locale: 'ar' | 'en';
  employeeId: string | null;
  twoFactorEnabled: boolean;
  /** True for admin roles that have not turned on two-factor sign-in yet. */
  twoFactorRecommended: boolean;
}

export type LoginResult = { accessToken: string; user: SessionUser } | { twoFactorRequired: true };

interface AuthRow {
  id: string;
  company_id: string;
  password_hash: string;
  full_name: string;
  role: Role;
  locale: 'ar' | 'en';
  totp_secret: string | null;
  totp_enabled: boolean;
  is_active: boolean;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly db: DbService,
    private readonly jwt: JwtService,
    private readonly billing: BillingService,
  ) {}

  /** Creates a company and its owner account, then signs the owner in. */
  async registerCompany(dto: RegisterCompanyDto): Promise<{ accessToken: string; user: SessionUser }> {
    const companyId = randomUUID();
    const passwordHash = await hashPassword(dto.password);
    const userId = await this.db.tenant(companyId, async (tx) => {
      await tx.query(`insert into companies (id, name, name_en, terms_version, terms_accepted_at) values ($1, $2, $3, $4, now())`, [
        companyId,
        dto.companyName,
        dto.companyNameEn ?? null,
        TERMS_VERSION,
      ]);
      // Every new company starts with a free trial of the Pro plan, no card needed.
      await this.billing.startTrial(tx, companyId);
      try {
        const r = await tx.query<{ id: string }>(
          `insert into users (company_id, email, password_hash, full_name, role, locale)
           values ($1, $2, $3, $4, 'owner', $5) returning id`,
          [companyId, dto.email.trim(), passwordHash, dto.ownerName, dto.locale ?? 'ar'],
        );
        return r.rows[0]!.id;
      } catch (err) {
        if ((err as { code?: string }).code === '23505') throw new ConflictException('This email is already registered.');
        throw err;
      }
    });
    return this.session(companyId, userId);
  }

  async login(dto: LoginDto): Promise<LoginResult> {
    const row = await this.db.transaction(async (tx) => {
      const r = await tx.query<AuthRow>('select * from auth_user_by_email($1)', [dto.email.trim()]);
      return r.rows[0];
    });
    // Always run one hash so unknown emails take as long as wrong passwords.
    const ok = await verifyPassword(dto.password, row?.password_hash ?? DUMMY_HASH);
    if (!row || !ok || !row.is_active) throw new UnauthorizedException('Wrong email or password.');

    if (row.totp_enabled) {
      if (!dto.totpCode) return { twoFactorRequired: true };
      if (!row.totp_secret || !verifyTotp(row.totp_secret, dto.totpCode)) throw new UnauthorizedException('Wrong verification code.');
    }
    return this.session(row.company_id, row.id);
  }

  /** Session for a user whose identity was proven another way (phone code). */
  signIn(companyId: string, userId: string): Promise<{ accessToken: string; user: SessionUser }> {
    return this.session(companyId, userId);
  }

  async me(user: AuthUser): Promise<SessionUser> {
    return this.db.tenant(user.companyId, (tx) => this.loadUser(tx, user.userId));
  }

  async setupTwoFactor(user: AuthUser): Promise<{ secret: string; otpauthUrl: string }> {
    return this.db.tenant(user.companyId, async (tx) => {
      const u = await this.loadUser(tx, user.userId);
      if (u.twoFactorEnabled) throw new BadRequestException('Two-factor sign-in is already on.');
      const secret = generateTotpSecret();
      await tx.query('update users set totp_secret = $2 where id = $1', [user.userId, secret]);
      return { secret, otpauthUrl: otpauthUrl(secret, u.email) };
    });
  }

  async enableTwoFactor(user: AuthUser, code: string): Promise<SessionUser> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query<{ totp_secret: string | null }>('select totp_secret from users where id = $1', [user.userId]);
      const secret = r.rows[0]?.totp_secret;
      if (!secret) throw new BadRequestException('Start the two-factor setup first.');
      if (!verifyTotp(secret, code)) throw new BadRequestException('Wrong verification code.');
      await tx.query('update users set totp_enabled = true where id = $1', [user.userId]);
      return this.loadUser(tx, user.userId);
    });
  }

  async disableTwoFactor(user: AuthUser, code: string): Promise<SessionUser> {
    return this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query<{ totp_secret: string | null; totp_enabled: boolean }>(
        'select totp_secret, totp_enabled from users where id = $1',
        [user.userId],
      );
      const row = r.rows[0];
      if (!row?.totp_enabled || !row.totp_secret) throw new BadRequestException('Two-factor sign-in is not on.');
      if (!verifyTotp(row.totp_secret, code)) throw new BadRequestException('Wrong verification code.');
      await tx.query('update users set totp_enabled = false, totp_secret = null where id = $1', [user.userId]);
      return this.loadUser(tx, user.userId);
    });
  }

  /** New password: every other session ends; this device gets a fresh token. */
  async changePassword(user: AuthUser, dto: ChangePasswordDto): Promise<{ accessToken: string; user: SessionUser }> {
    await this.db.tenant(user.companyId, async (tx) => {
      const r = await tx.query<{ password_hash: string }>('select password_hash from users where id = $1', [user.userId]);
      if (!r.rows[0] || !(await verifyPassword(dto.currentPassword, r.rows[0].password_hash))) {
        throw new BadRequestException('Current password is wrong.');
      }
      await tx.query('update users set password_hash = $2, session_version = session_version + 1 where id = $1', [user.userId, await hashPassword(dto.newPassword)]);
    });
    return this.session(user.companyId, user.userId);
  }

  /** Signs out every other device and browser; this one gets a fresh token. */
  async signOutOthers(user: AuthUser): Promise<{ accessToken: string; user: SessionUser }> {
    await this.db.tenant(user.companyId, (tx) => tx.query('update users set session_version = session_version + 1 where id = $1', [user.userId]));
    return this.session(user.companyId, user.userId);
  }

  private async session(companyId: string, userId: string): Promise<{ accessToken: string; user: SessionUser }> {
    const { user, ver } = await this.db.tenant(companyId, async (tx) => {
      const u = await this.loadUser(tx, userId);
      const v = await tx.query<{ session_version: number }>('select session_version from users where id = $1', [userId]);
      return { user: u, ver: v.rows[0]!.session_version };
    });
    const payload: AccessTokenPayload = { sub: user.id, cid: companyId, role: user.role, eid: user.employeeId, typ: 'access', ver };
    return { accessToken: await this.jwt.signAsync(payload), user };
  }

  private async loadUser(tx: Tx, userId: string): Promise<SessionUser> {
    const r = await tx.query<{
      id: string;
      company_id: string;
      full_name: string;
      email: string;
      role: Role;
      locale: 'ar' | 'en';
      totp_enabled: boolean;
      employee_id: string | null;
    }>(
      `select u.id, u.company_id, u.full_name, u.email, u.role, u.locale, u.totp_enabled, e.id as employee_id
       from users u left join employees e on e.user_id = u.id
       where u.id = $1 and u.is_active`,
      [userId],
    );
    const u = r.rows[0];
    if (!u) throw new UnauthorizedException();
    return {
      id: u.id,
      companyId: u.company_id,
      fullName: u.full_name,
      email: u.email,
      role: u.role,
      locale: u.locale,
      employeeId: u.employee_id,
      twoFactorEnabled: u.totp_enabled,
      twoFactorRecommended: ADMIN_ROLES.includes(u.role) && !u.totp_enabled,
    };
  }
}
