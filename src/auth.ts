import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/**
 * UI authentication: a separate username/password (distinct from the master
 * passphrase). Only a scrypt hash of the password is persisted (in settings.json),
 * never the password itself. Comparison is constant-time.
 */

const N = 32768; // interactive-login cost (memory-hard, but snappy per login)
const R = 8;
const P = 1;
const MAXMEM = 64 * 1024 * 1024;
export const HASH_LEN = 32;

export interface PasswordHash {
  salt: string; // base64
  hash: string; // base64
}

export function hashPassword(password: string): PasswordHash {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, HASH_LEN, { N, r: R, p: P, maxmem: MAXMEM });
  return { salt: salt.toString('base64'), hash: hash.toString('base64') };
}

export function verifyPassword(password: string, saltB64: string, hashB64: string): boolean {
  try {
    const salt = Buffer.from(saltB64, 'base64');
    const expected = Buffer.from(hashB64, 'base64');
    if (expected.length !== HASH_LEN) return false; // a valid hash is always 32 bytes
    const actual = scryptSync(password, salt, HASH_LEN, { N, r: R, p: P, maxmem: MAXMEM });
    return timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}
