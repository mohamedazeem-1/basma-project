/**
 * Applies apps/api/migrations/*.sql in name order, once each, as the table owner.
 * Also makes sure the basma_app role exists (password from APP_DB_PASSWORD).
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pg } from './pg-types.js';
import { config, isMain } from '../config.js';
import { encryptExistingData } from './encrypt-existing.js';

/** Steps that need the API's code (for example its encryption key), run right after a file. */
const AFTER: Record<string, (client: pg.Client) => Promise<void>> = {
  '008_audit_and_encryption.sql': encryptExistingData,
};

const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '../../migrations');

export async function migrate(connectionString = config.migrationDatabaseUrl, log = console.log): Promise<void> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await ensureAppRole(client);
    await client.query(
      `create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`,
    );
    const applied = new Set((await client.query<{ name: string }>('select name from schema_migrations')).rows.map((r) => r.name));
    const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
      await client.query('begin');
      try {
        await client.query(sql);
        await AFTER[file]?.(client);
        await client.query('insert into schema_migrations (name) values ($1)', [file]);
        await client.query('commit');
        log(`applied ${file}`);
      } catch (err) {
        await client.query('rollback');
        throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
      }
    }
  } finally {
    await client.end();
  }
}

/** The API role: can log in, but is not a superuser and cannot bypass row-level security. */
async function ensureAppRole(client: pg.Client): Promise<void> {
  const password = process.env.APP_DB_PASSWORD;
  const exists = (await client.query(`select 1 from pg_roles where rolname = 'basma_app'`)).rowCount;
  const pw = password ? `login password ${client.escapeLiteral(password)}` : 'nologin';
  if (!exists) await client.query(`create role basma_app nosuperuser nobypassrls ${pw}`);
  // Only the password: hosted databases (Neon) refuse to name SUPERUSER or BYPASSRLS in an ALTER
  // unless you are a superuser. They are checked instead.
  else if (password) await client.query(`alter role basma_app ${pw}`);
  const r = await client.query<{ rolsuper: boolean; rolbypassrls: boolean }>(
    `select rolsuper, rolbypassrls from pg_roles where rolname = 'basma_app'`,
  );
  if (r.rows[0]?.rolsuper || r.rows[0]?.rolbypassrls) {
    throw new Error('The basma_app role must not be a superuser or bypass row-level security; fix it as a superuser.');
  }
}

if (isMain(import.meta.filename)) {
  migrate().then(
    () => console.log('migrations up to date'),
    (err: unknown) => {
      console.error(err);
      process.exit(1);
    },
  );
}
