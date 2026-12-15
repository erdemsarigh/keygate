import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { decrypt, deriveKey, encrypt, KDF_DEFAULTS, newSalt, type KdfParams } from './crypto.js';

/**
 * The encrypted vault: a single JSON file. Secrets are namespaced by a hierarchical
 * group path, so `dev/anthropic` and `prod/anthropic` are distinct secrets — the
 * group name plays the role of an environment. `key` is the derived master key, held
 * in memory only; nothing here ever writes a plaintext secret to disk.
 */

interface SecretRecord {
  envVar: string;
  description?: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

interface VaultFile {
  version: 1;
  kdf: KdfParams;
  /** Flat map: full key (`group/name`, group may be empty) -> record. */
  secrets: Record<string, SecretRecord>;
}

export interface SecretSummary {
  /** Full path, e.g. `dev/anthropic`. */
  key: string;
  /** Group part (`dev`) or '' for root. */
  group: string;
  /** Leaf name (`anthropic`). */
  name: string;
  envVar: string;
  description: string | null;
}

/** Each path segment is a valid identifier; `/` separates groups. */
const KEY_RE = /^[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)*$/i;

function splitKey(key: string): { group: string; name: string } {
  const i = key.lastIndexOf('/');
  return i === -1 ? { group: '', name: key } : { group: key.slice(0, i), name: key.slice(i + 1) };
}

export class Vault {
  private readonly data: VaultFile;

  private constructor(
    private readonly filePath: string,
    private readonly key: Buffer,
    data: VaultFile,
  ) {
    this.data = data;
  }

  /** Opens (creating if needed) and unlocks the vault with the master passphrase. */
  static open(filePath: string, passphrase: string): Vault {
    let data: VaultFile;
    if (existsSync(filePath)) {
      data = JSON.parse(readFileSync(filePath, 'utf8')) as VaultFile;
      if (data.version !== 1) throw new Error(`Desteklenmeyen vault sürümü: ${data.version}`);
    } else {
      data = { version: 1, kdf: { algo: 'scrypt', salt: newSalt(), ...KDF_DEFAULTS }, secrets: {} };
      mkdirSync(path.dirname(filePath), { recursive: true });
    }
    const key = deriveKey(passphrase, data.kdf);
    return new Vault(filePath, key, data);
  }

  private persist(): void {
    writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), { mode: 0o600 });
  }

  /** Lists secrets, optionally filtered to a group prefix. Never exposes values. */
  list(groupPrefix?: string): SecretSummary[] {
    const entries = Object.entries(this.data.secrets).map(([key, s]) => {
      const { group, name } = splitKey(key);
      return { key, group, name, envVar: s.envVar, description: s.description ?? null };
    });
    const filtered = groupPrefix
      ? entries.filter((e) => e.group === groupPrefix || e.group.startsWith(`${groupPrefix}/`))
      : entries;
    return filtered.sort((a, b) => a.key.localeCompare(b.key));
  }

  /** Distinct group paths (for a UI picker/tree), sorted. */
  groups(): string[] {
    const set = new Set<string>();
    for (const key of Object.keys(this.data.secrets)) set.add(splitKey(key).group);
    return [...set].sort();
  }

  has(key: string): boolean {
    return key in this.data.secrets;
  }

  /**
   * Resolves a requested secret name to candidate keys. A name with `/` is an
   * exact full-path match (0 or 1 result); a bare name matches every group whose
   * leaf name equals it (e.g. `anthropic` → `dev/anthropic`, `prod/anthropic`).
   */
  find(name: string): SecretSummary[] {
    if (name.includes('/')) {
      const rec = this.data.secrets[name];
      if (!rec) return [];
      const { group, name: leaf } = splitKey(name);
      return [{ key: name, group, name: leaf, envVar: rec.envVar, description: rec.description ?? null }];
    }
    return this.list().filter((s) => s.name === name);
  }

  /** Metadata only — does not decrypt the value. */
  getMeta(key: string): { envVar: string; description: string | null } {
    const rec = this.data.secrets[key];
    if (!rec) throw new Error(`Bilinmeyen secret: ${key}`);
    return { envVar: rec.envVar, description: rec.description ?? null };
  }

  /** Decrypts one secret. Callers must discard the result immediately after use. */
  get(key: string): { envVar: string; value: string } {
    const rec = this.data.secrets[key];
    if (!rec) throw new Error(`Bilinmeyen secret: ${key}`);
    const value = decrypt(this.key, { iv: rec.iv, tag: rec.tag, ciphertext: rec.ciphertext }, key);
    return { envVar: rec.envVar, value };
  }

  /** Adds/replaces a secret at `key` (`group/name`), AAD-bound to the full path. */
  add(key: string, value: string, opts: { envVar?: string; description?: string }): void {
    if (!KEY_RE.test(key)) throw new Error(`Geçersiz secret yolu: ${key}`);
    if (!value) throw new Error('Değer boş olamaz');
    const { name } = splitKey(key);
    const blob = encrypt(this.key, value, key);
    this.data.secrets[key] = {
      envVar: opts.envVar || name.toUpperCase(),
      description: opts.description,
      ...blob,
    };
    this.persist();
  }

  remove(key: string): boolean {
    if (!(key in this.data.secrets)) return false;
    delete this.data.secrets[key];
    this.persist();
    return true;
  }
}
