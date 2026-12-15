import { Broker, type ApprovalRequest } from './broker.js';
import { loadConfig } from './config.js';
import { serveMcp } from './mcp.js';
import { TelegramNotifier } from './telegram.js';
import { Vault } from './vault.js';

/**
 * Starts the MCP server (stdio) together with the Telegram approval bot
 * (long-polling) in a single process.
 */
export async function startServer(): Promise<void> {
  const config = loadConfig();

  if (!config.passphrase) {
    process.stderr.write('KEYGATE_PASSPHRASE ortam değişkeni gerekli (MCP modu stdio üzerinden parola soramaz)\n');
    process.exit(2);
  }
  if (!config.telegramBotToken || !config.telegramChatId) {
    process.stderr.write('TELEGRAM_BOT_TOKEN ve TELEGRAM_CHAT_ID ortam değişkenleri gerekli\n');
    process.exit(2);
  }

  const vault = Vault.open(config.vaultPath, config.passphrase);

  // Broker and notifier are mutually dependent (the broker notifies on request,
  // the notifier calls back to approve/deny); bridge them via a mutable reference.
  let notify: (req: ApprovalRequest) => void = () => {};
  const broker = new Broker({ timeoutMs: config.approvalTimeoutMs, notify: (req) => notify(req) });
  const notifier = new TelegramNotifier(
    { botToken: config.telegramBotToken, chatId: config.telegramChatId },
    broker,
  );
  notify = (req) => void notifier.notify(req).catch((e) => console.error('[keygate] notify failed', e));

  await serveMcp(vault, broker, notifier, config);
}
