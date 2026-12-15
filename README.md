# keygate

**Human-in-the-loop secret broker for AI agents.** Your API keys live in an
encrypted vault. When an agent needs one, it *does not get the key* — it asks for
approval, you tap **Onayla** on Telegram, and the key is injected into a single
command as an environment variable. The raw value never enters the agent's
context or logs.

- 🔒 AES-256-GCM, master key derived from your passphrase (scrypt) — nothing in plaintext on disk
- 📱 Telegram inline approval (approve / deny), with the full command shown for review
- ⛔ "execute-with-secret", not "give-the-secret": the agent gets output, not the key
- ⏱ Approval timeout, command timeout, audit history of every request

## Nasıl çalışır

```
Agent              keygate (MCP)              Telegram (sen)
  │  execute_with_secret("anthropic", cmd)      │
  ├──────────────────────►                        │
  │                     decrypt YOK — sadece       │
  │                     onay talebi oluştur ──────► 🔐 "anthropic kullanılsın mı?"
  │                                               │
  │                     ◄────── "✅ Onayla" ────────┤
  │                     key'i decrypt et,           │
  │                     cmd'yi env'e enjekte edip   │
  │                     çalıştır                     │
  │  ◄── stdout/exit code (key YOK)                │
```

The agent blocks until you decide. It cannot proceed without your answer, and it
never learns the value.

## Kurulum

### 1. Telegram botu oluştur

