import { rmSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Vault } from '../src/vault.js';

describe('vault', () => {
  let dir: string;
  let file: string;
  const pass = 'master-phrase';

  beforeEach(() => {
    dir = path.join(os.tmpdir(), `keygate-test-${Math.random().toString(36).slice(2)}`);
    file = path.join(dir, 'vault.json');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('adds and lists secrets without leaking values', () => {
    const vault = Vault.open(file, pass);
    vault.add('anthropic', 'sk-ant-123', { envVar: 'ANTHROPIC_API_KEY', description: 'LLM' });
    vault.add('neon', 'neon-secret', { envVar: 'NEON_API_KEY' });
    expect(vault.list().map((s) => s.name).sort()).toEqual(['anthropic', 'neon']);

    // Raw file content must not contain the plaintext values.
    const raw = readFileSync(file, 'utf8');
    expect(raw).not.toContain('sk-ant-123');
    expect(raw).not.toContain('neon-secret');
  });

  it('round-trips values and throws on a wrong passphrase', () => {
    const vault = Vault.open(file, pass);
    vault.add('x', 'super-secret', { envVar: 'X' });
    expect(Vault.open(file, pass).get('x').value).toBe('super-secret');
    expect(() => Vault.open(file, 'nope').get('x')).toThrow();
  });

  it('getMeta does not decrypt; get does', () => {
    const vault = Vault.open(file, pass);
    vault.add('k', 'the-value', { envVar: 'K_KEY', description: 'd' });
    expect(Vault.open(file, pass).getMeta('k')).toEqual({ envVar: 'K_KEY', description: 'd' });
  });

  it('removes secrets', () => {
    const vault = Vault.open(file, pass);
    vault.add('a', '1', { envVar: 'A' });
    vault.add('b', '2', { envVar: 'B' });
    expect(vault.remove('a')).toBe(true);
    expect(vault.remove('a')).toBe(false);
    expect(vault.list().map((s) => s.name)).toEqual(['b']);
  });
});
