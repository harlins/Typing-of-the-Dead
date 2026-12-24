/**
 * Server Typing of the Dead: papan skor, statistik permainan, dan dashboard.
 * Node ≥ 24, tanpa dependency, data di SQLite.
 *   node server/server.ts
 * Publikasikan lewat nginx + HTTPS (contoh di deploy/).
 */
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { DEFAULT_DAYS, RANGES, dashboard } from './dashboard.ts';
import { Store, parseScore } from './store.ts';

export interface Options {
  db: string;
  /** Origin situs game yang boleh memanggil API ini. '*' = semua. */
  origins: string[];
  /** Awalan path publik, mis. '/totd'. Kosong = di akar domain. */
  base?: string;
  /** Tautan "Mainkan" di dashboard. */
  gameUrl?: string;
  /** Maksimum kiriman per IP per menit. Satu kelas sering berbagi satu IP, jadi jangan terlalu kecil. */
  perMinute?: number;
}

const MAX_SCORE = 2048;
const MAX_EVENTS = 32_768;
const ASSETS: Record<string, string> = { 'lilita-one.woff2': 'font/woff2', 'nunito.woff2': 'font/woff2', 'icon.png': 'image/png' };

const readBody = (req: IncomingMessage, max: number) =>
  new Promise<string | null>((resolve, reject) => {
    let size = 0;
    const parts: Buffer[] = [];
    req.on('data', (d: Buffer) => {
      size += d.length;
      if (size <= max) parts.push(d);
    });
    req.on('end', () => resolve(size > max ? null : Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });

export function createGameServer(o: Options): Server {
  const store = new Store(o.db);
  const base = (o.base ?? '').replace(/\/+$/, '');
  const assets = new Map(Object.entries(ASSETS).map(([name, type]) => [`/assets/${name}`, { type, data: readFileSync(new URL(`./assets/${name}`, import.meta.url)) }]));

  const hits = new Map<string, { n: number; until: number }>();
  const limited = (ip: string) => {
    const now = Date.now();
    if (hits.size > 5000) for (const [k, v] of hits) if (v.until < now) hits.delete(k);
    const h = hits.get(ip);
    if (!h || h.until < now) {
      hits.set(ip, { n: 1, until: now + 60_000 });
      return false;
    }
    return ++h.n > (o.perMinute ?? 120);
  };

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const send = (code: number, body?: unknown) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    const origin = req.headers.origin;
    res.setHeader('Vary', 'Origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (origin && (o.origins.includes('*') || o.origins.includes(origin))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Max-Age', '86400');
    }
    /** Isi JSON kiriman, atau undefined kalau sudah dijawab dengan galat. */
    const readJson = async (max: number): Promise<{ json: unknown } | undefined> => {
      // Header ini diisi nginx; tanpa nginx dipakai alamat soketnya.
      if (limited(String(req.headers['x-real-ip'] ?? req.socket.remoteAddress))) return void send(429, { error: 'terlalu sering' });
      const raw = await readBody(req, max);
      if (raw === null) return void send(413, { error: 'terlalu besar' });
      try {
        return { json: JSON.parse(raw) };
      } catch {
        return void send(400, { error: 'JSON tidak valid' });
      }
    };

    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      // Awalan boleh diteruskan utuh oleh nginx, boleh juga sudah dipotong.
      const path = base && (url.pathname === base || url.pathname.startsWith(`${base}/`)) ? url.pathname.slice(base.length) : url.pathname;
      const get = req.method === 'GET' || req.method === 'HEAD', post = req.method === 'POST';
      const range = Number(url.searchParams.get('days') ?? DEFAULT_DAYS);
      const days = RANGES.some((r) => r.days === range) ? range : DEFAULT_DAYS;

      if (req.method === 'OPTIONS') return send(204);
      if (get && (path === '' || path === '/')) {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'",
        });
        return void res.end(dashboard(store.stats(days), { base, gameUrl: o.gameUrl }));
      }
      const asset = get ? assets.get(path) : undefined;
      if (asset) {
        res.writeHead(200, { 'Content-Type': asset.type, 'Cache-Control': 'public, max-age=604800' });
        return void res.end(asset.data);
      }
      if (get && path === '/api/health') return send(200, { ok: true });
      if (get && path === '/api/stats') return send(200, store.stats(days));
      if (get && path === '/api/scores') {
        const limit = Math.min(100, Math.max(1, Math.trunc(Number(url.searchParams.get('limit'))) || 10));
        const level = url.searchParams.get('difficulty');
        if (level !== null && !/^[012]$/.test(level)) return send(400, { error: 'difficulty harus 0, 1, atau 2' });
        return send(200, { scores: store.topScores(limit, level === null ? null : Number(level)) });
      }
      if (post && path === '/api/scores') {
        const body = await readJson(MAX_SCORE);
        if (!body) return;
        const s = parseScore(body.json);
        if (!s) return send(422, { error: 'data skor tidak valid' });
        store.addScore(s);
        return send(201, { ok: true });
      }
      if (post && path === '/api/events') {
        const body = await readJson(MAX_EVENTS);
        if (!body) return;
        const saved = store.addEvents(body.json);
        return saved === null ? send(422, { error: 'data event tidak valid' }) : send(202, { saved });
      }
      return send(404, { error: 'tidak ditemukan' });
    } catch (e) {
      console.error(e);
      if (!res.headersSent) send(500, { error: 'kesalahan server' });
    }
  });
  server.on('close', () => store.close());
  return server;
}

if (import.meta.main) {
  const env = process.env;
  const port = Number(env.PORT ?? 8787), host = env.HOST ?? '127.0.0.1', base = env.BASE_PATH ?? '/totd';
  const origins = (env.ALLOWED_ORIGINS ?? 'http://localhost:5173,http://localhost:4173').split(',').map((s) => s.trim());
  createGameServer({ db: env.DB_PATH ?? 'server/data/scores.db', origins, base, gameUrl: env.GAME_URL }).listen(port, host, () => {
    console.log(`Dashboard: http://${host}:${port}${base}\nAPI:       http://${host}:${port}${base}/api (origin: ${origins.join(', ')})`);
  });
}