1. Telegram'da **@BotFather** ile konuş → `/newbot` → isim + username al.
2. BotFather'ın verdiği **token**'ı kaydet.
3. Botuna `/start` gönder, sonra bir kez daha mesaj at (bot chat id'ni yakalar). Kolay yol: botuna `/help` veya herhangi bir şey gönder.

### 2. Bağımlılıkları kur + derle

```bash
pnpm install
pnpm build
```

### 3. Vault'u oluştur ve secret ekle

```bash
export KEYGATE_PASSPHRASE='güçlü-bir-master-parola'

node dist/index.js init

echo 'sk-ant-....' | node dist/index.js add anthropic --env ANTHROPIC_API_KEY --desc "Claude API"
echo 'neon-secret'  | node dist/index.js add neon --env NEON_API_KEY
node dist/index.js list
```

> Değeri `--stdin` ile geçirmek güvenlidir (komut satırı geçmişine ve `ps`'e
> sızmaz). `--value` yalnızca hızlı test içindir.

### 4. MCP istemcisine bağla

Kullandığın ajanda (Claude Code, Codex, Cursor, …) MCP sunucusunu şu şekilde
kaydet — örnek `~/.claude.json` / `mcp.json`:

```json
{
  "mcpServers": {
    "keygate": {
      "command": "node",
      "args": ["C:/Users/dev/projects/keygate/dist/index.js", "mcp"],
      "env": {
        "KEYGATE_PASSPHRASE": "güçlü-bir-master-parola",
        "TELEGRAM_BOT_TOKEN": "<bot-token>",
        "TELEGRAM_CHAT_ID": "<senin-chat-id>"
      }
    }
  }
}
```

## Gruplar (environment)

Secret'lar `grup/ad` yoluyla ad alanlanır — grup adı **environment** görevi görür:

```bash
echo 'dev-key'  | node dist/index.js add dev/anthropic --env ANTHROPIC_API_KEY --stdin
echo 'prod-key' | node dist/index.js add prod/anthropic --env ANTHROPIC_API_KEY --stdin
node dist/index.js list              # tüm yollar: dev/anthropic, prod/anthropic
node dist/index.js list --group dev  # sadece dev
```

Gruplar hiyerarşiktir: `aws/us-east-1/access_key` gibi iç içe yollar da olur.
Aynı `name` farklı grupta farklı değer taşır; değer **tam yola** AAD ile bağlıdır
(yani `dev/anthropic` şifresi `prod/anthropic` olarak açılamaz).

## MCP araçları

| Araç | Açıklama |
|---|---|
| `list_secrets(group?)` | Secretları listeler (değerleri değil); her secret bir `grup/ad` yoludur, `group` ile filtreleyebilirsin |
| `execute_with_secret` | Bir secret'ı (`name` = yaprak ad `anthropic` **veya** tam yol `dev/anthropic`) bir komutta env olarak kullanır; Telegram onayı bekler ve komut çıktısını döner. Aynı ad birden fazla ortamda varsa onay mesajında **hangi ortamın** anahtarını kullanacağını seçersin |

`execute_with_secret` parametreleri: `name`, `command`, `reason?`, `cwd?`, `timeoutMs?`.

`name` bir yaprak ad (`anthropic`) ise ve birden fazla grupta geçiyorsa
(`dev/anthropic`, `prod/anthropic`, …), Telegram mesajı her ortam için bir buton
gösterir; hangisine basarsan o gruptaki anahtar env'e enjekte edilip komut çalışır.
Tek eşleşmede normal `Onayla / Reddet` gelir.

Ajan `command` içinde env değişkenine erişir — ör. `neonctl projects list`
(`NEON_API_KEY` env'de hazır olur) veya `curl -H "x-api-key: $ANTHROPIC_API_KEY" …`.

## Web arayüzü

Secret'ları CLI'sız, tarayıcıdan yönetmek için:

```bash
export KEYGATE_PASSPHRASE='güçlü-bir-master-parola'
node dist/index.js serve        # → http://127.0.0.1:8790
```

Arayüz koyu temalı, self-contained bir sayfadır (build yok). Secret ekleyip,
listeyip, silebilirsiniz; **değerler asla gösterilmez**. Ayrıca **IP izin
listesini** açıp/kapatabilir ve düzenleyebilirsiniz (loopback her zaman açık).
Port: `KEYGATE_UI_PORT`.

### UI girişi (ayrı kullanıcı adı + şifre)

Master passphrase'ten **bağımsız** bir kullanıcı adı + şifre ile koruyabilirsiniz:

```bash
echo 'ui-sifresi' | node dist/index.js auth set --user admin   # şifreyi --stdin ile
node dist/index.js auth status          # durumu gör
node dist/index.js auth reset           # auth'u kaldır
```

Şifre yalnızca scrypt hash olarak saklanır (asla düz metin). `serve` artık tarayıcıda
giriş ister; doğrulama sonrası `HttpOnly` session cookie verilir (24 saat). Auth
yapılandırılmamışsa giriş istenmez.

## Ortam değişkenleri

| Değişken | Zorunlu | Varsayılan |
|---|---|---|
| `KEYGATE_PASSPHRASE` | evet | — |
| `TELEGRAM_BOT_TOKEN` | evet (MCP) | — |
| `TELEGRAM_CHAT_ID` | evet (MCP) | — |
| `KEYGATE_VAULT_PATH` | hayır | `~/.keygate/vault.json` |
| `KEYGATE_APPROVAL_TIMEOUT_MS` | hayır | `300000` |
| `KEYGATE_COMMAND_TIMEOUT_MS` | hayır | `60000` |
| `KEYGATE_UI_PORT` | hayır | `8790` |
| `KEYGATE_UI_HOST` | hayır | `127.0.0.1` |
| `KEYGATE_SETTINGS_PATH` | hayır | `~/.keygate/settings.json` |

## Güvenlik modeli ve sınırlar

- **Anahtar düz metin asla diskte değil.** Her değer AES-256-GCM ile, fresh nonce
  ve ada bağlı AAD ile şifrelenir. Master key, pasif parolanın `scrypt` (N=2^17,
  r=8) türeviyle yalnızca bellekte tutulur.
- **Ajan ham anahtarı göremez** — yalnızca komut çıktısı döner.
- **Onay mesajı tam komutu gösterir.** "Execute-with-secret" modeli, anahtarın
  çalıştırılan komuta erişebileceği anlamına gelir; kötü niyetli bir ajanın
  komutu anahtarı dışarı sızdıracak şekilde yazmaması **senin incelemenle**
  sağlanır. Onaylamadan önce komutu mutlaka oku.
- **Süreç içi:** ajan MCP istemcisini çalıştıran makine, vault'a ve passphrase'e
  (env'den) erişir. Anahtarları koruyan şey parolanın gücü + onay akışıdır; bu bir
  donanım HSM'si değildir.

## Test

```bash
pnpm test        # crypto, vault, broker, exec — Telegram mock'suz 15 test
```

## Durum & yol haritası

Çalışır durumda; üretim denetimi için önerilen ekler (şimdilik yok):
- Onay isteklerinin yalnızca Telegram'dan (bot token'ı ile) geldiğinin doğrulanması zaten grammY üzerinden yapılıyor
- Secret başına `allowlist` komut şablonları (serbest shell komutu yerine)
- Ajan kimliği doğrulama (hangi ajanın istediği)
- Vault dosyası için izleyici kilidi / çoklu süreç koruması
