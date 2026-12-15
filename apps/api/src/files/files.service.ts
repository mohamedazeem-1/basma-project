import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { DbService } from '../db/db.service.js';
import { open, seal } from '../common/crypto.js';
import { createFileStore, newKey, type FileStore } from './file-store.js';

export type FileArea = 'documents' | 'selfies' | 'cvs';

/**
 * Uploaded files: encrypted, then kept in the file store; rows keep the key. Files whose row
 * is deleted (directly, by cascade, by the selfie purge or by a replacement) are queued by a
 * database trigger and deleted here every hour.
 */
@Injectable()
export class FilesService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Files');
  readonly store: FileStore = createFileStore();
  private timer?: NodeJS.Timeout;

  constructor(private readonly db: DbService) {}

  /** Encrypts and stores a file; returns its key for the row. */
  async save(companyId: string, area: FileArea, data: Buffer): Promise<string> {
    const key = newKey(companyId, area);
    await this.store.put(key, seal(data));
    return key;
  }

  /** Removes a file saved for a row that was then not written (the transaction failed). */
  discard(key: string): void {
    void this.store.delete(key).catch((err) => this.log.warn(`Could not remove unused file ${key}: ${err.message}`));
  }

  /** The decrypted file from a row: its old in-database bytes if any, otherwise the store. */
  async read(content: Buffer | null, key: string | null): Promise<Buffer | null> {
    if (content) return open(content);
    if (!key) return null;
    const data = await this.store.get(key);
    if (!data) {
      this.log.error(`File ${key} is missing from the ${this.store.name} store.`);
      return null;
    }
    return open(data);
  }

  /** Deletes queued files. Returns how many. */
  async sweep(): Promise<number> {
    let total = 0;
    for (;;) {
      const r = await this.db.pool.query<{ k: string }>('select pending_file_deletions(200) as k');
      const keys = r.rows.map((x) => x.k);
      if (!keys.length) return total;
      const done: string[] = [];
      for (const k of keys) {
        try {
          await this.store.delete(k);
          done.push(k);
        } catch (err) {
          this.log.warn(`Could not delete ${k}: ${(err as Error).message}`);
        }
      }
      if (done.length) await this.db.pool.query('select finish_file_deletions($1)', [done]);
      total += done.length;
      if (done.length < keys.length) return total;
    }
  }

  onModuleInit(): void {
    const run = () =>
      this.sweep()
        .then((n) => n > 0 && this.log.log(`Deleted ${n} file(s) no longer used`))
        .catch((err) => this.log.warn(`File clean-up failed: ${err.message}`));
    // Hourly, so a serverless database can sleep between visits.
    this.timer = setInterval(run, 60 * 60 * 1000);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }
}
