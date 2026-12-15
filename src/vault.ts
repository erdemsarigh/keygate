import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { decrypt, deriveKey, encrypt, KDF_DEFAULTS, newSalt, type KdfParams } from './crypto.js';

/**
 * The encrypted vault: a single JSON file. `key` is the derived master key held in
 * memory only; nothing here ever writes a plaintext secret to disk.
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
  secrets: Record<string, SecretRecord>;
}

export interface SecretSummary {
  name: string;
  envVar: string;
  description: string | null;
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

  list(): SecretSummary[] {
    return Object.entries(this.data.secrets).map(([name, s]) => ({
      name,
      envVar: s.envVar,
      description: s.description ?? null,
    }));
  }

  has(name: string): boolean {
    return name in this.data.secrets;
  }

  /** Returns metadata (name/description) without decrypting the value. */
  getMeta(name: string): { envVar: string; description: string | null } {
    const rec = this.data.secrets[name];
    if (!rec) throw new Error(`Bilinmeyen secret: ${name}`);
    return { envVar: rec.envVar, description: rec.description ?? null };
  }

  /** Decrypts one secret. Callers must discard the result immediately after use. */
  get(name: string): { envVar: string; value: string } {
    const rec = this.data.secrets[name];
    if (!rec) throw new Error(`Bilinmeyen secret: ${name}`);
    const value = decrypt(this.key, { iv: rec.iv, tag: rec.tag, ciphertext: rec.ciphertext }, name);
    return { envVar: rec.envVar, value };
  }

  add(name: string, value: string, opts: { envVar: string; description?: string }): void {
    if (!/^[a-z0-9][a-z0-9._-]*$/i.test(name)) throw new Error(`Geçersiz secret adı: ${name}`);
    if (!value) throw new Error('Değer boş olamaz');
    const blob = encrypt(this.key, value, name);
    this.data.secrets[name] = {
      envVar: opts.envVar || name.toUpperCase(),
      description: opts.description,
      ...blob,
    };
    this.persist();
  }

  remove(name: string): boolean {
    if (!(name in this.data.secrets)) return false;
    delete this.data.secrets[name];
    this.persist();
    return true;
  }
}
