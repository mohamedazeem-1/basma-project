/**
 * Adds a member of Basma's own staff to the admin panel.
 *
 *   npm run admin:create -w @basma/api -- someone@basma.app "Full Name"
 *
 * Prints a one-time password and the two-factor secret (add it to an authenticator app).
 * Neither is stored in plain text or shown again. Runs as the table owner.
 */
import { randomBytes } from 'node:crypto';
import { pg } from './pg-types.js';
import { config, isMain } from '../config.js';
import { hashPassword } from '../auth/password.js';
import { generateTotpSecret, otpauthUrl } from '../auth/totp.js';

export async function createAdmin(
  email: string,
  fullName: string,
  connectionString = config.migrationDatabaseUrl,
  password = randomBytes(15).toString('base64url'),
): Promise<{ id: string; password: string; totpSecret: string }> {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Give a valid email.');
  if (!fullName.trim()) throw new Error('Give the full name.');
  const totpSecret = generateTotpSecret();
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const r = await client.query<{ id: string }>(
      `insert into platform_admins (email, full_name, password_hash, totp_secret) values ($1, $2, $3, $4) returning id`,
      [email.trim(), fullName.trim(), await hashPassword(password), totpSecret],
    );
    return { id: r.rows[0]!.id, password, totpSecret };
  } finally {
    await client.end();
  }
}

if (isMain(import.meta.filename)) {
  const [email = '', name = ''] = process.argv.slice(2);
  createAdmin(email, name).then(
    (a) => {
      console.log(`Admin created: ${email}`);
      console.log(`Password (change it after the first sign-in): ${a.password}`);
      console.log(`Two-factor secret: ${a.totpSecret}`);
      console.log(`Authenticator link: ${otpauthUrl(a.totpSecret, email, 'Basma Admin')}`);
    },
    (err: unknown) => {
      console.error((err as Error).message);
      process.exit(1);
    },
  );
}
