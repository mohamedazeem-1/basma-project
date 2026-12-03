/**
 * Runs once, inside the 008 migration's transaction (as the table owner, so across all
 * companies): encrypts the national IDs, bank accounts and stored files that were saved in
 * plain form before encryption existed.
 */
import { pg } from './pg-types.js';
import { blindIndex, isSealed, seal, sealText } from '../common/crypto.js';

export async function encryptExistingData(client: pg.Client): Promise<void> {
  const emps = await client.query<{ id: string; company_id: string; national_id: string | null; bank_account: string | null }>(
    `select id, company_id, trim(national_id) as national_id, bank_account from employees where national_id is not null or bank_account is not null`,
  );
  for (const e of emps.rows) {
    await client.query(`update employees set national_id_enc = $2, national_id_idx = $3, bank_account_enc = $4 where id = $1`, [
      e.id,
      sealText(e.national_id),
      e.national_id ? blindIndex(e.company_id, e.national_id) : null,
      sealText(e.bank_account),
    ]);
  }

  for (const [table, column] of [
    ['attendance_selfies', 'content'],
    ['employee_documents', 'content'],
    ['candidates', 'cv'],
  ] as const) {
    const rows = await client.query<{ id: string; data: Buffer }>(`select id, ${column} as data from ${table} where ${column} is not null`);
    for (const r of rows.rows) {
      if (!isSealed(r.data)) await client.query(`update ${table} set ${column} = $2 where id = $1`, [r.id, seal(r.data)]);
    }
  }
}
