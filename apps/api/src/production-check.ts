import { Logger } from '@nestjs/common';
import { appDatabaseUrl } from './config.js';

/**
 * In production, refuses to start when a setting that would break the service or weaken it is
 * missing or still a placeholder, and warns about features that will be off. Every problem is
 * listed at once, so one deploy shows them all.
 */
export function checkProductionConfig(env: NodeJS.ProcessEnv = process.env, log = new Logger('Config')): void {
  if (env.NODE_ENV !== 'production') return;
  const errors: string[] = [];
  const warnings: string[] = [];
  const placeholder = (v: string | undefined) => !v || /change-me|example\.com|^x+$/i.test(v);
  const https = (v: string | undefined) => !!v && /^https:\/\//.test(v);

  // DATABASE_URL may be left out: it is then made from MIGRATION_DATABASE_URL (see config.ts).
  const dbSettings = { DATABASE_URL: appDatabaseUrl(env), MIGRATION_DATABASE_URL: env.MIGRATION_DATABASE_URL, APP_DB_PASSWORD: env.APP_DB_PASSWORD };
  for (const [name, value] of Object.entries(dbSettings)) {
    if (placeholder(value)) errors.push(`${name} is missing or still has the example password.`);
  }
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32 || placeholder(env.JWT_SECRET)) errors.push('JWT_SECRET must be at least 32 random characters.');
  if (!env.DATA_ENCRYPTION_KEY || Buffer.from(env.DATA_ENCRYPTION_KEY, 'base64').length !== 32) {
    errors.push('DATA_ENCRYPTION_KEY must be 32 random bytes in base64.');
  }
  if (!https(env.APP_URL)) errors.push('APP_URL must be the website address, starting with https:// (links in emails use it).');
  if (!https(env.API_PUBLIC_URL)) errors.push('API_PUBLIC_URL must be the public API address, starting with https:// (payment callbacks and links use it).');
  const origins = (env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!origins.length || origins.some((o) => !https(o))) errors.push('CORS_ORIGINS must list the website address(es), each starting with https://.');

  if (!env.MAIL_PROVIDER || env.MAIL_PROVIDER === 'off') warnings.push('MAIL_PROVIDER is not set: "forgot password" and welcome emails are off.');
  if (!env.SMS_PROVIDER || env.SMS_PROVIDER === 'off') warnings.push('SMS_PROVIDER is not set: sign-in by mobile number is off.');
  if (!env.PAYMOB_SECRET_KEY && env.BILLING_PROVIDER !== 'paymob') warnings.push('Payments are off: every company uses Basma free until the PAYMOB_ settings are filled in.');
  if (!env.CONTACT_EMAIL) warnings.push('CONTACT_EMAIL is not set: the website shows no way to contact you.');
  if (!env.SENTRY_DSN) warnings.push('SENTRY_DSN is not set: errors only go to the log; nobody is alerted.');
  if (!env.TRUST_PROXY) warnings.push('TRUST_PROXY is not set: behind a proxy, rate limits see the proxy, not each visitor.');

  for (const w of warnings) log.warn(w);
  if (errors.length) {
    throw new Error(`Production settings are not ready:\n- ${errors.join('\n- ')}\nSee docs/deploy.md.`);
  }
}
