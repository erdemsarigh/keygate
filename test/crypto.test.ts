import { describe, expect, it } from 'vitest';
import { decrypt, deriveKey, encrypt, KDF_DEFAULTS, newSalt } from '../src/crypto.js';

describe('crypto', () => {
  const params = { algo: 'scrypt' as const, salt: newSalt(), ...KDF_DEFAULTS };

  it('round-trips encrypt/decrypt', () => {
    const key = deriveKey('correct horse battery staple', params);
    const blob = encrypt(key, 'sk-ant-secret-123', 'anthropic');
    expect(decrypt(key, blob, 'anthropic')).toBe('sk-ant-secret-123');
  });

  it('binds ciphertext to its AAD name', () => {
    const key = deriveKey('pass', params);
    const blob = encrypt(key, 'value', 'anthropic');
    expect(() => decrypt(key, blob, 'neon')).toThrow();
  });

  it('rejects the wrong passphrase', () => {
    const keyA = deriveKey('right', params);
    const keyB = deriveKey('wrong', params);
    const blob = encrypt(keyA, 'secret', 'x');
    expect(() => decrypt(keyB, blob, 'x')).toThrow();
  });

  it('produces distinct ciphertext for the same plaintext (fresh nonce)', () => {
    const key = deriveKey('pass', params);
    const a = encrypt(key, 'same', 'x');
    const b = encrypt(key, 'same', 'x');
    expect(a.ciphertext).not.toBe(b.ciphertext);
    expect(a.iv).not.toBe(b.iv);
  });
});
