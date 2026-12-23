/**
 * Server papan skor: Node ≥ 24, tanpa dependency, data di SQLite.
 *   node server/server.ts
 * Hanya mendengarkan di localhost; publikasikan lewat nginx + HTTPS.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface Options {
  db: string;
  /** Origin situs game yang boleh memanggil API ini. '*' = semua. */
  origins: string[];
  /** Maksimum kiriman skor per IP per menit. */
  perMinute?: number;
}

interface Score {
  id: string;
  name: string;
  score: number;
  stage: number;
  difficulty: number;
  wpm: number;
  accuracy: number;
  index: number;
  at: number;
}

const MAX_BODY = 2048;

/** Validasi bentuk dan batas wajar. Mengembalikan null kalau ditolak. */
export function parseScore(v: unknown, now = Date.now()): Score | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const num = (k: string, min: number, max: number, int = true): number | null => {
    const n = o[k];
    return typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max && (!int || Number.isInteger(n)) ? n : null;
  };
  const name = typeof o.name === 'string' ? o.name.trim().toUpperCase() : '';
  const id = typeof o.id === 'string' ? o.id : '';
  if (!/^[A-Z0-9 ._-]{1,12}$/.test(name) || !/^[\w-]{8,64}$/.test(id)) return null;
  const score = num('score', 0, 2_000_000), stage = num('stage', 1, 6), difficulty = num('difficulty', 0, 2);
  const wpm = num('wpm', 0, 300, false), accuracy = num('accuracy', 0, 1, false), index = num('index', 0, 100);
  const at = num('at', 1_600_000_000_000, now + 86_400_000);
  if (score === null || stage === null || difficulty === null || wpm === null || accuracy === null || index === null || at === null) return null;
  return { id, name, score, stage, difficulty, wpm, accuracy, index, at };
}

const readBody = (req: IncomingMessage) =>
  new Promise<string | null>((resolve, reject) => {
    let size = 0;
    const parts: Buffer[] = [];
    req.on('data', (d: Buffer) => {
      size += d.length;
      if (size <= MAX_BODY) parts.push(d);
    });
    req.on('end', () => resolve(size > MAX_BODY ? null : Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });

export function createScoreServer(o: Options): Server {
  if (o.db !== ':memory:') mkdirSync(dirname(o.db), { recursive: true });
  const db = new DatabaseSync(o.db);
  db.exec(`PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS scores (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, score INTEGER NOT NULL, stage INTEGER NOT NULL, difficulty INTEGER NOT NULL,
      wpm REAL NOT NULL, accuracy REAL NOT NULL, idx INTEGER NOT NULL, at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS scores_rank ON scores (score DESC, at ASC);`);
  // INSERT OR IGNORE: kiriman ulang dari browser yang sempat offline tidak dobel.
  const insert = db.prepare('INSERT OR IGNORE INTO scores VALUES (?,?,?,?,?,?,?,?,?)');
  const top = db.prepare('SELECT id, name, score, stage, difficulty, wpm, accuracy, idx AS "index", at FROM scores ORDER BY score DESC, at ASC LIMIT ?');

  const hits = new Map<string, { n: number; until: number }>();
  const limited = (ip: string) => {
    const now = Date.now();
    if (hits.size > 5000) for (const [k, v] of hits) if (v.until < now) hits.delete(k);
    const h = hits.get(ip);
    if (!h || h.until < now) {
      hits.set(ip, { n: 1, until: now + 60_000 });
      return false;
    }
    return ++h.n > (o.perMinute ?? 20);
  };

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const send = (code: number, body?: unknown) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    const origin = req.headers.origin;
    res.setHeader('Vary', 'Origin');
    if (origin && (o.origins.includes('*') || o.origins.includes(origin))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Max-Age', '86400');
    }
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (req.method === 'OPTIONS') return send(204);
      if (url.pathname === '/api/health') return send(200, { ok: true });
      if (url.pathname !== '/api/scores') return send(404, { error: 'tidak ditemukan' });
      if (req.method === 'GET') {
        const limit = Math.min(100, Math.max(1, Math.trunc(Number(url.searchParams.get('limit'))) || 10));
        return send(200, { scores: top.all(limit) });
      }
      if (req.method !== 'POST') return send(405, { error: 'metode tidak didukung' });
      // Server hanya mendengarkan di localhost, jadi header ini selalu dari nginx.
      const ip = String(req.headers['x-real-ip'] ?? req.socket.remoteAddress);
      if (limited(ip)) return send(429, { error: 'terlalu sering' });
      const raw = await readBody(req);
      if (raw === null) return send(413, { error: 'terlalu besar' });
      let json: unknown;
      try {
        json = JSON.parse(raw);
      } catch {
        return send(400, { error: 'JSON tidak valid' });
      }
      const s = parseScore(json);
      if (!s) return send(422, { error: 'data skor tidak valid' });
      insert.run(s.id, s.name, s.score, s.stage, s.difficulty, s.wpm, s.accuracy, s.index, s.at);
      return send(201, { ok: true });
    } catch (e) {
      console.error(e);
      if (!res.headersSent) send(500, { error: 'kesalahan server' });
    }
  });
  server.on('close', () => db.close());
  return server;
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 8787), host = process.env.HOST ?? '127.0.0.1';
  const origins = (process.env.ALLOWED_ORIGINS ?? 'http://localhost:5173,http://localhost:4173').split(',').map((s) => s.trim());
  createScoreServer({ db: process.env.DB_PATH ?? 'server/data/scores.db', origins }).listen(port, host, () => {
    console.log(`Server skor: http://${host}:${port}/api/scores (origin: ${origins.join(', ')})`);
  });
}
