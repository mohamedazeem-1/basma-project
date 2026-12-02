/**
 * Loads the country rule packs shipped with @basma/payroll-eg into rule_entries.
 * Existing entries are never changed: past payrolls must stay reproducible. A new decree
 * is a new dated entry.
 */
import { EGYPT_RULES, type CountryRulePack } from '@basma/payroll-eg';
import { pg } from './pg-types.js';
import { config, isMain } from '../config.js';
import { RULE_KINDS } from '../rules/rule-kinds.js';

export async function seedRules(
  connectionString = config.migrationDatabaseUrl,
  packs: CountryRulePack[] = [EGYPT_RULES],
): Promise<number> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  let inserted = 0;
  try {
    for (const pack of packs) {
      for (const kind of RULE_KINDS) {
        for (const entry of pack[kind]) {
          const { from, source, needsReview, ...data } = entry;
          const r = await client.query(
            `insert into rule_entries (country, kind, effective_from, data, source, needs_review)
             values ($1, $2, $3, $4, $5, $6) on conflict (country, kind, effective_from) do nothing`,
            [pack.country, kind, from, JSON.stringify(data), source, needsReview ?? false],
          );
          inserted += r.rowCount ?? 0;
        }
      }
    }
  } finally {
    await client.end();
  }
  return inserted;
}

if (isMain(import.meta.filename)) {
  seedRules().then(
    (n) => console.log(`rule entries inserted: ${n}`),
    (err: unknown) => {
      console.error(err);
      process.exit(1);
    },
  );
}
