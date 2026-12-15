import { Bot, InlineKeyboard } from 'grammy';
import type { ApprovalRequest, Broker } from './broker.js';

/** A channel that delivers approval requests and lets a human answer them. */
export interface Notifier {
  notify(req: ApprovalRequest): Promise<void>;
  start(): Promise<void>;
  stop(): Promise<void>;
}

export class TelegramNotifier implements Notifier {
  private readonly bot: Bot;

  constructor(
    private readonly opts: { botToken: string; chatId: string },
    private readonly broker: Broker,
  ) {
    this.bot = new Bot(opts.botToken);
  }

  async start(): Promise<void> {
    // `/start` echoes the chat id so the user can set TELEGRAM_CHAT_ID.
    this.bot.command('start', async (ctx) => {
      await ctx.reply(`KeyGate onay botu hazır.\nChat ID: \`${ctx.chat.id}\``, { parse_mode: 'MarkdownV2' });
    });

    this.bot.callbackQuery(/^(approve|deny):(.+)$/, async (ctx) => {
      const [, action, id] = ctx.match!;
      const approved = action === 'approve' ? this.broker.approve(id!) : this.broker.deny(id!);
      if (approved) {
        await ctx.answerCallbackQuery({ text: action === 'approve' ? '✅ Onaylandı' : '❌ Reddedildi' });
        try {
          await ctx.editMessageReplyMarkup({ reply_markup: undefined });
        } catch {
          /* message may already be edited/removed */
        }
      } else {
        await ctx.answerCallbackQuery({ text: 'Bu istek artık geçerli değil', show_alert: true });
      }
    });

    // Fire long-polling without awaiting (it keeps the process alive on its own).
    void this.bot.start({
      onStart: () => console.error('[keygate] Telegram long-polling başladı'),
    });
  }

  async stop(): Promise<void> {
    try {
      await this.bot.stop();
    } catch {
      /* already stopped */
    }
  }

  async notify(req: ApprovalRequest): Promise<void> {
    const keyboard = new InlineKeyboard()
      .text('✅ Onayla', `approve:${req.id}`)
      .text('❌ Reddet', `deny:${req.id}`);

    const text = [
      '🔐 <b>KeyGate — secret erişim talebi</b>',
      '',
      `Anahtar: <b>${req.secretName}</b> (env: <code>${req.envVar}</code>)`,
      '',
      'Çalıştırılacak komut:',
      `<pre>${req.command}</pre>`,
      req.reason ? `\nSebep: ${req.reason}` : '',
      '',
      '<i>Onaylarsanız komut, anahtar env\'e enjekte edilerek çalışır; anahtar ajana gösterilmez.</i>',
    ]
      .filter((l) => l !== '')
      .join('\n');

    await this.bot.api.sendMessage(this.opts.chatId, text, { parse_mode: 'HTML', reply_markup: keyboard });
  }
}
