import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pg, resetDatabase, startApi, type TestApi } from './setup.ts';

let api: TestApi;
let owner: string;
let employeeId: string;
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('SECRET-PIXELS-'.repeat(20))]);
const filesDir = process.env.FILES_DIR!;

async function owner_q<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  const c = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await c.connect();
  try {
    return (await c.query(sql, params)).rows as T[];
  } finally {
    await c.end();
  }
}

async function upload(file: Buffer): Promise<string> {
  const form = new FormData();
  form.append('kind', 'national_id');
  form.append('file', new Blob([file], { type: 'image/png' }), 'id.png');
  const res = await fetch(`${api.url}/api/v1/documents/employee/${employeeId}`, { method: 'POST', body: form, headers: { authorization: `Bearer ${owner}` } });
  const body = await res.json();
  assert.equal(res.status, 201, JSON.stringify(body));
  return body.id;
}

async function download(id: string): Promise<Buffer> {
  const res = await fetch(`${api.url}/api/v1/documents/${id}/file`, { headers: { authorization: `Bearer ${owner}` } });
  assert.equal(res.status, 200);
  return Buffer.from(await res.arrayBuffer());
}

const exists = (key: string) => stat(join(filesDir, key)).then(() => true, () => false);

before(async () => {
  await resetDatabase();
  api = await startApi();
  const r = await api.call('POST', '/auth/register', { body: { acceptTerms: true, companyName: 'Files Co', ownerName: 'Owner', email: 'owner@files.test', password: 'correct-horse-battery' } });
  owner = r.body.accessToken;
  const e = await api.call('POST', '/employees', { token: owner, body: { code: 'F-1', fullName: 'File Person', hireDate: '2024-01-01', basicSalary: 9000, gender: 'female' } });
  employeeId = e.body.id;
});
after(async () => api?.close());

test('an upload is stored encrypted outside the database and read back intact', async () => {
  const id = await upload(PNG);
  const [row] = await owner_q('select content, storage_key from employee_documents where id = $1', [id]);
  assert.equal(row.content, null);
  assert.match(row.storage_key, /^[0-9a-f-]{36}\/documents\/[0-9a-f-]{36}$/);
  const onDisk = await readFile(join(filesDir, row.storage_key));
  assert.ok(!onDisk.includes('SECRET-PIXELS'), 'the file on disk is encrypted');
  assert.deepEqual(await download(id), PNG);
});

test('deleting a row (directly or by cascade) deletes its file', async () => {
  const id = await upload(PNG);
  const [{ storage_key: key }] = await owner_q('select storage_key from employee_documents where id = $1', [id]);
  assert.equal(await exists(key), true);
  assert.equal((await api.call('DELETE', `/documents/${id}`, { token: owner })).status, 200);
  const { FilesService } = await import('../dist/files/files.service.js');
  const { DbService } = await import('../dist/db/db.service.js');
  const db = new DbService();
  const files = new FilesService(db);
  assert.ok((await files.sweep()) >= 1);
  assert.equal(await exists(key), false);

  const id2 = await upload(PNG);
  const [{ storage_key: key2 }] = await owner_q('select storage_key from employee_documents where id = $1', [id2]);
  await owner_q('delete from employees where id = $1', [employeeId]);
  await files.sweep();
  assert.equal(await exists(key2), false);
  await db.onModuleDestroy();
});

test('files saved inside the database before are moved out and still open', async () => {
  const e = await api.call('POST', '/employees', { token: owner, body: { code: 'F-2', fullName: 'Old File', hireDate: '2024-01-01', basicSalary: 9000, gender: 'male' } });
  employeeId = e.body.id;
  const id = await upload(PNG);
  // Put it back the old way: bytes in the row, no key.
  const [{ storage_key: key }] = await owner_q('select storage_key from employee_documents where id = $1', [id]);
  const sealed = await readFile(join(filesDir, key));
  await owner_q('update employee_documents set content = $2, storage_key = null where id = $1', [id, sealed]);
  assert.deepEqual(await download(id), PNG, 'old rows still open before the move');

  const { moveFiles } = await import('../dist/db/move-files.js');
  assert.equal(await moveFiles(process.env.MIGRATION_DATABASE_URL), 1);
  const [row] = await owner_q('select content, storage_key from employee_documents where id = $1', [id]);
  assert.equal(row.content, null);
  assert.ok(row.storage_key);
  assert.deepEqual(await download(id), PNG);
  assert.equal(await moveFiles(process.env.MIGRATION_DATABASE_URL), 0, 'running it again changes nothing');
});

test('file keys cannot point outside the files folder', async () => {
  const { createFileStore } = await import('../dist/files/file-store.js');
  const store = createFileStore({ FILES_PROVIDER: 'disk', FILES_DIR: filesDir });
  await assert.rejects(store.get('../../etc/passwd'), /Invalid file key/);
});

test('FILES_PROVIDER=database keeps files in the stored_files table, as the API role', async () => {
  const { createFileStore, newKey } = await import('../dist/files/file-store.js');
  const store = createFileStore({ FILES_PROVIDER: 'database', DATABASE_URL: process.env.DATABASE_URL });
  try {
    assert.equal(store.name, 'database');
    const key = newKey('00000000-0000-4000-8000-000000000001', 'documents');
    assert.equal(await store.get(key), null);
    await store.put(key, Buffer.from('sealed-bytes'));
    assert.deepEqual(await store.get(key), Buffer.from('sealed-bytes'));
    await store.delete(key);
    assert.equal(await store.get(key), null);
    await store.delete(key);
    await assert.rejects(store.put('../escape', Buffer.from('x')), /Invalid file key/);
  } finally {
    await (store as unknown as { pool: { end(): Promise<void> } }).pool.end();
  }
});

test('with only the owner connection and APP_DB_PASSWORD, the API connects as basma_app', async () => {
  const { appDatabaseUrl } = await import('../dist/config.js');
  const url = appDatabaseUrl({ MIGRATION_DATABASE_URL: 'postgresql://owner:pw@ep-x.neon.tech/neondb?sslmode=require', APP_DB_PASSWORD: 'a+b/c=' });
  assert.equal(url, 'postgresql://basma_app:a%2Bb%2Fc%3D@ep-x.neon.tech/neondb?sslmode=require');
  assert.equal(appDatabaseUrl({ DATABASE_URL: 'postgresql://x@y/z', MIGRATION_DATABASE_URL: 'postgresql://o@y/z', APP_DB_PASSWORD: 'p' }), 'postgresql://x@y/z');
  assert.equal(appDatabaseUrl({}), undefined);
});

test('/health/live answers without the database', async () => {
  const res = await fetch(`${api.url}/health/live`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok' });
});
