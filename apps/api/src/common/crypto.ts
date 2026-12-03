/**
 * Encryption of sensitive data at rest (national ID, bank account, selfies, documents, CVs).
 *
 * AES-256-GCM with a key from DATA_ENCRYPTION_KEY (32 random bytes, base64). A sealed value is
 *   "BSE1" | 12-byte IV | 16-byte auth tag | ciphertext
 * so it can be told apart from a plain file, and a later key version can use another prefix.
 *
 * Encrypted values can't be compared in SQL, so a national ID also gets a blind index: an HMAC
 * keyed per company, used for the "same national ID twice" check.
 */
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';

const MAGIC = Buffer.from('BSE1');
const IV_BYTES = 12;
const TAG_BYTES = 16;

interface Keys {
  enc: Buffer;
  idx: Buffer;
}

let cached: { raw: string; keys: Keys } | null = null;

function keys(): Keys {
  const raw = process.env.DATA_ENCRYPTION_KEY;
  if (!raw) throw new Error('Missing environment variable DATA_ENCRYPTION_KEY. See apps/api/.env.example.');
  if (cached?.raw === raw) return cached.keys;
  const master = Buffer.from(raw, 'base64');
  if (master.length !== 32) throw new Error('DATA_ENCRYPTION_KEY must be 32 bytes, base64 encoded.');
  const derive = (info: string) => Buffer.from(hkdfSync('sha256', master, Buffer.alloc(0), info, 32));
  cached = { raw, keys: { enc: derive('basma data encryption v1'), idx: derive('basma blind index v1') } };
  return cached.keys;
}

/** Throws at startup when the key is missing or the wrong size. */
export function assertEncryptionKey(): void {
  keys();
}

export function isSealed(data: Buffer): boolean {
  return data.length >= MAGIC.length + IV_BYTES + TAG_BYTES && data.subarray(0, MAGIC.length).equals(MAGIC);
}

export function seal(data: Buffer | string): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', keys().enc, iv);
  const body = Buffer.concat([cipher.update(typeof data === 'string' ? Buffer.from(data, 'utf8') : data), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
}

export function open(sealed: Buffer): Buffer {
  if (!isSealed(sealed)) throw new Error('Stored value is not encrypted.');
  const iv = sealed.subarray(MAGIC.length, MAGIC.length + IV_BYTES);
  const tag = sealed.subarray(MAGIC.length + IV_BYTES, MAGIC.length + IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv('aes-256-gcm', keys().enc, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(sealed.subarray(MAGIC.length + IV_BYTES + TAG_BYTES)), decipher.final()]);
}

export function sealText(value: string | null | undefined): Buffer | null {
  return value ? seal(value) : null;
}

export function openText(sealed: Buffer | null | undefined): string | null {
  return sealed ? open(sealed).toString('utf8') : null;
}

/** Same input and company → same bytes; nothing about the value can be read back from it. */
export function blindIndex(companyId: string, value: string): Buffer {
  return createHmac('sha256', keys().idx).update(`${companyId}:${value}`).digest();
}
