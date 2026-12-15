import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Non-secret settings (the IP allowlist + the UI auth hash). Kept in a plaintext
 * JSON file separate from the secret vault, so they can be toggled/edited without
 * touching secrets. The auth password is stored only as a scrypt hash, never in
 * plaintext. Editing this file by hand is also the allowlist lockout escape hatch.
 */

export interface Allowlist {
  enabled: boolean;
  ips: string[];
}

export interface AuthConfig {
  username?: string;
  salt?: string; // base64
  hash?: string; // base64
}

export interface Settings {
  allowlist: Allowlist;
  auth: AuthConfig;
}

const DEFAULTS: Settings = { allowlist: { enabled: false, ips: [] }, auth: {} };

export class SettingsStore {
  constructor(private readonly filePath: string) {}

  load(): Settings {
    if (!existsSync(this.filePath)) return this.clone(DEFAULTS);
    try {
      const raw = JSON.parse(readFileSync(this.filePath, 'utf8')) as Partial<Settings>;
      return {
        allowlist: {
          enabled: raw.allowlist?.enabled ?? false,
          ips: Array.isArray(raw.allowlist?.ips) ? raw.allowlist.ips.filter((x) => typeof x === 'string') : [],
        },
        auth: {
          username: typeof raw.auth?.username === 'string' ? raw.auth.username : undefined,
          salt: typeof raw.auth?.salt === 'string' ? raw.auth.salt : undefined,
          hash: typeof raw.auth?.hash === 'string' ? raw.auth.hash : undefined,
        },
      };
    } catch {
      return this.clone(DEFAULTS);
    }
  }

  save(settings: Settings): void {
    mkdirSync(path.dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(settings, null, 2), { mode: 0o600 });
  }

  private clone(s: Settings): Settings {
    return { allowlist: { ...s.allowlist }, auth: { ...s.auth } };
  }
}
