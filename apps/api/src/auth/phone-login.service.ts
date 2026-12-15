import { ConflictException, HttpException, HttpStatus, Inject, Injectable, Logger, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { DbService } from '../db/db.service.js';
import { config } from '../config.js';
import { SMS_PROVIDER, type SmsProvider } from '../sms/sms.js';
import { verifyTotp } from './totp.js';

const CODE_TTL_SECONDS = 5 * 60;
const MAX_ATTEMPTS = 5;
/** Codes per number in the window, so nobody can run up an SMS bill or flood a phone. */
const MAX_CODES = 3;
const CODES_WINDOW = '15 minutes';

/**
 * Egyptian mobile number in the form the database matches (2010xxxxxxxx), or null.
 * Kept in step with normalize_eg_phone() in 007_phone_login.sql.
 */
export function normalizeEgPhone(input: string): string | null {
  const d = input
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, '');
  if (/^00201[0125]\d{8}$/.test(d)) return d.slice(2);
  if (/^201[0125]\d{8}$/.test(d)) return d;
  if (/^01[0125]\d{8}$/.test(d)) return `2${d}`;
  return null;
}

/** Sign-in by mobile number: a 6-digit code by SMS, then the usual session. */
@Injectable()
export class PhoneLoginService {
  private readonly log = new Logger('PhoneLogin');
  /** Codes are stored as a keyed hash: a leaked table does not give working codes. */
  private readonly key = createHmac('sha256', config.jwtSecret).update('phone-login').digest();

  constructor(
    private readonly db: DbService,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider | null,
  ) {}

  get enabled(): boolean {
    return this.sms !== null;
  }

  /**
   * Sends a code if the number belongs to someone who can sign in. The answer is the same
   * either way, so the endpoint does not reveal who works where.
   */
  async request(rawPhone: string, lang: 'ar' | 'en'): Promise<{ sent: true; expiresIn: number }> {
    if (!this.sms) throw new ServiceUnavailableException('Sign-in by phone is not set up. Use your email.');
    const phone = normalizeEgPhone(rawPhone);
    const answer = { sent: true as const, expiresIn: CODE_TTL_SECONDS };
    if (!phone) return answer;

    const code = await this.db.transaction(async (tx) => {
      // One request at a time per number, so the limit below can't be raced.
      await tx.query('select pg_advisory_xact_lock(hashtext($1))', [phone]);
      const recent = await tx.query(`select count(*)::int as n from phone_login_codes where phone = $1 and created_at > now() - interval '${CODES_WINDOW}'`, [phone]);
      if (recent.rows[0].n >= MAX_CODES) throw new HttpException('Too many codes for this number. Wait a few minutes.', HttpStatus.TOO_MANY_REQUESTS);
      const users = await tx.query('select id from auth_users_by_phone($1)', [phone]);
      if (!users.rows.length) return null;
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      // A new code replaces older ones.
      await tx.query('update phone_login_codes set consumed_at = now() where phone = $1 and consumed_at is null', [phone]);
      await tx.query(`insert into phone_login_codes (phone, code_hash, expires_at) values ($1, $2, now() + make_interval(secs => $3))`, [
        phone,
        this.hash(phone, code),
        CODE_TTL_SECONDS,
      ]);
      return code;
    });
    if (!code) return answer;

    const text =
      lang === 'en'
        ? `Your Basma sign-in code: ${code}. Valid for 5 minutes. Do not share it.`
        : `كود الدخول إلى بصمة: ${code}. صالح 5 دقائق. لا تشاركه مع أحد.`;
    try {
      await this.sms.send(phone, text);
    } catch (err) {
      this.log.error(`SMS to ${phone.slice(0, 5)}… failed via ${this.sms.name}: ${(err as Error).message}`);
      throw new ServiceUnavailableException('Could not send the SMS. Try again or use your email.');
    }
    return answer;
  }

  /** Checks the code; returns the user to sign in, or asks for the authenticator code. */
  async verify(rawPhone: string, code: string, totpCode?: string): Promise<{ companyId: string; userId: string } | { twoFactorRequired: true }> {
    const phone = normalizeEgPhone(rawPhone);
    const wrong = new UnauthorizedException('Wrong or expired code.');
    if (!phone) throw wrong;
    const result = await this.db.transaction(async (tx) => {
      const r = await tx.query(
        `select id, code_hash, attempts from phone_login_codes
         where phone = $1 and consumed_at is null and expires_at > now() order by created_at desc limit 1 for update`,
        [phone],
      );
      const row = r.rows[0];
      if (!row || row.attempts >= MAX_ATTEMPTS) throw wrong;
      const given = Buffer.from(this.hash(phone, code));
      const ok = given.length === row.code_hash.length && timingSafeEqual(given, Buffer.from(row.code_hash));
      if (!ok) {
        // Returned, not thrown: throwing would roll the count back and never lock the code.
        await tx.query('update phone_login_codes set attempts = attempts + 1 where id = $1', [row.id]);
        return 'wrong' as const;
      }

      const users = (await tx.query('select * from auth_users_by_phone($1)', [phone])).rows;
      if (users.length > 1) throw new ConflictException('This number is on more than one account. Sign in with your email.');
      const user = users[0];
      if (!user) throw wrong;
      // Someone with an authenticator app still needs it: an SMS code alone is one factor.
      if (user.totp_enabled) {
        if (!totpCode) return { twoFactorRequired: true as const };
        if (!user.totp_secret || !verifyTotp(user.totp_secret, totpCode)) throw new UnauthorizedException('Wrong verification code.');
      }
      await tx.query('update phone_login_codes set consumed_at = now() where id = $1', [row.id]);
      return { companyId: user.company_id as string, userId: user.id as string };
    });
    if (result === 'wrong') throw wrong;
    return result;
  }

  private hash(phone: string, code: string): string {
    return createHmac('sha256', this.key).update(`${phone}:${code}`).digest('base64url');
  }
}
