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

    // Select a candidate environment (approves that key).
    this.bot.callbackQuery(/^sel:(.+?):(\d+)$/, async (ctx) => {
      const [, id, idxStr] = ctx.match!;
      const idx = Number(idxStr);
      const req = this.broker.get(id!);
      if (!req) {
        await ctx.answerCallbackQuery({ text: 'Bu istek artık geçerli değil', show_alert: true });
        return;
      }
      const candidate = req.candidates[idx];
      if (!candidate) {
        await ctx.answerCallbackQuery({ text: 'Geçersiz seçim', show_alert: true });
        return;
      }
      if (this.broker.approve(id!, candidate.key)) {
        await ctx.answerCallbackQuery({ text: `✅ ${candidate.key} onaylandı` });
        try {
          await ctx.editMessageReplyMarkup({ reply_markup: undefined });
        } catch {
          /* message may already be edited/removed */
        }
      } else {
        await ctx.answerCallbackQuery({ text: 'Bu istek artık geçerli değil', show_alert: true });
      }
    });

    this.bot.callbackQuery(/^deny:(.+)$/, async (ctx) => {
      const [, id] = ctx.match!;
      if (this.broker.deny(id!)) {
        await ctx.answerCallbackQuery({ text: '❌ Reddedildi' });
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
    const keyboard = new InlineKeyboard();
    if (req.candidates.length === 1) {
      keyboard.text('✅ Onayla', `sel:${req.id}:0`);
    } else {
      req.candidates.forEach((c, i) => {
        keyboard.text(c.group || c.name, `sel:${req.id}:${i}`).row();
      });
    }
    keyboard.text('❌ Reddet', `deny:${req.id}`);

    const multi = req.candidates.length > 1;
    const lines = [
      '🔐 <b>KeyGate — secret erişim talebi</b>',
      '',
      `Anahtar: <b>${req.secretName}</b>`,
      multi
        ? `Ortamlar: <b>${req.candidates.map((c) => c.group || 'kök').join(', ')}</b>`
        : `Env: <code>${req.candidates[0]!.envVar}</code>`,
      '',
      'Çalıştırılacak komut:',
      `<pre>${req.command}</pre>`,
    ];
    if (req.reason) lines.push(`Sebep: ${req.reason}`);
    lines.push(
      '',
      multi
        ? `<i>Hangi ortamın anahtarını kullanacağınızı seçin; seçilen anahtar env'e enjekte edilip komut çalışır (ajana gösterilmez).</i>`
        : `<i>Onaylarsanız komut, anahtar env'e enjekte edilerek çalışır; anahtar ajana gösterilmez.</i>`,
    );

    await this.bot.api.sendMessage(this.opts.chatId, lines.join('\n'), {
      parse_mode: 'HTML',
      reply_markup: keyboard,
    });
  }
}
