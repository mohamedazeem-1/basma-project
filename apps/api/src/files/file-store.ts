import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { pg } from '../db/pg-types.js';
import { appDatabaseUrl } from '../config.js';
import { DeleteObjectCommand, GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

/**
 * Where uploaded files live (already encrypted by the API). Pick one with FILES_PROVIDER:
 *
 * - `disk` (the default): a folder, FILES_DIR (default ./data/files). In Docker it is a volume
 *   that the backup job copies.
 * - `s3`: any S3-compatible bucket (Cloudflare R2, Backblaze B2, AWS S3, MinIO): S3_BUCKET,
 *   S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, and S3_ENDPOINT / S3_REGION when not AWS.
 * - `database`: the stored_files table, through the API's own connection. For hosts with no lasting disk and
 *   no bucket; it uses database space, so keep it for small companies.
 */
export interface FileStore {
  readonly name: string;
  put(key: string, data: Buffer): Promise<void>;
  /** The file's bytes, or null when there is no such file. */
  get(key: string): Promise<Buffer | null>;
  /** Deleting a missing file is not an error. */
  delete(key: string): Promise<void>;
}

/** Keys are made by the API only: `<company>/<area>/<uuid>`. Anything else is refused. */
const KEY = /^[0-9a-f-]{36}\/[a-z-]+\/[0-9a-f-]{36}$/;
export function assertKey(key: string): void {
  if (!KEY.test(key)) throw new Error(`Invalid file key: ${key}`);
}
export function newKey(companyId: string, area: string): string {
  const key = `${companyId}/${area}/${randomUUID()}`;
  assertKey(key);
  return key;
}

class DiskStore implements FileStore {
  readonly name = 'disk';
  private readonly root: string;
  constructor(dir: string) {
    this.root = resolve(dir);
  }
  private path(key: string): string {
    assertKey(key);
    const p = resolve(join(this.root, key));
    if (!p.startsWith(this.root + sep)) throw new Error('File key escapes the files folder.');
    return p;
  }
  async put(key: string, data: Buffer): Promise<void> {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    // Write then rename, so a crash never leaves half a file under the real name.
    const tmp = `${p}.${process.pid}.tmp`;
    await writeFile(tmp, data, { mode: 0o600 });
    await rename(tmp, p);
  }
  async get(key: string): Promise<Buffer | null> {
    try {
      return await readFile(this.path(key));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }
  async delete(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }
}

class S3Store implements FileStore {
  readonly name = 's3';
  private readonly client: S3Client;
  constructor(private readonly bucket: string, env: NodeJS.ProcessEnv) {
    this.client = new S3Client({
      region: env.S3_REGION || 'auto',
      ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT, forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true' } : {}),
      credentials: { accessKeyId: env.S3_ACCESS_KEY_ID ?? '', secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? '' },
    });
  }
  async put(key: string, data: Buffer): Promise<void> {
    assertKey(key);
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: data, ContentType: 'application/octet-stream' }));
  }
  async get(key: string): Promise<Buffer | null> {
    assertKey(key);
    try {
      const r = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      return Buffer.from(await r.Body!.transformToByteArray());
    } catch (err) {
      if (err instanceof NoSuchKey || (err as { name?: string }).name === 'NoSuchKey') return null;
      throw err;
    }
  }
  async delete(key: string): Promise<void> {
    assertKey(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

class DatabaseStore implements FileStore {
  readonly name = 'database';
  private readonly pool: pg.Pool;
  constructor(url: string) {
    this.pool = new pg.Pool({ connectionString: url, max: 3 });
  }
  async put(key: string, data: Buffer): Promise<void> {
    assertKey(key);
    await this.pool.query('insert into stored_files (key, data) values ($1, $2) on conflict (key) do nothing', [key, data]);
  }
  async get(key: string): Promise<Buffer | null> {
    assertKey(key);
    const r = await this.pool.query<{ data: Buffer }>('select data from stored_files where key = $1', [key]);
    return r.rows[0]?.data ?? null;
  }
  async delete(key: string): Promise<void> {
    assertKey(key);
    await this.pool.query('delete from stored_files where key = $1', [key]);
  }
}

export function createFileStore(env: NodeJS.ProcessEnv = process.env): FileStore {
  const kind = env.FILES_PROVIDER || 'disk';
  if (kind === 'disk') return new DiskStore(env.FILES_DIR || './data/files');
  if (kind === 's3') {
    const missing = ['S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'].filter((n) => !env[n]);
    if (missing.length) throw new Error(`FILES_PROVIDER=s3 needs ${missing.join(', ')}.`);
    return new S3Store(env.S3_BUCKET!, env);
  }
  if (kind === 'database') {
    const url = appDatabaseUrl(env);
    if (!url) throw new Error('FILES_PROVIDER=database needs DATABASE_URL.');
    return new DatabaseStore(url);
  }
  throw new Error(`Unknown FILES_PROVIDER "${kind}" (use disk, s3 or database).`);
}
