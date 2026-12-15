import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Non-secret settings (the IP allowlist). Kept in a plaintext JSON file separate
 * from the secret vault, so it can be toggled/edited from the UI without touching
 * secrets. Editing this file by hand is also the lockout escape hatch.
 */

export interface Allowlist {
  enabled: boolean;
  ips: string[];
}

export interface Settings {
  allowlist: Allowlist;
}

const DEFAULTS: Settings = { allowlist: { enabled: false, ips: [] } };

export class SettingsStore {
  constructor(private readonly filePath: string) {}

  load(): Settings {
    if (!existsSync(this.filePath)) return { ...DEFAULTS, allowlist: { ...DEFAULTS.allowlist } };
    try {
      const raw = JSON.parse(readFileSync(this.filePath, 'utf8')) as Partial<Settings>;
      return {
        allowlist: {
          enabled: raw.allowlist?.enabled ?? false,
          ips: Array.isArray(raw.allowlist?.ips) ? raw.allowlist.ips.filter((x) => typeof x === 'string') : [],
        },
      };
    } catch {
      return { ...DEFAULTS, allowlist: { ...DEFAULTS.allowlist } };
    }
  }

  save(settings: Settings): void {
    mkdirSync(path.dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(settings, null, 2), { mode: 0o600 });
  }
}
