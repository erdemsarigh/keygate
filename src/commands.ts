import { readFileSync } from 'node:fs';
import { loadConfig } from './config.js';
import { Vault } from './vault.js';

/** Vault management subcommands (init/add/list/remove). */

function usage(): void {
  process.stdout.write(
    [
      'keygate — human-in-the-loop secret broker for AI agents',
      '',
      'Kullanım:',
      '  keygate init                      Yeni vault oluşturur',
      '  keygate add <ad> --env VAR        Secret ekler (değer --stdin veya --value ile)',
      '  keygate list                      Secretları listeler',
      '  keygate remove <ad>               Secret siler',
      '  keygate serve                     Web arayüzünü açar (vault yönetimi)',
      '  keygate mcp                       MCP sunucusu olarak çalışır',
      '',
      'Ortam değişkenleri:',
      '  KEYGATE_PASSPHRASE   Master parola (zorunlu)',
      '  KEYGATE_VAULT_PATH   Vault dosyası (varsayılan ~/.keygate/vault.json)',
      '  KEYGATE_UI_PORT      Web arayüz portu (varsayılan 8790)',
      '',
    ].join('\n'),
  );
}

function requirePassphrase(): string {
  const p = process.env['KEYGATE_PASSPHRASE'];
  if (!p) {
    process.stderr.write('KEYGATE_PASSPHRASE ortam değişkeni gerekli\n');
    process.exit(2);
  }
  return p;
}

export async function runCommands(args: string[]): Promise<void> {
  const [cmd, ...rest] = args;
  const config = loadConfig();

  switch (cmd) {
    case 'init': {
      Vault.open(config.vaultPath, requirePassphrase());
      process.stdout.write(`Vault oluşturuldu: ${config.vaultPath}\n`);
      return;
    }

    case 'add': {
      const [name, ...flags] = rest;
      if (!name) {
        usage();
        process.exit(2);
      }
      const opts = parseFlags(flags);
      const vault = Vault.open(config.vaultPath, requirePassphrase());
      const value = opts['value'] ?? (opts['stdin'] ? readFileSync(0, 'utf8').trim() : undefined);
      if (value === undefined) {
        process.stderr.write('Değer için --stdin (önerilen) veya --value kullanın\n');
        process.exit(2);
      }
      const envVar = opts['env'] ?? name.toUpperCase();
      vault.add(name, value, { envVar, description: opts['desc'] });
      process.stdout.write(`Eklendi: ${name} (env: ${envVar})\n`);
      return;
    }

    case 'list': {
      const vault = Vault.open(config.vaultPath, requirePassphrase());
      const rows = vault.list();
      if (!rows.length) {
        process.stdout.write('Secret yok.\n');
        return;
      }
      for (const r of rows) process.stdout.write(`${r.name}\t${r.envVar}\t${r.description ?? ''}\n`);
      return;
    }

    case 'remove': {
      const [name] = rest;
      if (!name) {
        usage();
        process.exit(2);
      }
      const vault = Vault.open(config.vaultPath, requirePassphrase());
      process.stdout.write(vault.remove(name) ? `Silindi: ${name}\n` : `Bulunamadı: ${name}\n`);
      return;
    }

    default:
      usage();
      process.exit(cmd === undefined ? 1 : 2);
  }
}

function parseFlags(flags: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < flags.length; i++) {
    const f = flags[i]!;
    if (f === '--stdin') out['stdin'] = '1';
    else if (f.startsWith('--')) {
      const key = f.slice(2);
      const val = flags[i + 1] && !flags[i + 1]!.startsWith('--') ? flags[++i]! : '';
      out[key] = val;
    }
  }
  return out;
}
