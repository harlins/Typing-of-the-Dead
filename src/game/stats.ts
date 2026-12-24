/** Analitik mengetik — murni hitungan, tanpa DOM, supaya mudah dites. */

export interface LetterStat {
  n: number;
  err: number;
  /** Total jeda (ms) sebelum huruf ini berhasil ditekan. */
  ms: number;
}
export type LetterStats = Record<string, LetterStat>;

export interface Metrics {
  wpm: number;
  /** 0..1 */
  accuracy: number;
  /** 0..1, 1 = ritme sangat rata. */
  consistency: number;
  /** Median ms dari target siap sampai huruf pertama. */
  reaction: number;
  /** Indeks Ketik 0..100. */
  index: number;
  keys: number;
}

export interface Session extends Metrics {
  at: number;
  stage: number;
  difficulty: number;
  score: number;
}

/** Jeda lebih lama dari ini dianggap berhenti mengetik, bukan lambat. */
const PAUSE_MS = 2500;
const DECAY = 0.85;
/** Di bawah ini datanya terlalu sedikit untuk dicatat sebagai sesi. */
/** Bonus akhir stage: kecepatan yang bersih dari salah ketik paling menentukan. Server memakai rumus yang sama (stageBonus di server/store.ts). */
export const stageBonus = (m: { wpm: number; accuracy: number }) => Math.round(m.accuracy * 1000 + m.wpm * m.accuracy * 50);

export const MIN_KEYS = 25;

export const typingIndex = (wpm: number, accuracy: number, consistency: number): number =>
  Math.round(60 * Math.min(1, wpm / 100) + 25 * Math.max(0, (accuracy - 0.8) / 0.2) + 15 * consistency);

export const LEVELS = [
  { from: 0, name: 'Pemula' },
  { from: 25, name: 'Berkembang' },
  { from: 45, name: 'Lancar' },
  { from: 65, name: 'Mahir' },
  { from: 85, name: 'Master' },
] as const;
export const levelOf = (index: number) => LEVELS.findLast((l) => index >= l.from) ?? LEVELS[0];

const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / (a.length || 1);

export class TypingRecorder {
  hits = 0;
  misses = 0;
  letters: LetterStats = {};
  private gaps: number[] = [];
  private reactions: number[] = [];
  private last = 0;
  private readyAt: number | null = null;

  private letter(c: string): LetterStat {
    return (this.letters[c] ??= { n: 0, err: 0, ms: 0 });
  }

  /** Ada target yang bisa diketik dan pemain belum mulai kata baru. */
  ready(now: number) {
    this.readyAt ??= now;
  }
  /** Arena kosong / permainan dijeda: jangan hitung waktu tunggu. */
  idle() {
    this.readyAt = null;
    this.last = 0;
  }

  hit(c: string, now: number, first: boolean) {
    this.hits++;
    if (first) {
      if (this.readyAt !== null && now - this.readyAt < 6000) this.reactions.push(now - this.readyAt);
    } else if (this.last > 0 && now - this.last < PAUSE_MS) {
      const gap = now - this.last;
      this.gaps.push(gap);
      const l = this.letter(c);
      l.n++;
      l.ms += gap;
    }
    this.last = now;
  }

  /** expected: huruf yang seharusnya ditekan, kalau cuma ada satu kemungkinan. */
  miss(expected: string | null) {
    this.misses++;
    if (expected) this.letter(expected).err++;
  }

  completed(now: number) {
    this.readyAt = now;
  }

  metrics(): Metrics {
    const total = this.hits + this.misses;
    const g = this.gaps, avg = mean(g);
    const wpm = g.length > 0 ? 12000 / avg : 0; // 1 "kata" = 5 huruf
    const accuracy = total > 0 ? this.hits / total : 0;
    const sd = Math.sqrt(mean(g.map((v) => (v - avg) ** 2)));
    const consistency = g.length > 4 ? Math.max(0, 1 - sd / avg) : 0;
    const r = [...this.reactions].sort((a, b) => a - b);
    return { wpm, accuracy, consistency, reaction: r[Math.floor(r.length / 2)] ?? 0, index: total ? typingIndex(wpm, accuracy, consistency) : 0, keys: total };
  }
}

/** Gabungkan huruf sesi baru; data lama memudar supaya grafik mengikuti kemampuan terkini. */
export function mergeLetters(old: LetterStats, now: LetterStats): LetterStats {
  const out: LetterStats = {};
  for (const c of new Set([...Object.keys(old), ...Object.keys(now)])) {
    const a = old[c] ?? { n: 0, err: 0, ms: 0 }, b = now[c] ?? { n: 0, err: 0, ms: 0 };
    out[c] = { n: a.n * DECAY + b.n, err: a.err * DECAY + b.err, ms: a.ms * DECAY + b.ms };
  }
  return out;
}

export interface LetterScore {
  letter: string;
  ms: number;
  errorRate: number;
  /** 0 = lancar, makin besar makin lemah. */
  weakness: number;
}

export function letterScores(l: LetterStats): LetterScore[] {
  const rows = Object.entries(l).filter(([, s]) => s.n + s.err >= 4 && s.n > 0);
  if (rows.length === 0) return [];
  const avg = rows.reduce((s, [, v]) => s + v.ms, 0) / rows.reduce((s, [, v]) => s + v.n, 0);
  return rows.map(([letter, s]) => {
    const ms = s.ms / s.n, errorRate = s.err / (s.n + s.err);
    return { letter, ms, errorRate, weakness: Math.max(0, ms / avg - 1) + errorRate * 3 };
  });
}

export const weakLetters = (l: LetterStats, count = 4): LetterScore[] =>
  letterScores(l).filter((s) => s.weakness > 0.12).sort((a, b) => b.weakness - a.weakness).slice(0, count);

export interface Progress {
  sessions: number;
  from: Pick<Metrics, 'index' | 'wpm' | 'accuracy'>;
  to: Pick<Metrics, 'index' | 'wpm' | 'accuracy'>;
}

/** Bandingkan rata-rata sesi awal dengan sesi terakhir (maks. 3 sesi, tidak tumpang tindih). */
export function progress(s: readonly Session[]): Progress | null {
  if (s.length < 2) return null;
  const n = Math.min(3, Math.floor(s.length / 2));
  const avg = (a: readonly Session[]) => ({ index: mean(a.map((x) => x.index)), wpm: mean(a.map((x) => x.wpm)), accuracy: mean(a.map((x) => x.accuracy)) });
  return { sessions: s.length, from: avg(s.slice(0, n)), to: avg(s.slice(-n)) };
}
