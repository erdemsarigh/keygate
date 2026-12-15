import { homedir } from 'node:os';
import path from 'node:path';

/** Runtime configuration, read from environment variables (never from code). */

export interface Config {
  /** Absolute path to the encrypted vault file. */
  vaultPath: string;
  /** Master passphrase (required in MCP mode, since stdio can't prompt). */
  passphrase?: string;
  telegramBotToken?: string;
  telegramChatId?: string;
  /** How long an approval request stays open before auto-denying. */
  approvalTimeoutMs: number;
  /** Hard cap on command execution time. */
  commandTimeoutMs: number;
  /** HTTP listen host for the web UI (`keygate serve`). Loopback only. */
  uiHost: string;
  /** HTTP listen port for the web UI. */
  uiPort: number;
  /** Path to the non-secret settings file (IP allowlist). */
  settingsPath: string;
}

const int = (v: string | undefined, fallback: number, max: number): number => {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(n, max);
};

export function loadConfig(): Config {
  return {
    vaultPath: process.env['KEYGATE_VAULT_PATH'] ?? path.join(homedir(), '.keygate', 'vault.json'),
    passphrase: process.env['KEYGATE_PASSPHRASE'],
    telegramBotToken: process.env['TELEGRAM_BOT_TOKEN'],
    telegramChatId: process.env['TELEGRAM_CHAT_ID'],
    approvalTimeoutMs: int(process.env['KEYGATE_APPROVAL_TIMEOUT_MS'], 5 * 60_000, 30 * 60_000),
    commandTimeoutMs: int(process.env['KEYGATE_COMMAND_TIMEOUT_MS'], 60_000, 5 * 60_000),
    uiHost: process.env['KEYGATE_UI_HOST'] ?? '127.0.0.1',
    uiPort: int(process.env['KEYGATE_UI_PORT'], 8790, 65535),
    settingsPath: process.env['KEYGATE_SETTINGS_PATH'] ?? path.join(homedir(), '.keygate', 'settings.json'),
  };
}
