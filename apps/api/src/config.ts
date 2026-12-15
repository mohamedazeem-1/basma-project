/** Environment configuration. Read lazily so CLI scripts only need the variables they use. */
function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}. See apps/api/.env.example.`);
  return v;
}

export const config = {
  get port(): number {
    return Number(process.env.PORT ?? 3000);
  },
  get databaseUrl(): string {
    const url = appDatabaseUrl();
    if (!url) throw new Error('Missing environment variable DATABASE_URL. See apps/api/.env.example.');
    return url;
  },
  get migrationDatabaseUrl(): string {
    return required('MIGRATION_DATABASE_URL');
  },
  get jwtSecret(): string {
    const s = required('JWT_SECRET');
    if (s.length < 32) throw new Error('JWT_SECRET must be at least 32 characters.');
    return s;
  },
  get jwtExpiresIn(): string {
    return process.env.JWT_EXPIRES_IN ?? '12h';
  },
  /** The web app's address, used in links in emails and after payment (default: the first CORS origin). */
  get appUrl(): string {
    return (process.env.APP_URL ?? this.corsOrigins[0] ?? 'http://localhost:4200').replace(/\/$/, '');
  },
  get corsOrigins(): string[] {
    return (process.env.CORS_ORIGINS ?? 'http://localhost:4200')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  },
};

/**
 * The API's own connection (the basma_app role, which row-level security applies to): DATABASE_URL,
 * or else MIGRATION_DATABASE_URL with the user changed to basma_app and APP_DB_PASSWORD, so a host
 * like Render with Neon needs only the one connection string the database gives you.
 */
export function appDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  if (!env.MIGRATION_DATABASE_URL || !env.APP_DB_PASSWORD) return undefined;
  const url = new URL(env.MIGRATION_DATABASE_URL);
  url.username = 'basma_app';
  url.password = encodeURIComponent(env.APP_DB_PASSWORD);
  return url.toString();
}

/** True when this module file is the script Node was started with. */
export function isMain(metaFilename: string): boolean {
  const entry = process.argv[1];
  return !!entry && metaFilename.toLowerCase() === entry.toLowerCase();
}
