/**
 * Moves files still kept inside the database (saved before the file store existed) into the
 * file store, then clears their bytes from the row. Safe to run any number of times; the
 * Docker image runs it on every start, after the migrations.
 *
 *   npm run files:move -w @basma/api
 */
import { pg } from './pg-types.js';
import { config, isMain } from '../config.js';
import { isSealed, seal } from '../common/crypto.js';
import { createFileStore, newKey, type FileStore } from '../files/file-store.js';

const TABLES = [
  { table: 'employee_documents', bytes: 'content', key: 'storage_key', area: 'documents' },
  { table: 'attendance_selfies', bytes: 'content', key: 'storage_key', area: 'selfies' },
  { table: 'candidates', bytes: 'cv', key: 'cv_key', area: 'cvs' },
] as const;

export async function moveFiles(url = config.migrationDatabaseUrl, store: FileStore = createFileStore()): Promise<number> {
  // The table owner, so every company's rows are visible.
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  let moved = 0;
  try {
    for (const t of TABLES) {
      for (;;) {
        const r = await client.query<{ id: string; company_id: string; data: Buffer }>(
          `select id, company_id, ${t.bytes} as data from ${t.table} where ${t.bytes} is not null limit 50`,
        );
        if (!r.rows.length) break;
        for (const row of r.rows) {
          const key = newKey(row.company_id, t.area);
          await store.put(key, isSealed(row.data) ? row.data : seal(row.data));
          await client.query(`update ${t.table} set ${t.key} = $2, ${t.bytes} = null where id = $1`, [row.id, key]);
          moved++;
        }
      }
    }
  } finally {
    await client.end();
  }
  return moved;
}

if (isMain(import.meta.filename)) {
  moveFiles().then(
    (n) => console.log(n ? `Moved ${n} file(s) out of the database.` : 'No files left in the database.'),
    (err: unknown) => {
      console.error((err as Error).message);
      process.exit(1);
    },
  );
}
