import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import type { Broker } from './broker.js';
import type { Config } from './config.js';
import { runCommand } from './exec.js';
import type { Notifier } from './telegram.js';
import type { Vault } from './vault.js';

/**
 * Registers the two MCP tools and serves them over stdio. The secret's value is
 * decrypted only after the human approves, injected as an env var for a single
 * command execution, and never returned to (or shown to) the agent.
 */
export async function serveMcp(vault: Vault, broker: Broker, notifier: Notifier, config: Config): Promise<void> {
  const server = new McpServer(
    { name: 'keygate', version: '0.1.0' },
    { instructions: 'Secret broker: request human-approved execution with a secret, never the raw value.' },
  );

  server.registerTool(
    'list_secrets',
    {
      description: 'Kullanılabilen secretları (değerleri değil) listeler. Her secret bir `grup/ad` yoludur; `group` vererek bir gruptakileri filtreleyebilirsin.',
      inputSchema: {
        group: z.string().optional().describe('İsteğe bağlı grup filtresi (ör. "dev")'),
      },
    },
    async (args) => {
      const rows = vault.list(args.group);
      return { content: [{ type: 'text' as const, text: JSON.stringify({ secrets: rows }, null, 2) }] };
    },
  );

  server.registerTool(
    'execute_with_secret',
    {
      description:
        'Bir secret kullanarak bir komut çalıştırır. `name` tam secret yoludur (ör. "dev/anthropic"); secret env\'e enjekte edilir ve değeri size asla gösterilmez. Bir insanın Telegram üzerinden onayı gerekir; onay gelene kadar bloklar.',
      inputSchema: {
        name: z.string().min(1).describe('Tam secret yolu (ör. "dev/anthropic"); list_secrets ile görünür'),
        command: z.string().min(1).describe('Çalıştırılacak kabuk komutu; secret env değişkeni olarak erişilebilir'),
        reason: z.string().optional().describe('Neden gerekli olduğu (onay mesajında görünür)'),
        cwd: z.string().optional().describe('Çalışma dizini'),
        timeoutMs: z.number().int().positive().optional().describe('Komut zaman aşımı (ms), üst sınır ile kırpılır'),
      },
    },
    async (args) => {
      const name = args.name;
      if (!vault.has(name)) {
        return { content: [{ type: 'text' as const, text: JSON.stringify({ ok: false, error: `Bilinmeyen secret: ${name}` }) }], isError: true };
      }

      const { envVar } = vault.getMeta(name); // metadata only — the value is still encrypted

      const { outcome } = broker.request(name, envVar, args.command, args.reason);
      const decision = await outcome;

      if (!decision.approved) {
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify({ ok: false, approved: false, status: decision.status, message: statusMessage(decision.status) }),
            },
          ],
        };
      }

      const { value } = vault.get(name); // decrypt only now that the human approved
      const timeoutMs = Math.min(args.timeoutMs ?? config.commandTimeoutMs, config.commandTimeoutMs);

      try {
        const result = await runCommand({
          envVar,
          secretValue: value,
          command: args.command,
          cwd: args.cwd,
          timeoutMs,
        });
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify({ ok: true, approved: true, exitCode: result.exitCode, stdout: result.stdout, stderr: result.stderr, timedOut: result.timedOut }),
            },
          ],
        };
      } finally {
        // `value` is a JS string; it will be garbage-collected. We never log or return it.
      }
    },
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
  await notifier.start();
}

function statusMessage(status: 'denied' | 'timed_out'): string {
  switch (status) {
    case 'denied':
      return 'İnsan tarafından reddedildi';
    case 'timed_out':
      return 'Onay zaman aşımına uğradı';
  }
}
