import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/auth.js';

describe('auth (UI password hashing)', () => {
  it('verify returns true for the correct password', () => {
    const { salt, hash } = hashPassword('correct horse battery');
    expect(verifyPassword('correct horse battery', salt, hash)).toBe(true);
  });

  it('verify returns false for a wrong password', () => {
    const { salt, hash } = hashPassword('supersecret');
    expect(verifyPassword('wrong', salt, hash)).toBe(false);
  });

  it('two hashes of the same password differ (random salt)', () => {
    const a = hashPassword('same');
    const b = hashPassword('same');
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
    expect(verifyPassword('same', b.salt, b.hash)).toBe(true);
  });

  it('hash does not contain the plaintext', () => {
    const { salt, hash } = hashPassword('hunter2');
    expect(salt).not.toContain('hunter2');
    expect(hash).not.toContain('hunter2');
  });

  it('verify is safe against malformed/empty hashes (returns false)', () => {
    expect(verifyPassword('x', '!!!not-base64!!!', '!!!')).toBe(false);
    const { salt } = hashPassword('real-password');
    expect(verifyPassword('real-password', salt, '')).toBe(false);
  });
});
