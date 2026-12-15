import { Broker, type ApprovalRequest } from './broker.js';
import { loadConfig, type Config } from './config.js';
import { serveMcp } from './mcp.js';
import { SettingsStore } from './settings.js';
import { TelegramNotifier } from './telegram.js';
import { Vault } from './vault.js';
import { serveWeb } from './web.js';

/** Vault + approval runtime shared by the server entrypoints. */
interface Runtime {
  vault: Vault;
  broker: Broker;
  notifier: TelegramNotifier;
}

function requirePassphrase(config: Config): string {
  if (!config.passphrase) {
    process.stderr.write('KEYGATE_PASSPHRASE ortam değişkeni gerekli\n');
    process.exit(2);
  }
  return config.passphrase;
}

function createRuntime(config: Config): Runtime {
  const passphrase = requirePassphrase(config);
  if (!config.telegramBotToken || !config.telegramChatId) {
    process.stderr.write('TELEGRAM_BOT_TOKEN ve TELEGRAM_CHAT_ID ortam değişkenleri gerekli\n');
    process.exit(2);
  }

  const vault = Vault.open(config.vaultPath, passphrase);

  // Broker and notifier are mutually dependent; bridge via a mutable reference.
  let notify: (req: ApprovalRequest) => void = () => {};
  const broker = new Broker({ timeoutMs: config.approvalTimeoutMs, notify: (req) => notify(req) });
  const notifier = new TelegramNotifier(
    { botToken: config.telegramBotToken, chatId: config.telegramChatId },
    broker,
  );
  notify = (req) => void notifier.notify(req).catch((e) => console.error('[keygate] notify failed', e));

  return { vault, broker, notifier };
}

/** `keygate mcp`: MCP server (stdio) + Telegram approval bot in one process. */
export async function startServer(): Promise<void> {
  const config = loadConfig();
  const { vault, broker, notifier } = createRuntime(config);
  await serveMcp(vault, broker, notifier, config);
}

/** `keygate serve`: local web UI + JSON API for vault management. */
export async function startUi(): Promise<void> {
  const config = loadConfig();
  const passphrase = requirePassphrase(config);
  const vault = Vault.open(config.vaultPath, passphrase);
  const settings = new SettingsStore(config.settingsPath);
  await serveWeb(vault, settings, config);
  console.error(`[keygate] UI açık — tarayıcıda aç: http://${config.uiHost}:${config.uiPort}`);
}
