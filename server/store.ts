/** Penyimpanan dan validasi: skor, permainan, hasil per stage, dan pemasangan PWA. */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface Score {
  id: string;
  name: string;
  score: number;
  /** 1..5, atau 6 kalau tamat. */
  stage: number;
  difficulty: number;
  wpm: number;
  accuracy: number;
  index: number;
  at: number;
  /** Versi rumus skor. 1 = game lama; dikonversi ke 2 oleh upgradeScores(). */
  v?: number;
}

export const PLATFORMS = ['android', 'ios', 'web'] as const;
export const OUTCOMES = ['clear', 'dead', 'quit'] as const;
export const STAGE_COUNT = 5;
const MAX_EVENTS = 50;
/** Hari di dashboard dihitung menurut WIB. */
const WIB = 7 * 3_600_000;
const DAY = 86_400_000;
const HOUR = 3_600_000;

/** Bonus akhir stage di game lama dan sekarang; yang baru sama dengan stageBonus di src/game/stats.ts. */
const oldBonus = (s: { wpm: number; accuracy: number }) => Math.round(s.accuracy * 1000 + s.wpm * 10);
export const stageBonus = (s: { wpm: number; accuracy: number }) => Math.round(s.accuracy * 1000 + s.wpm * s.accuracy * 50);

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => typeof v === 'object' && v !== null;
const num = (o: Row, k: string, min: number, max: number, int = true): number | null => {
  const n = o[k];
  return typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max && (!int || Number.isInteger(n)) ? n : null;
};
const isId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{8,64}$/.test(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null => list.find((x) => x === v) ?? null;

/** Validasi bentuk dan batas wajar. Mengembalikan null kalau ditolak. */
export function parseScore(o: unknown, now = Date.now()): Score | null {
  if (!isRow(o)) return null;
  const name = typeof o.name === 'string' ? o.name.trim().toUpperCase() : '';
  if (!/^[A-Z0-9 ._-]{1,12}$/.test(name) || !isId(o.id)) return null;
  const score = num(o, 'score', 0, 2_000_000), stage = num(o, 'stage', 1, STAGE_COUNT + 1), difficulty = num(o, 'difficulty', 0, 2);
  const wpm = num(o, 'wpm', 0, 300, false), accuracy = num(o, 'accuracy', 0, 1, false), index = num(o, 'index', 0, 100);
  const at = num(o, 'at', 1_600_000_000_000, now + DAY);
  if (score === null || stage === null || difficulty === null || wpm === null || accuracy === null || index === null || at === null) return null;
  return { id: o.id, name, score, stage, difficulty, wpm, accuracy, index, at, v: o.v === 2 ? 2 : 1 };
}

export interface StageStat {
  stage: number;
  plays: number;
  clear: number;
  dead: number;
  quit: number;
  /** Rata-rata percobaan yang cukup banyak ketikannya; null kalau belum ada. */
  wpm: number | null;
  accuracy: number | null;
  /** Rata-rata detik untuk menamatkan stage. */
  seconds: number | null;
}
export interface PlatformStat {
  platform: (typeof PLATFORMS)[number];
  devices: number;
  runs: number;
  /** Permainan yang dibuka dari aplikasi terpasang. */
  pwaRuns: number;
  installs: number;
}
export interface Stats {
  /** 0 = sejak awal, 1 = 24 jam terakhir (bukan sejak tengah malam). */
  days: number;
  totals: { runs: number; devices: number; installs: number; finished: number; seconds: number };
  timeline: { unit: 'hour' | 'day' | 'month'; points: { key: string; runs: number }[] };
  stages: StageStat[];
  platforms: PlatformStat[];
  /** Sepuluh besar per tingkat kesulitan: Mudah, Normal, Sulit. */
  leaderboards: Score[][];
}

export class Store {
  private db: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS scores (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, score INTEGER NOT NULL, stage INTEGER NOT NULL, difficulty INTEGER NOT NULL,
        wpm REAL NOT NULL, accuracy REAL NOT NULL, idx INTEGER NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS scores_rank ON scores (score DESC, at ASC);
      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY, client TEXT NOT NULL, platform TEXT NOT NULL, pwa INTEGER NOT NULL,
        difficulty INTEGER NOT NULL, stage INTEGER NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS runs_at ON runs (at);
      CREATE TABLE IF NOT EXISTS stages (
        run TEXT NOT NULL, stage INTEGER NOT NULL, client TEXT NOT NULL, difficulty INTEGER NOT NULL, outcome TEXT NOT NULL,
        seconds INTEGER NOT NULL, keys INTEGER NOT NULL, wpm REAL NOT NULL, accuracy REAL NOT NULL, kills INTEGER NOT NULL,
        revives INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (run, stage));
      CREATE INDEX IF NOT EXISTS stages_at ON stages (at);
      CREATE TABLE IF NOT EXISTS installs (client TEXT PRIMARY KEY, platform TEXT NOT NULL, at INTEGER NOT NULL);`);
    const columns = this.db.prepare('PRAGMA table_info(scores)').all() as { name: string }[];
    if (!columns.some((c) => c.name === 'v')) this.db.exec('ALTER TABLE scores ADD COLUMN v INTEGER NOT NULL DEFAULT 1');
    this.upgradeScores();
  }

  close() {
    this.db.close();
  }

  /** OR IGNORE: kiriman ulang dari browser yang sempat offline tidak dobel. */
  addScore(s: Score) {
    this.db.prepare('INSERT OR IGNORE INTO scores (id, name, score, stage, difficulty, wpm, accuracy, idx, at, v) VALUES (?,?,?,?,?,?,?,?,?,?)').run(s.id, s.name, s.score, s.stage, s.difficulty, s.wpm, s.accuracy, s.index, s.at, s.v ?? 1);
    this.upgradeScores();
  }

  /**
   * Hitung ulang skor dari game lama dengan rumus sekarang. Skor lama memuat WPM dan akurasi stage terakhirnya,
   * jadi permainannya bisa dikenali dari hasil per stage. Yang tidak ketemu, atau datanya bolong, dibiarkan.
   */
  private upgradeScores() {
    const old = this.db.prepare('SELECT id, score, stage, difficulty, wpm, accuracy, at FROM scores WHERE v = 1').all() as unknown as Score[];
    for (const s of old) {
      const last = Math.min(s.stage, STAGE_COUNT);
      const runs = this.db.prepare(`SELECT s.run, r.stage AS first FROM stages s JOIN runs r ON r.id = s.run
        WHERE s.stage = ? AND s.outcome = ? AND s.difficulty = ? AND abs(s.accuracy - ?) < 1e-9 AND abs(s.wpm - ?) < 0.051 AND s.at BETWEEN ? AND ?`)
        .all(last, s.stage > STAGE_COUNT ? 'clear' : 'dead', s.difficulty, s.accuracy, s.wpm, s.at - HOUR, s.at + 60_000) as { run: string; first: number }[];
      if (runs.length !== 1) continue;
      const played = this.db.prepare('SELECT stage, outcome, wpm, accuracy FROM stages WHERE run = ? ORDER BY stage').all(runs[0].run) as { stage: number; outcome: string; wpm: number; accuracy: number }[];
      const complete = played.length === last - runs[0].first + 1 && played.every((p) => p.stage === last || p.outcome === 'clear');
      if (!complete) continue;
      const gain = played.filter((p) => p.outcome === 'clear').reduce((n, p) => n + stageBonus(p) - oldBonus(p), 0);
      const mean = (k: 'wpm' | 'accuracy') => played.reduce((n, p) => n + p[k], 0) / played.length;
      this.db.prepare('UPDATE scores SET score = ?, wpm = ?, accuracy = ?, v = 2 WHERE id = ?').run(s.score + gain, Math.round(mean('wpm') * 10) / 10, mean('accuracy'), s.id);
    }
  }

  /** `difficulty` null = semua tingkat. */
  topScores(limit: number, difficulty: number | null = null, since = 0): Score[] {
    return this.db.prepare('SELECT id, name, score, stage, difficulty, wpm, accuracy, idx AS "index", at FROM scores WHERE at >= ? AND difficulty = coalesce(?, difficulty) ORDER BY score DESC, at ASC LIMIT ?').all(since, difficulty, limit) as unknown as Score[];
  }

  /**
   * Simpan satu kiriman event dari satu perangkat. Event yang rusak dilewati;
   * null berarti amplopnya sendiri tidak valid.
   */
  addEvents(body: unknown, now = Date.now()): number | null {
    if (!isRow(body) || !isId(body.client) || !Array.isArray(body.events) || body.events.length > MAX_EVENTS) return null;
    const platform = oneOf(PLATFORMS, body.platform);
    if (!platform) return null;
    let saved = 0;
    this.db.exec('BEGIN');
    try {
      for (const e of body.events) if (isRow(e) && this.addEvent(body.client, platform, e, now)) saved++;
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    this.upgradeScores(); // hasil stage bisa tiba setelah skornya
    return saved;
  }

  private addEvent(client: string, platform: string, e: Row, now: number): boolean {
    // Jam perangkat bisa meleset; jangan sampai ada permainan "di masa depan".
    const at = Math.min(now, num(e, 'at', 1_700_000_000_000, Number.MAX_SAFE_INTEGER) ?? now);
    if (e.type === 'install') {
      this.db.prepare('INSERT OR IGNORE INTO installs VALUES (?,?,?)').run(client, platform, at);
      return true;
    }
    const stage = num(e, 'stage', 1, STAGE_COUNT), difficulty = num(e, 'difficulty', 0, 2);
    if (!isId(e.run) || stage === null || difficulty === null) return false;
    if (e.type === 'play') {
      this.db.prepare('INSERT OR IGNORE INTO runs VALUES (?,?,?,?,?,?,?)').run(e.run, client, platform, e.pwa === true ? 1 : 0, difficulty, stage, at);
      return true;
    }
    if (e.type !== 'stage') return false;
    const outcome = oneOf(OUTCOMES, e.outcome);
    const seconds = num(e, 'seconds', 0, 7200), keys = num(e, 'keys', 0, 20_000), wpm = num(e, 'wpm', 0, 300, false), accuracy = num(e, 'accuracy', 0, 1, false);
    const kills = num(e, 'kills', 0, 1000), revives = num(e, 'revives', 0, 9);
    if (!outcome || seconds === null || keys === null || wpm === null || accuracy === null || kills === null || revives === null) return false;
    // Tab yang ditutup dilaporkan 'quit'. Kalau ternyata dibuka lagi dan diteruskan, hasil terakhir yang berlaku.
    this.db.prepare(`INSERT INTO stages VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT (run, stage) DO UPDATE SET
      outcome = excluded.outcome, seconds = excluded.seconds, keys = excluded.keys, wpm = excluded.wpm, accuracy = excluded.accuracy,
      kills = excluded.kills, revives = excluded.revives, at = excluded.at
      WHERE client = excluded.client AND at <= excluded.at`)
      .run(e.run, stage, client, difficulty, outcome, seconds, keys, wpm, accuracy, kills, revives, at);
    return true;
  }

  stats(days: number, now = Date.now()): Stats {
    const today = Math.floor((now + WIB) / DAY);
    // 24 jam terakhir: jam yang sedang berjalan dan 23 jam sebelumnya.
    const hour = Math.floor((now + WIB) / HOUR);
    const since = days === 1 ? (hour - 23) * HOUR - WIB : days > 0 ? (today - days + 1) * DAY - WIB : 0;
    const one = (sql: string) => this.db.prepare(sql).get(since) as Record<string, number>;
    const all = (sql: string) => this.db.prepare(sql).all(since) as Record<string, string | number | null>[];

    const runs = one('SELECT COUNT(*) AS n, COUNT(DISTINCT client) AS devices, MIN(at) AS first FROM runs WHERE at >= ?');
    const played = one(`SELECT TOTAL(seconds) AS seconds, COUNT(CASE WHEN stage = ${STAGE_COUNT} AND outcome = 'clear' THEN 1 END) AS finished FROM stages WHERE at >= ?`);

    const perStage = all(`SELECT stage, COUNT(*) AS plays, SUM(outcome = 'clear') AS clear, SUM(outcome = 'dead') AS dead, SUM(outcome = 'quit') AS quit,
      AVG(CASE WHEN keys >= 25 THEN wpm END) AS wpm, AVG(CASE WHEN keys >= 25 THEN accuracy END) AS accuracy,
      AVG(CASE WHEN outcome = 'clear' THEN seconds END) AS seconds FROM stages WHERE at >= ? GROUP BY stage`) as unknown as StageStat[];
    const perPlatform = all('SELECT platform, COUNT(DISTINCT client) AS devices, COUNT(*) AS runs, SUM(pwa) AS pwaRuns FROM runs WHERE at >= ? GROUP BY platform');
    const installs = all('SELECT platform, COUNT(*) AS n FROM installs WHERE at >= ? GROUP BY platform');
    const platforms = PLATFORMS.map((platform) => {
      const r = perPlatform.find((x) => x.platform === platform);
      return { platform, devices: Number(r?.devices ?? 0), runs: Number(r?.runs ?? 0), pwaRuns: Number(r?.pwaRuns ?? 0), installs: Number(installs.find((x) => x.platform === platform)?.n ?? 0) };
    });

    return {
      days,
      totals: { runs: runs.n, devices: runs.devices, installs: platforms.reduce((s, p) => s + p.installs, 0), finished: played.finished, seconds: played.seconds },
      timeline: days === 1 ? this.hourly(since, hour) : this.timeline(since, days || Math.max(7, today - Math.floor(((runs.first ?? now) + WIB) / DAY) + 1), today),
      stages: Array.from({ length: STAGE_COUNT }, (_, i) => perStage.find((s) => s.stage === i + 1) ?? { stage: i + 1, plays: 0, clear: 0, dead: 0, quit: 0, wpm: null, accuracy: null, seconds: null }),
      platforms,
      leaderboards: [0, 1, 2].map((d) => this.topScores(10, d, since)),
    };
  }

  /** Permainan per jam selama 24 jam. Jam kosong tetap ada. */
  private hourly(since: number, last: number): Stats['timeline'] {
    const rows = this.db.prepare(`SELECT (at + ${WIB}) / ${HOUR} AS hour, COUNT(*) AS n FROM runs WHERE at >= ? GROUP BY hour`).all(since) as { hour: number; n: number }[];
    const count = new Map(rows.map((r) => [r.hour, r.n]));
    const points = Array.from({ length: 24 }, (_, i) => last - 23 + i).map((h) => ({ key: new Date(h * HOUR).toISOString().slice(0, 13), runs: count.get(h) ?? 0 }));
    return { unit: 'hour', points };
  }

  /** Permainan per hari, atau per bulan kalau rentangnya panjang. Hari kosong tetap ada. */
  private timeline(since: number, span: number, today: number): Stats['timeline'] {
    const unit = span > 92 ? 'month' : 'day', len = unit === 'day' ? 10 : 7;
    const rows = this.db.prepare(`SELECT substr(date((at + ${WIB}) / 1000, 'unixepoch'), 1, ${len}) AS key, COUNT(*) AS n FROM runs WHERE at >= ? GROUP BY key`).all(since) as { key: string; n: number }[];
    const count = new Map(rows.map((r) => [r.key, r.n]));
    const keys = new Set<string>();
    for (let d = today - span + 1; d <= today; d++) keys.add(new Date(d * DAY).toISOString().slice(0, len));
    return { unit, points: [...keys].map((key) => ({ key, runs: count.get(key) ?? 0 })) };
  }
}
