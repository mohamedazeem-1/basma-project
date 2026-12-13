/**
 * Makes a one-time password reset link by hand, for when email is not set up (or does not
 * arrive). Make sure who is asking before you send them the link.
 *
 *   docker compose ... exec api node dist/db/reset-link.js person@company.com
 */
import { randomBytes } from 'node:crypto';
import { pg } from './pg-types.js';
import { config, isMain } from '../config.js';
import { hashResetToken } from '../auth/account-email.service.js';

const VALID_HOURS = 2;

export async function createResetLink(email: string, url = config.migrationDatabaseUrl): Promise<string> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const r = await client.query<{ id: string; company_id: string; is_active: boolean }>('select id, company_id, is_active from auth_user_by_email($1)', [email.trim()]);
    const user = r.rows[0];
    if (!user) throw new Error(`No account with the email ${email}.`);
    if (!user.is_active) throw new Error(`The account ${email} is switched off.`);
    const token = randomBytes(32).toString('base64url');
    await client.query('update password_reset_tokens set used_at = now() where user_id = $1 and used_at is null', [user.id]);
    await client.query(
      'insert into password_reset_tokens (user_id, company_id, token_hash, expires_at) values ($1, $2, $3, now() + make_interval(hours => $4))',
      [user.id, user.company_id, hashResetToken(token), VALID_HOURS],
    );
    return `${config.appUrl}/reset-password?token=${token}`;
  } finally {
    await client.end();
  }
}

if (isMain(import.meta.filename)) {
  const email = process.argv[2];
  if (!email) {
    console.error('Whose password? e.g. node dist/db/reset-link.js person@company.com');
    process.exit(1);
  }
  createResetLink(email).then(
    (link) => console.log(`Send this link to ${email}. It works once, for ${VALID_HOURS} hours:\n${link}`),
    (err: unknown) => {
      console.error((err as Error).message);
      process.exit(1);
    },
  );
}
