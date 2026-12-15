import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Config } from './config.js';
import { UI_HTML } from './ui.js';
import type { Vault } from './vault.js';

/**
 * Local web server for vault management (`keygate serve`). Serves the self-contained
 * UI and a small JSON API. Bound to loopback by default; never returns secret values.
 */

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

export function serveWeb(vault: Vault, config: Config): Promise<void> {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const path = url.pathname;

    try {
      if (req.method === 'GET' && path === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(UI_HTML);
        return;
      }

      if (req.method === 'GET' && path === '/api/health') {
        json(res, 200, { ok: true });
        return;
      }

      if (req.method === 'GET' && path === '/api/secrets') {
        json(res, 200, { secrets: vault.list() });
        return;
      }

      if (req.method === 'POST' && path === '/api/secrets') {
        const body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        const envVar = typeof body.envVar === 'string' ? body.envVar.trim() : '';
        const value = typeof body.value === 'string' ? body.value : '';
        const description = typeof body.description === 'string' && body.description.trim() ? body.description.trim() : undefined;

        if (!name || !value) return json(res, 400, { error: 'Ad ve değer zorunlu' });
        if (!/^[a-z0-9][a-z0-9._-]*$/i.test(name)) return json(res, 400, { error: 'Geçersiz ad' });

        vault.add(name, value, { envVar: envVar || name.toUpperCase(), description });
        json(res, 201, { ok: true, name, envVar: envVar || name.toUpperCase() });
        return;
      }

      if (req.method === 'DELETE' && path.startsWith('/api/secrets/')) {
        const name = decodeURIComponent(path.slice('/api/secrets/'.length));
        const removed = vault.remove(name);
        if (!removed) return json(res, 404, { error: 'Bulunamadı' });
        json(res, 200, { ok: true });
        return;
      }

      json(res, 404, { error: 'Bulunamadı' });
    } catch (e) {
      json(res, 400, { error: e instanceof Error ? e.message : 'Hata' });
    }
  });

  return new Promise<void>((resolve, reject) => {
    server.on('error', reject);
    server.listen(config.uiPort, config.uiHost, () => {
      resolve();
    });
  });
}
