import { BadRequestException, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { createHmac, randomBytes } from 'node:crypto';
import { DbService } from '../db/db.service.js';
import { config } from '../config.js';
import { buildMail, MAIL_PROVIDER, type Mail, type MailProvider } from '../mail/mail.js';
import { hashPassword } from './password.js';

const RESET_TTL_MINUTES = 30;
/** Links per person in the window, so nobody can flood someone's inbox. */
const MAX_LINKS = 3;
const LINKS_WINDOW = '15 minutes';

/** Tokens are stored as a keyed hash: a leaked table does not give working links. */
export function hashResetToken(token: string): string {
  const key = createHmac('sha256', config.jwtSecret).update('password-reset').digest();
  return createHmac('sha256', key).update(token).digest('base64url');
}

/** "Forgot password" links, and the emails around an account (welcome, password changed). */
@Injectable()
export class AccountEmailService {
  private readonly log = new Logger('AccountEmail');
  constructor(
    private readonly db: DbService,
    @Inject(MAIL_PROVIDER) private readonly mail: MailProvider | null,
  ) {}

  get enabled(): boolean {
    return this.mail !== null;
  }

  /**
   * Emails a reset link if the address belongs to an active account. The answer is the same
   * either way, and the email goes out after answering, so the endpoint does not reveal who
   * has an account.
   */
  async requestReset(email: string): Promise<{ sent: true }> {
    if (!this.mail) throw new ServiceUnavailableException('Password reset by email is not set up. Ask your company admin.');
    const answer = { sent: true as const };
    const found = await this.db.transaction(async (tx) => {
      const r = await tx.query<{ id: string; company_id: string; full_name: string; locale: 'ar' | 'en'; is_active: boolean }>(
        'select id, company_id, full_name, locale, is_active from auth_user_by_email($1)',
        [email.trim()],
      );
      const u = r.rows[0];
      if (!u?.is_active) return null;
      // One request at a time per person, so the limit below can't be raced.
      await tx.query('select pg_advisory_xact_lock(hashtext($1))', [`reset:${u.id}`]);
      const recent = await tx.query(`select count(*)::int as n from password_reset_tokens where user_id = $1 and created_at > now() - interval '${LINKS_WINDOW}'`, [u.id]);
      if (recent.rows[0].n >= MAX_LINKS) return null;
      const token = randomBytes(32).toString('base64url');
      // A new link replaces older ones.
      await tx.query('update password_reset_tokens set used_at = now() where user_id = $1 and used_at is null', [u.id]);
      await tx.query(
        `insert into password_reset_tokens (user_id, company_id, token_hash, expires_at) values ($1, $2, $3, now() + make_interval(mins => $4))`,
        [u.id, u.company_id, hashResetToken(token), RESET_TTL_MINUTES],
      );
      return { user: u, token };
    });
    if (!found) return answer;

    const { user, token } = found;
    const url = `${config.appUrl}/reset-password?token=${token}`;
    const ar = user.locale !== 'en';
    this.deliver(
      buildMail(
        email.trim(),
        user.locale,
        ar ? 'تغيير كلمة المرور الخاصة بك في بصمة' : 'Reset your Basma password',
        ar
          ? [`مرحبًا ${user.full_name}،`, `طلب أحدهم تغيير كلمة المرور لحسابك. إذا كنت أنت، اضغط على الزر واختر كلمة مرور جديدة. الرابط صالح ${RESET_TTL_MINUTES} دقيقة ولمرة واحدة.`]
          : [`Hi ${user.full_name},`, `Someone asked to reset the password of your account. If it was you, use the button to choose a new one. The link works once, for ${RESET_TTL_MINUTES} minutes.`],
        { label: ar ? 'اختر كلمة مرور جديدة' : 'Choose a new password', url },
        ar ? 'إذا لم تطلب ذلك، تجاهل هذه الرسالة وستبقى كلمة المرور كما هي.' : 'If you did not ask for this, ignore this email; your password stays the same.',
      ),
    );
    return answer;
  }

  /** Sets a new password with a link from the email. The link then stops working. */
  async reset(token: string, password: string): Promise<{ ok: true }> {
    const invalid = new BadRequestException('This link is wrong or expired. Ask for a new one.');
    const hash = hashResetToken(token);
    const found = await this.db.transaction(async (tx) => {
      const r = await tx.query<{ company_id: string }>('select company_id from password_reset_tokens where token_hash = $1', [hash]);
      return r.rows[0];
    });
    if (!found) throw invalid;
    const passwordHash = await hashPassword(password);
    const user = await this.db.tenant(found.company_id, async (tx) => {
      const r = await tx.query<{ id: string; user_id: string }>(
        `select id, user_id from password_reset_tokens
         where token_hash = $1 and used_at is null and expires_at > now() for update`,
        [hash],
      );
      const row = r.rows[0];
      if (!row) return null;
      const u = await tx.query<{ email: string; full_name: string; locale: 'ar' | 'en' }>(
        'update users set password_hash = $2, session_version = session_version + 1 where id = $1 and is_active returning email, full_name, locale',
        [row.user_id, passwordHash],
      );
      if (!u.rows[0]) return null;
      await tx.query('update password_reset_tokens set used_at = now() where user_id = $1 and used_at is null', [row.user_id]);
      return u.rows[0];
    });
    if (!user) throw invalid;
    this.passwordChanged(user);
    return { ok: true };
  }

  /** Tells someone their password changed, in case it was not them. */
  passwordChanged(user: { email: string; full_name: string; locale: 'ar' | 'en' }): void {
    if (!this.mail) return;
    const ar = user.locale !== 'en';
    this.deliver(
      buildMail(
        user.email,
        user.locale,
        ar ? 'تم تغيير كلمة المرور الخاصة بك' : 'Your Basma password was changed',
        ar
          ? [`مرحبًا ${user.full_name}،`, 'تم تغيير كلمة المرور لحسابك في بصمة الآن.']
          : [`Hi ${user.full_name},`, 'The password of your Basma account was just changed.'],
        { label: ar ? 'الدخول إلى بصمة' : 'Sign in to Basma', url: `${config.appUrl}/login` },
        ar
          ? 'إذا لم تكن أنت من غيّرها، اطلب تغيير كلمة المرور من صفحة الدخول فورًا وتواصل مع مسؤول الحساب في شركتك.'
          : 'If this was not you, reset your password from the sign-in page now and tell your company admin.',
      ),
    );
  }

  /** Welcome email to the owner of a new company. */
  welcome(owner: { email: string; fullName: string; locale: 'ar' | 'en' }, companyName: string): void {
    if (!this.mail) return;
    const ar = owner.locale !== 'en';
    this.deliver(
      buildMail(
        owner.email,
        owner.locale,
        ar ? `مرحبًا بك في بصمة، ${companyName} جاهزة` : `Welcome to Basma: ${companyName} is ready`,
        ar
          ? [
              `مرحبًا ${owner.fullName}،`,
              `تم إنشاء حساب ${companyName}، ولديك 14 يومًا تجربة للباقة الاحترافية بدون بطاقة دفع.`,
              'للبدء: أضف الأقسام والموظفين، واضبط مواعيد العمل وأماكن الحضور، وأرسل للموظفين رابط بصمة لتسجيل الحضور من موبايلاتهم.',
            ]
          : [
              `Hi ${owner.fullName},`,
              `${companyName} is set up, with a 14-day trial of the Pro plan and no card needed.`,
              'To start: add departments and employees, set work hours and check-in places, and send your team the Basma link so they can check in from their phones.',
            ],
        { label: ar ? 'الدخول إلى حسابك' : 'Open Basma', url: `${config.appUrl}/app` },
      ),
    );
  }

  /** Sends after the request has been answered; a failure is logged, never shown. */
  private deliver(mail: Mail): void {
    const mailer = this.mail;
    if (!mailer) return;
    mailer.send(mail).catch((err: Error) => {
      this.log.error(`Email "${mail.subject}" failed via ${mailer.name}: ${err.message}`);
    });
  }
}
