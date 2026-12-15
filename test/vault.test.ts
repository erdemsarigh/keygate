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
    vault.add('dev/anthropic', 'sk-ant-123', { envVar: 'ANTHROPIC_API_KEY', description: 'LLM' });
    vault.add('prod/anthropic', 'sk-ant-999', { envVar: 'ANTHROPIC_API_KEY' });
    vault.add('neon', 'neon-secret', { envVar: 'NEON_API_KEY' });
    expect(vault.list().map((s) => s.key).sort()).toEqual(['dev/anthropic', 'neon', 'prod/anthropic']);

    const raw = readFileSync(file, 'utf8');
    expect(raw).not.toContain('sk-ant-123');
    expect(raw).not.toContain('sk-ant-999');
    expect(raw).not.toContain('neon-secret');
  });

  it('keeps distinct groups and derives envVar from the leaf name', () => {
    const vault = Vault.open(file, pass);
    vault.add('dev/anthropic', 'a', {});
    expect(vault.list()[0]).toMatchObject({ key: 'dev/anthropic', group: 'dev', name: 'anthropic', envVar: 'ANTHROPIC' });
    expect(vault.groups()).toEqual(['dev']);
  });

  it('filters by group prefix (treats group as an environment)', () => {
    const vault = Vault.open(file, pass);
    vault.add('dev/a', '1', {});
    vault.add('dev/sub/b', '2', {});
    vault.add('prod/a', '3', {});
    expect(vault.list('dev').map((s) => s.key).sort()).toEqual(['dev/a', 'dev/sub/b']);
    expect(vault.list('prod').map((s) => s.key).sort()).toEqual(['prod/a']);
  });

  it('round-trips values and throws on a wrong passphrase', () => {
    const vault = Vault.open(file, pass);
    vault.add('dev/x', 'super-secret', { envVar: 'X' });
    expect(Vault.open(file, pass).get('dev/x').value).toBe('super-secret');
    expect(() => Vault.open(file, 'nope').get('dev/x')).toThrow();
  });

  it('binds ciphertext to the full path (group swap fails)', () => {
    const vault = Vault.open(file, pass);
    vault.add('dev/k', 'the-value', { envVar: 'K_KEY' });
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    // Rewrite the key as prod/k with the same ciphertext/AAD-bound blob.
    raw.secrets['prod/k'] = raw.secrets['dev/k'];
    delete raw.secrets['dev/k'];
    const file2 = path.join(dir, 'vault2.json');
    require('node:fs').writeFileSync(file2, JSON.stringify(raw));
    expect(() => Vault.open(file2, pass).get('prod/k')).toThrow();
  });

  it('getMeta does not decrypt; get does', () => {
    const vault = Vault.open(file, pass);
    vault.add('k', 'the-value', { envVar: 'K_KEY', description: 'd' });
    expect(Vault.open(file, pass).getMeta('k')).toEqual({ envVar: 'K_KEY', description: 'd' });
  });

  it('removes secrets', () => {
    const vault = Vault.open(file, pass);
    vault.add('a', '1', {});
    vault.add('dev/b', '2', {});
    expect(vault.remove('a')).toBe(true);
    expect(vault.remove('a')).toBe(false);
    expect(vault.list().map((s) => s.key)).toEqual(['dev/b']);
  });

  it('find() resolves a bare name to its groups, and a full path exactly', () => {
    const vault = Vault.open(file, pass);
    vault.add('dev/anthropic', 'a', {});
    vault.add('prod/anthropic', 'b', {});
    vault.add('neon', 'c', {});

    const byName = vault.find('anthropic').map((s) => s.key).sort();
    expect(byName).toEqual(['dev/anthropic', 'prod/anthropic']);

    const exact = vault.find('prod/anthropic').map((s) => s.key);
    expect(exact).toEqual(['prod/anthropic']);

    expect(vault.find('unknown')).toEqual([]);
    expect(vault.find('dev/unknown')).toEqual([]);
  });

  it('rejects malformed paths', () => {
    const vault = Vault.open(file, pass);
    expect(() => vault.add('dev//x', 'v', {})).toThrow();
    expect(() => vault.add('/dev', 'v', {})).toThrow();
    expect(() => vault.add('dev/', 'v', {})).toThrow();
  });
});
