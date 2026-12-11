/**
 * Integration test harness: points the API at the basma_test database (same server as
 * apps/api/.env, or the docker-compose defaults), resets it, and starts the app on a
 * random port.
 */
import type { AddressInfo } from 'node:net';

function testDbUrl(url: string | undefined, fallback: string): string {
  const u = new URL(url ?? fallback);
  u.pathname = '/basma_test';
  return u.toString();
}

process.env.DATABASE_URL = testDbUrl(process.env.DATABASE_URL, 'postgres://basma_app:change-me-app@localhost:5433/basma');
process.env.MIGRATION_DATABASE_URL = testDbUrl(process.env.MIGRATION_DATABASE_URL, 'postgres://basma:change-me-owner@localhost:5433/basma');
process.env.APP_DB_PASSWORD ??= 'change-me-app';
process.env.JWT_SECRET ??= 'test-only-secret-0123456789abcdefghijklmnopqrstuvwxyz';
process.env.RATE_LIMIT_PER_MINUTE = '100000';
process.env.LOGIN_RATE_LIMIT = '100000';
process.env.REGISTER_RATE_LIMIT = '100000';
process.env.APPLY_RATE_LIMIT = '100000';
process.env.SMS_PROVIDER = 'memory';
process.env.MAIL_PROVIDER = 'memory';
process.env.PUSH_PROVIDER = 'memory';
process.env.BILLING_PROVIDER = 'fake';
process.env.BILLING_JOB = 'off';
process.env.BILLING_CACHE_MS = '0';
process.env.DATA_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
process.env.FILES_PROVIDER = 'disk';
process.env.FILES_DIR = (await import('node:path')).join((await import('node:os')).tmpdir(), 'basma-test-files');

const { migrate } = await import('../dist/db/migrate.js');
const { seedRules } = await import('../dist/db/seed.js');
const { createApp } = await import('../dist/app.factory.js');
const { pg } = await import('../dist/db/pg-types.js');

export { pg };

export async function resetDatabase(): Promise<void> {
  await migrate(process.env.MIGRATION_DATABASE_URL, () => undefined);
  const c = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  await c.query('truncate companies, rule_changes, platform_admins, rule_entries, audit_log, billing_events cascade');
  await c.end();
  await seedRules(process.env.MIGRATION_DATABASE_URL);
}

export interface TestApi {
  url: string;
  close(): Promise<void>;
  call<T = any>(method: string, path: string, opts?: { token?: string; body?: unknown }): Promise<{ status: number; body: T; text: string }>;
}

export async function startApi(): Promise<TestApi> {
  const app = await createApp(process.env.TEST_LOGS ? {} : { logger: false });
  await app.listen(0);
  const { port } = app.getHttpServer().address() as AddressInfo;
  const url = `http://127.0.0.1:${port}`;
  return {
    url,
    close: () => app.close(),
    async call(method, path, opts = {}) {
      const res = await fetch(`${url}${path.startsWith('/health') ? '' : '/api/v1'}${path}`, {
        method,
        headers: {
          ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
          ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
        },
        ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
      });
      const text = await res.text();
      let body: any = text;
      try {
        body = JSON.parse(text);
      } catch {
        /* not JSON */
      }
      return { status: res.status, body, text };
    },
  };
}
