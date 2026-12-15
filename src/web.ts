import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { isAllowed, isValidRule } from './access.js';
import { verifyPassword } from './auth.js';
import type { Config } from './config.js';
import type { SettingsStore } from './settings.js';
import { UI_HTML } from './ui.js';
import type { Vault } from './vault.js';

/**
 * Local web server for vault management (`keygate serve`). Serves the UI + a JSON
 * API, enforces an optional IP allowlist and an optional username/password login,
 * and never returns secret values.
 */

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24h

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 1_000_000) req.destroy();
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i === -1) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function serveWeb(vault: Vault, settings: SettingsStore, config: Config): Promise<void> {
  // In-memory session store (opaque token → username). Cleared on restart.
  const sessions = new Map<string, { username: string; exp: number }>();

  const getSession = (req: IncomingMessage): { username: string } | null => {
    const token = parseCookies(req.headers.cookie)['kg_session'];
    if (!token) return null;
    const s = sessions.get(token);
    if (!s) return null;
    if (Date.now() > s.exp) {
      sessions.delete(token);
      return null;
    }
    return { username: s.username };
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const path = url.pathname;

    // IP allowlist: loopback always passes; non-loopback gated when enabled.
    const state = settings.load();
    if (state.allowlist.enabled) {
      const remote = req.socket.remoteAddress ?? '';
      if (!isAllowed(remote, state.allowlist.ips)) {
        return json(res, 403, { error: 'Erişim reddedildi (IP izin listesi)' });
      }
    }

    // Sessions (login/logout/me handle their own auth).
    const authed = getSession(req);
    const authConfigured = !!(state.auth.username && state.auth.salt && state.auth.hash);

    try {
      if (req.method === 'GET' && path === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(UI_HTML);
        return;
      }

      if (req.method === 'GET' && path === '/api/health') {
        return json(res, 200, { ok: true });
      }

      // --- auth endpoints (no session required) ---
      if (req.method === 'GET' && path === '/api/me') {
        return json(res, 200, { required: authConfigured, authenticated: !!authed, username: authed?.username ?? null });
      }

      if (req.method === 'POST' && path === '/api/login') {
        const body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        const { username, salt, hash } = state.auth;
        if (!username || !salt || !hash) return json(res, 401, { error: 'Auth yapılandırılmamış' });
        const ok =
          body.username === username &&
          verifyPassword(typeof body.password === 'string' ? body.password : '', salt, hash);
        if (!ok) {
          await sleep(400); // slow brute-force attempts
          return json(res, 401, { error: 'Kullanıcı adı veya şifre hatalı' });
        }
        const token = randomBytes(32).toString('hex');
        sessions.set(token, { username, exp: Date.now() + SESSION_TTL_MS });
        res.writeHead(200, {
          'content-type': 'application/json; charset=utf-8',
          'set-cookie': `kg_session=${token}; HttpOnly; SameSite=Strict; Path=/`,
        });
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      if (req.method === 'POST' && path === '/api/logout') {
        const token = parseCookies(req.headers.cookie)['kg_session'];
        if (token) sessions.delete(token);
        res.writeHead(200, {
          'content-type': 'application/json; charset=utf-8',
          'set-cookie': 'kg_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0',
        });
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      // --- everything else needs a session (when auth is configured) ---
      if (authConfigured && !authed) {
        return json(res, 401, { error: 'Oturum gerekli' });
      }

      if (req.method === 'GET' && path === '/api/access') {
        return json(res, 200, state.allowlist);
      }

      if (req.method === 'PUT' && path === '/api/access') {
        const body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        const enabled = body.enabled === true;
        const ips = Array.isArray(body.ips)
          ? (body.ips as unknown[]).filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean)
          : [];
        for (const ip of ips) if (!isValidRule(ip)) return json(res, 400, { error: `Geçersiz IP/CIDR: ${ip}` });
        const next = { allowlist: { enabled, ips }, auth: state.auth };
        settings.save(next);
        return json(res, 200, next.allowlist);
      }

      if (req.method === 'GET' && path === '/api/secrets') {
        const group = url.searchParams.get('group') ?? undefined;
        return json(res, 200, { secrets: vault.list(group), groups: vault.groups() });
      }

      if (req.method === 'POST' && path === '/api/secrets') {
        const body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        const key = typeof body.key === 'string' ? body.key.trim() : '';
        const envVar = typeof body.envVar === 'string' ? body.envVar.trim() : '';
        const value = typeof body.value === 'string' ? body.value : '';
        const description = typeof body.description === 'string' && body.description.trim() ? body.description.trim() : undefined;

        if (!key || !value) return json(res, 400, { error: 'Yol ve değer zorunlu' });

        vault.add(key, value, { envVar: envVar || undefined, description });
        return json(res, 201, { ok: true, key, envVar: envVar || key.slice(key.lastIndexOf('/') + 1).toUpperCase() });
      }

      if (req.method === 'DELETE' && path === '/api/secrets') {
        const key = url.searchParams.get('key') ?? '';
        const removed = key ? vault.remove(decodeURIComponent(key)) : false;
        if (!removed) return json(res, 404, { error: 'Bulunamadı' });
        return json(res, 200, { ok: true });
      }

      return json(res, 404, { error: 'Bulunamadı' });
    } catch (e) {
      json(res, 400, { error: e instanceof Error ? e.message : 'Hata' });
    }
  });

  return new Promise<void>((resolve, reject) => {
    server.on('error', reject);
    server.listen(config.uiPort, config.uiHost, () => resolve());
  });
}
