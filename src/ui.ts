/**
 * Self-contained web UI served by `keygate serve`. Vanilla HTML/CSS/JS, no build
 * step. Secrets are `group/name` paths; the UI shows the hierarchy and a group
 * filter. Never displays secret values.
 */
export const UI_HTML = /* html */ `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>keygate</title>
<style>
  :root {
    --bg: #0b1220; --surface: #101a2e; --surface2: #16233d;
    --text: #e6edf7; --muted: #8b98ad; --border: #253354;
    --accent: #22d3aa; --accent2: #0ea5a4; --danger: #f87171;
    --radius: 12px;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font: 15px/1.5 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
         background: radial-gradient(1200px 600px at 20% -10%, #12324a 0%, var(--bg) 55%);
         color: var(--text); min-height: 100vh; }
  .wrap { max-width: 900px; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
  header.brand { display: flex; align-items: center; gap: .7rem; margin-bottom: 2rem; }
  header.brand .logo { font-size: 1.9rem; }
  header.brand h1 { font-size: 1.4rem; margin: 0; }
  header.brand .sub { color: var(--muted); font-size: .85rem; }
  h2 { font-size: 1.05rem; display: flex; align-items: center; gap: .5rem; margin: 1.6rem 0 .8rem; }
  .card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 1.1rem 1.25rem; }
  .toolbar { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
  select, button { font: inherit; padding: .5rem .9rem; border-radius: 8px; border: 1px solid var(--border);
           background: var(--surface2); color: var(--text); cursor: pointer; }
  button:hover, select:hover { border-color: var(--accent2); }
  button.primary { background: linear-gradient(135deg, var(--accent2), var(--accent)); border: 0; color: #04151c; font-weight: 600; }
  button.danger { color: var(--danger); border-color: #5b2a2a; background: transparent; }
  button:disabled { opacity: .5; cursor: default; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: .6rem .5rem; border-bottom: 1px solid var(--border); font-size: .92rem; }
  th { color: var(--muted); font-weight: 500; font-size: .8rem; text-transform: uppercase; letter-spacing: .04em; }
  td code, .mono { font-family: ui-monospace, 'Cascadia Code', monospace; font-size: .85rem; }
  .muted { color: var(--muted); }
  .group-tag { color: var(--muted); font-size: .8rem; }
  .empty { text-align: center; color: var(--muted); padding: 2rem 0; }
  .empty .big { font-size: 2.2rem; display: block; margin-bottom: .5rem; }
  /* add form */
  form#add { display: grid; grid-template-columns: 1fr 1fr; gap: .8rem; margin-top: .9rem; }
  form#add .full { grid-column: 1 / -1; }
  label { display: grid; gap: .3rem; font-size: .85rem; color: var(--muted); }
  input { font: inherit; padding: .55rem .7rem; border-radius: 8px; border: 1px solid var(--border);
          background: var(--bg); color: var(--text); width: 100%; }
  input:focus { outline: 2px solid var(--accent2); border-color: transparent; }
  .actions { display: flex; gap: .6rem; justify-content: flex-end; grid-column: 1 / -1; }
  .toast { position: fixed; bottom: 1.2rem; right: 1.2rem; background: var(--accent); color: #04151c;
           font-weight: 600; padding: .7rem 1.1rem; border-radius: 10px; opacity: 0; transform: translateY(8px);
           transition: .2s; pointer-events: none; }
  .toast.show { opacity: 1; transform: none; }
  .toast.err { background: var(--danger); color: #2a0505; }
  .desc { color: var(--muted); font-size: .85rem; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* login */
  .login-overlay { position: fixed; inset: 0; background: rgba(6,10,18,.94); display: flex; align-items: center; justify-content: center; z-index: 50; padding: 1rem; }
  .login-overlay[hidden] { display: none; }
  .login-box { width: 320px; display: grid; gap: .8rem; }
  .login-box h1 { margin: 0 0 .3rem; text-align: center; }
  .login-box .err { color: var(--danger); font-size: .85rem; min-height: 1.1rem; text-align: center; }
</style>
</head>
<body>
<div class="login-overlay" id="login" hidden>
  <form class="login-box card" id="login-form">
    <h1>🔐 keygate</h1>
    <input id="login-user" placeholder="Kullanıcı adı" autocomplete="username" />
    <input id="login-pass" type="password" placeholder="Şifre" autocomplete="current-password" />
    <div class="err" id="login-err"></div>
    <button type="submit" class="primary">Giriş</button>
  </form>
</div>

<div class="wrap">
  <header class="brand">
    <span class="logo">🔐</span>
    <div><h1>keygate</h1><div class="sub">human-in-the-loop secret broker</div></div>
    <button id="btn-logout" class="danger" style="margin-left:auto" hidden>Çıkış</button>
  </header>

  <section>
    <div class="toolbar">
      <h2 style="margin:0">Secretlar</h2>
      <div style="display:flex; gap:.6rem; align-items:center">
        <select id="f-group-filter" title="Grup filtresi">
          <option value="">Tüm gruplar</option>
        </select>
        <button class="primary" id="btn-add">+ Yeni secret</button>
      </div>
    </div>

    <form id="add" class="card" hidden>
      <label>Grup (opsiyonel — env gibi, ör. <code>dev</code> veya <code>aws/us-east-1</code>)
        <input id="f-group" placeholder="dev" autocomplete="off" />
      </label>
      <label class="full">Ad
        <input id="f-name" placeholder="anthropic" autocomplete="off" />
      </label>
      <label>Env değişkeni
        <input id="f-env" placeholder="ANTHROPIC_API_KEY" autocomplete="off" />
      </label>
      <label>Değer (şifreli saklanır)
        <input id="f-value" type="password" placeholder="sk-ant-..." autocomplete="new-password" />
      </label>
      <label class="full">Açıklama (isteğe bağlı)
        <input id="f-desc" placeholder="Claude API key" autocomplete="off" />
      </label>
      <div class="actions">
        <button type="button" id="btn-cancel">Vazgeç</button>
        <button type="submit" class="primary">Kaydet</button>
      </div>
    </form>

    <div class="card" style="margin-top:.9rem">
      <table id="tbl">
        <thead><tr><th>Yol</th><th>Env</th><th>Açıklama</th><th></th></tr></thead>
        <tbody id="tbody"></tbody>
      </table>
      <div class="empty" id="empty" hidden><span class="big">🗂️</span>Bu grupta secret yok.</div>
    </div>
  </section>

  <section>
    <div class="toolbar">
      <h2 style="margin:0">🔒 Erişim kontrolü</h2>
    </div>
    <div class="card" style="margin-top:.9rem">
      <label style="display:flex; align-items:center; gap:.6rem; cursor:pointer">
        <input type="checkbox" id="ac-enabled" style="width:auto" />
        <span><strong>IP izin listesi</strong> <span class="muted">— sadece listedeki IP'ler bağlanabilsin (loopback her zaman açık)</span></span>
      </label>
      <div id="ac-list" style="margin-top:.8rem"></div>
      <div style="display:flex; gap:.5rem; margin-top:.8rem">
        <input id="ac-ip" placeholder="192.168.1.0/24" style="flex:1" />
        <button id="ac-add" class="primary">Ekle</button>
      </div>
      <p class="muted" style="font-size:.8rem; margin:.6rem 0 0">LAN'dan erişmek için <code>KEYGATE_UI_HOST=0.0.0.0</code> ile başlatın. Kilitlenirsen <code>~/.keygate/settings.json</code>'ı elle düzenleyin.</p>
    </div>
  </section>
</div>

<div class="toast" id="toast"></div>

<script>
const $ = (id) => document.getElementById(id);
const toast = (msg, err) => { const t = $('toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : ''); setTimeout(() => t.className = 'toast', 2200); };

async function api(method, path, body) {
  const res = await fetch(path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 401) { showLogin(); throw new Error('Oturum gerekli'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

let currentGroup = '';

async function load() {
  const q = currentGroup ? ('?group=' + encodeURIComponent(currentGroup)) : '';
  const { secrets, groups } = await api('GET', '/api/secrets' + q);

  // Group filter options (distinct groups).
  const sel = $('f-group-filter');
  const prev = currentGroup;
  sel.innerHTML = '<option value="">Tüm gruplar</option>';
  for (const g of groups) {
    const o = document.createElement('option');
    o.value = g; o.textContent = g || '(kök)';
    sel.appendChild(o);
  }
  sel.value = prev;

  const tbody = $('tbody'), empty = $('empty');
  tbody.innerHTML = '';
  empty.hidden = secrets.length > 0;
  for (const s of secrets) {
    const tr = document.createElement('tr');
    const nameCell = s.group
      ? '<span class="group-tag">' + esc(s.group) + '/</span><code>' + esc(s.name) + '</code>'
      : '<code>' + esc(s.name) + '</code>';
    tr.innerHTML =
      '<td>' + nameCell + '</td>' +
      '<td><code>' + esc(s.envVar) + '</code></td>' +
      '<td class="desc" title="' + esc(s.description || '') + '">' + esc(s.description || '') + '</td>' +
      '<td style="text-align:right"><button class="danger" data-key="' + esc(s.key) + '">Sil</button></td>';
    tbody.appendChild(tr);
  }
  tbody.querySelectorAll('button.danger').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!confirm('"' + b.dataset.key + '" silinsin mi?')) return;
      try { await api('DELETE', '/api/secrets?key=' + encodeURIComponent(b.dataset.key)); toast('Silindi'); load(); }
      catch (e) { toast(e.message, true); }
    }));
}

function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }

function toggleForm(show) {
  $('add').hidden = !show;
  $('btn-add').hidden = show;
  if (show) $('f-name').focus();
}

$('btn-add').addEventListener('click', () => toggleForm(true));
$('btn-cancel').addEventListener('click', () => { $('add').reset(); toggleForm(false); });
$('f-group-filter').addEventListener('change', (e) => { currentGroup = e.target.value; load(); });

$('add').addEventListener('submit', async (e) => {
  e.preventDefault();
  let group = $('f-group').value.trim();
  while (group.startsWith('/')) group = group.slice(1);
  while (group.endsWith('/')) group = group.slice(0, -1);
  const name = $('f-name').value.trim();
  const key = group ? (group + '/' + name) : name;
  const body = {
    key,
    envVar: $('f-env').value.trim(),
    value: $('f-value').value,
    description: $('f-desc').value.trim() || undefined,
  };
  if (!name || !body.value) { toast('Ad ve değer zorunlu', true); return; }
  try {
    await api('POST', '/api/secrets', body);
    toast('Eklendi: ' + key);
    $('add').reset();
    toggleForm(false);
    currentGroup = '';
    load();
  } catch (err) { toast(err.message, true); }
});

// --- erişim kontrolü (IP izin listesi) ---
let currentIps = [];
function renderIps() {
  const box = $('ac-list');
  box.innerHTML = '';
  if (!currentIps.length) {
    box.innerHTML = '<span class="muted">Kural yok — etkinse tüm loopback dışı erişim reddedilir.</span>';
    return;
  }
  for (const ip of currentIps) {
    const div = document.createElement('div');
    div.style.cssText = 'display:flex; justify-content:space-between; align-items:center; padding:.35rem 0; border-bottom:1px solid var(--border)';
    div.innerHTML = '<code>' + esc(ip) + '</code><button class="danger">Kaldır</button>';
    div.querySelector('button').addEventListener('click', async () => {
      currentIps = currentIps.filter((x) => x !== ip);
      renderIps();
      await saveAccess();
    });
    box.appendChild(div);
  }
}
async function saveAccess() {
  const enabled = $('ac-enabled').checked;
  try { await api('PUT', '/api/access', { enabled, ips: currentIps }); toast('Erişim kontrolü kaydedildi'); }
  catch (e) { toast(e.message, true); }
}
async function loadAccess() {
  try {
    const a = await api('GET', '/api/access');
    currentIps = a.ips || [];
    $('ac-enabled').checked = !!a.enabled;
    renderIps();
  } catch { /* ignore */ }
}
$('ac-enabled').addEventListener('change', saveAccess);
$('ac-add').addEventListener('click', async () => {
  const v = $('ac-ip').value.trim();
  if (!v) return;
  if (currentIps.includes(v)) { toast('Bu IP zaten listede', true); return; }
  currentIps.push(v);
  $('ac-ip').value = '';
  renderIps();
  await saveAccess();
});

// --- kimlik doğrulama (UI login) ---
function showLogin() {
  $('login').hidden = false;
  $('btn-logout').hidden = true;
  $('login-user').focus();
}
function hideLogin(showLogout) {
  $('login').hidden = true;
  $('btn-logout').hidden = !showLogout;
}
async function checkAuth() {
  const me = await api('GET', '/api/me');
  const authed = !me.required || me.authenticated;
  if (authed) hideLogin(me.required); else showLogin();
  return authed;
}
$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('login-err');
  err.textContent = '';
  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: $('login-user').value.trim(), password: $('login-pass').value }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { err.textContent = data.error || 'Giriş başarısız'; return; }
    $('login-pass').value = '';
    err.textContent = '';
    const authed = await checkAuth();
    if (authed) { load(); loadAccess(); }
  } catch (e2) {
    err.textContent = 'Ağ hatası';
  }
});
$('btn-logout').addEventListener('click', async () => {
  await api('POST', '/api/logout');
  location.reload();
});

async function init() {
  let authed = false;
  try { authed = await checkAuth(); } catch { authed = false; }
  if (authed) { load(); loadAccess(); }
}
init();

</script>
</body>
</html>`;
