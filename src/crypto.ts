import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';

/**
 * Key derivation and authenticated encryption for the vault.
 * - Master key K = scrypt(passphrase, salt) — memory-hard, no native dep.
 * - Each secret value is AES-256-GCM with a fresh 12-byte nonce, AAD bound to
 *   the secret name so ciphertexts cannot be swapped between entries.
 */

export interface KdfParams {
  algo: 'scrypt';
  /** base64 salt */
  salt: string;
  N: number;
  r: number;
  p: number;
}

/** scrypt cost parameters (memory-hard, one-time cost at vault unlock). */
export const KDF_DEFAULTS = { N: 131072, r: 8, p: 1 } as const;

/** scrypt needs > 128·N·r bytes; cap it so the memory-hard cost is allowed. */
const MAXMEM = 256 * 1024 * 1024;

export function newSalt(): string {
  return randomBytes(16).toString('base64');
}

export function deriveKey(passphrase: string, params: KdfParams): Buffer {
  if (passphrase.length === 0) throw new Error('Parola boş olamaz');
  return scryptSync(passphrase, Buffer.from(params.salt, 'base64'), 32, {
    N: params.N,
    r: params.r,
    p: params.p,
    maxmem: MAXMEM,
  });
}

export interface EncryptedBlob {
  iv: string;
  tag: string;
  ciphertext: string;
}

export function encrypt(key: Buffer, plaintext: string, aad: string): EncryptedBlob {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return {
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    ciphertext: ct.toString('base64'),
  };
}

export function decrypt(key: Buffer, blob: EncryptedBlob, aad: string): string {
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(blob.iv, 'base64'));
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(Buffer.from(blob.tag, 'base64'));
  const pt = Buffer.concat([decipher.update(Buffer.from(blob.ciphertext, 'base64')), decipher.final()]);
  return pt.toString('utf8');
}
