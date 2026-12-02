import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { pg } from './pg-types.js';
import { config } from '../config.js';

export type Tx = pg.PoolClient;

@Injectable()
export class DbService implements OnModuleDestroy {
  readonly pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });

  /**
   * Runs `fn` in a transaction scoped to one company. Row-level security policies read
   * `app.company_id`, so every query inside only sees and writes that company's rows.
   */
  tenant<T>(companyId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.transaction(async (tx) => {
      await tx.query(`select set_config('app.company_id', $1, true)`, [companyId]);
      return fn(tx);
    });
  }

  /** A transaction with no company set: RLS-protected tables look empty. */
  async transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      const result = await fn(client);
      await client.query('commit');
      return result;
    } catch (err) {
      await client.query('rollback').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
