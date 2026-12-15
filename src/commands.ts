import { readFileSync } from 'node:fs';
import { hashPassword } from './auth.js';
import { loadConfig } from './config.js';
import { SettingsStore } from './settings.js';
import { Vault } from './vault.js';

/** Vault management subcommands (init/add/list/remove). Keys are `group/name` paths. */

function usage(): void {
  process.stdout.write(
    [
      'keygate — human-in-the-loop secret broker for AI agents',
      '',
      'Kullanım:',
      '  keygate init                      Yeni vault oluşturur',
      '  keygate add <grup/ad> --env VAR   Secret ekler (değer --stdin veya --value ile)',
      '  keygate list [--group G]          Secretları listeler',
      '  keygate remove <grup/ad>          Secret siler',
      '  keygate auth set --user U         UI login şifresi belirler (şifre --stdin/--value)',
      '  keygate auth status              UI auth durumunu gösterir',
      '  keygate auth reset               UI auth\'u temizler',
      '  keygate serve                     Web arayüzünü açar (vault yönetimi)',
      '  keygate mcp                       MCP sunucusu olarak çalışır',
      '',
      'Grup hiyerarşisi: `dev/anthropic` ve `prod/anthropic` ayrı secretlardır;',
      'grup adı environment görevi görür (dev/staging/prod gibi).',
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
      const [key, ...flags] = rest;
      if (!key) {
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
      const envVar = opts['env'] ?? (key.includes('/') ? key.slice(key.lastIndexOf('/') + 1) : key).toUpperCase();
      vault.add(key, value, { envVar, description: opts['desc'] });
      process.stdout.write(`Eklendi: ${key} (env: ${envVar})\n`);
      return;
    }

    case 'list': {
      const opts = parseFlags(rest);
      const vault = Vault.open(config.vaultPath, requirePassphrase());
      const rows = vault.list(opts['group']);
      if (!rows.length) {
        process.stdout.write(opts['group'] ? `'${opts['group']}' grubunda secret yok.\n` : 'Secret yok.\n');
        return;
      }
      for (const r of rows) process.stdout.write(`${r.key}\t${r.envVar}\t${r.description ?? ''}\n`);
      return;
    }

    case 'remove': {
      const [key] = rest;
      if (!key) {
        usage();
        process.exit(2);
      }
      const vault = Vault.open(config.vaultPath, requirePassphrase());
      process.stdout.write(vault.remove(key) ? `Silindi: ${key}\n` : `Bulunamadı: ${key}\n`);
      return;
    }

    case 'auth': {
      const [sub, ...flags] = rest;
      const opts = parseFlags(flags);
      const store = new SettingsStore(config.settingsPath);
      const s = store.load();
      if (sub === 'set') {
        const username = opts['user'];
        if (!username) {
          process.stderr.write('Kullanıcı adı için --user gerekli\n');
          process.exit(2);
        }
        const password = opts['value'] ?? (opts['stdin'] ? readFileSync(0, 'utf8').trim() : undefined);
        if (password === undefined) {
          process.stderr.write('Şifre için --stdin (önerilen) veya --value kullanın\n');
          process.exit(2);
        }
        const { salt, hash } = hashPassword(password);
        s.auth = { username, salt, hash };
        store.save(s);
        process.stdout.write(`UI auth ayarlandı: ${username}\n`);
        return;
      }
      if (sub === 'reset') {
        s.auth = {};
        store.save(s);
        process.stdout.write('UI auth sıfırlandı\n');
        return;
      }
      if (sub === 'status') {
        process.stdout.write(s.auth.username ? `UI auth aktif: ${s.auth.username}\n` : 'UI auth yapılandırılmamış\n');
        return;
      }
      usage();
      process.exit(2);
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
