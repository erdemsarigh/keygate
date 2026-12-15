/**
 * Self-contained web UI served by `keygate serve`. Vanilla HTML/CSS/JS, no build
 * step. Talks to the local JSON API; never displays secret values.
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
  .wrap { max-width: 860px; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
  header.brand { display: flex; align-items: center; gap: .7rem; margin-bottom: 2rem; }
  header.brand .logo { font-size: 1.9rem; }
  header.brand h1 { font-size: 1.4rem; margin: 0; }
  header.brand .sub { color: var(--muted); font-size: .85rem; }
  h2 { font-size: 1.05rem; display: flex; align-items: center; gap: .5rem; margin: 1.6rem 0 .8rem; }
  .card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 1.1rem 1.25rem; }
  .toolbar { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
  button { font: inherit; padding: .5rem .95rem; border-radius: 8px; border: 1px solid var(--border);
           background: var(--surface2); color: var(--text); cursor: pointer; }
  button:hover { border-color: var(--accent2); }
  button.primary { background: linear-gradient(135deg, var(--accent2), var(--accent)); border: 0; color: #04151c; font-weight: 600; }
  button.danger { color: var(--danger); border-color: #5b2a2a; background: transparent; }
  button:disabled { opacity: .5; cursor: default; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: .6rem .5rem; border-bottom: 1px solid var(--border); font-size: .92rem; }
  th { color: var(--muted); font-weight: 500; font-size: .8rem; text-transform: uppercase; letter-spacing: .04em; }
  td code, .mono { font-family: ui-monospace, 'Cascadia Code', monospace; font-size: .85rem; }
  .muted { color: var(--muted); }
  .empty { text-align: center; color: var(--muted); padding: 2rem 0; }
  .empty .big { font-size: 2.2rem; display: block; margin-bottom: .5rem; }
  /* add form */
  form#add { display: grid; grid-template-columns: 1.1fr 1fr; gap: .8rem; margin-top: .9rem; }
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
</style>
</head>
<body>
<div class="wrap">
  <header class="brand">
    <span class="logo">🔐</span>
    <div><h1>keygate</h1><div class="sub">human-in-the-loop secret broker</div></div>
  </header>

  <section>
    <div class="toolbar">
      <h2 style="margin:0">Secretlar</h2>
      <button class="primary" id="btn-add">+ Yeni secret</button>
    </div>

    <form id="add" class="card" hidden>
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
        <thead><tr><th>Ad</th><th>Env</th><th>Açıklama</th><th></th></tr></thead>
        <tbody id="tbody"></tbody>
      </table>
      <div class="empty" id="empty" hidden><span class="big">🗂️</span>Henüz secret yok — ilkini ekleyin.</div>
    </div>
  </section>
</div>

<div class="toast" id="toast"></div>

<script>
const $ = (id) => document.getElementById(id);
const toast = (msg, err) => { const t = $('toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : ''); setTimeout(() => t.className = 'toast', 2200); };

async function api(method, path, body) {
  const res = await fetch(path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

async function load() {
  const { secrets } = await api('GET', '/api/secrets');
  const tbody = $('tbody'), empty = $('empty');
  tbody.innerHTML = '';
  empty.hidden = secrets.length > 0;
  for (const s of secrets) {
    const tr = document.createElement('tr');
    tr.innerHTML =
      '<td><code>' + esc(s.name) + '</code></td>' +
      '<td><code>' + esc(s.envVar) + '</code></td>' +
      '<td class="desc" title="' + esc(s.description || '') + '">' + esc(s.description || '') + '</td>' +
      '<td style="text-align:right"><button class="danger" data-name="' + esc(s.name) + '">Sil</button></td>';
    tbody.appendChild(tr);
  }
  tbody.querySelectorAll('button.danger').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!confirm('"' + b.dataset.name + '" silinsin mi?')) return;
      try { await api('DELETE', '/api/secrets/' + encodeURIComponent(b.dataset.name)); toast('Silindi'); load(); }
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

$('add').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = {
    name: $('f-name').value.trim(),
    envVar: $('f-env').value.trim(),
    value: $('f-value').value,
    description: $('f-desc').value.trim() || undefined,
  };
  if (!body.name || !body.envVar || !body.value) { toast('Ad, env değişkeni ve değer zorunlu', true); return; }
  try {
    await api('POST', '/api/secrets', body);
    toast('Eklendi: ' + body.name);
    $('add').reset();
    toggleForm(false);
    load();
  } catch (err) { toast(err.message, true); }
});

load();
setInterval(load, 5000); // gentle refresh
</script>
</body>
</html>`;
