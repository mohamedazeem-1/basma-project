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
    return required('DATABASE_URL');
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

/** True when this module file is the script Node was started with. */
export function isMain(metaFilename: string): boolean {
  const entry = process.argv[1];
  return !!entry && metaFilename.toLowerCase() === entry.toLowerCase();
}
