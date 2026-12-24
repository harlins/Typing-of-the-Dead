import { type LetterStats, type Session, type TypingRecorder, MIN_KEYS, mergeLetters } from './stats';
import type { ScoreEntry } from './scores';
import type { GameEvent } from './telemetry';

export interface Profile {
  sessions: Session[];
  letters: LetterStats;
}

interface Save {
  player: string;
  difficulty: number;
  muted: boolean;
  /** Stage tertinggi yang boleh dipilih (0-based). */
  unlocked: number;
  profiles: Record<string, Profile>;
  scores: ScoreEntry[];
  /** Skor yang belum terkirim ke server. */
  pending: ScoreEntry[];
  /** ID acak perangkat ini untuk statistik; dibuat saat event pertama. */
  client: string;
  /** Event statistik yang belum terkirim. */
  events: GameEvent[];
  /** Kata yang baru muncul, supaya permainan berikutnya memakai kata lain. */
  recentWords: string[];
  /** Permainan yang belum selesai, untuk tombol LANJUTKAN. */
  resume: Resume | null;
  /** Sudah dipasang sebagai aplikasi dari browser ini. */
  installed: boolean;
}

const KEY = 'typing-of-the-dead/v1';
const MAX_SESSIONS = 300;

const blank = (): Save => ({ player: '', difficulty: 1, muted: false, unlocked: 0, profiles: {}, scores: [], pending: [], client: '', events: [], recentWords: [], resume: null, installed: false });

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

function load(): Save {
  try {
    return { ...blank(), ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>) };
  } catch {
    return blank();
  }
}

export const save: Save = load();

export function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Mode privat / kuota penuh: permainan tetap jalan, hanya tidak tersimpan.
  }
}

export type Typed = Pick<Session, 'wpm' | 'accuracy' | 'index'>;

/** Keadaan permainan di awal sebuah stage, supaya bisa diteruskan setelah update memuat ulang halaman. */
export interface Checkpoint {
  stage: number;
  run: string;
  score: number;
  hp: number;
  combo: number;
  credits: number;
  /** Angka ketikan tiap stage yang sudah dimainkan. */
  typed?: Typed[];
}
/** Checkpoint yang bertahan walau tab ditutup. Hanya untuk pemain dan tingkat yang sama. */
export interface Resume extends Checkpoint {
  player: string;
  difficulty: number;
}

/** Catat posisi setelah sebuah stage tamat. */
export function keepResume(c: Checkpoint) {
  save.resume = { ...c, player: save.player, difficulty: save.difficulty };
  save.unlocked = Math.max(save.unlocked, c.stage);
  persist();
}

/** Permainan pemain ini yang bisa dilanjutkan; null kalau tidak ada atau datanya rusak. */
export function pendingResume(stages: number): Resume | null {
  const r = save.resume;
  const ok = r && r.player === save.player && Number.isInteger(r.stage) && r.stage > 0 && r.stage < stages && [0, 1, 2].includes(r.difficulty)
    && [r.score, r.hp, r.combo, r.credits].every(Number.isFinite) && r.hp > 0 && typeof r.run === 'string';
  return ok ? r : null;
}

/** Permainan ini sudah berakhir, jadi tidak bisa dilanjutkan lagi. */
export function endResume(run: string) {
  if (save.resume?.run !== run) return;
  save.resume = null;
  persist();
}

const CHECKPOINT = 'typing-of-the-dead/lanjut';

/** true kalau berhasil disimpan. Memakai sessionStorage: hanya berlaku untuk tab ini. */
export function keepCheckpoint(c: Checkpoint): boolean {
  try {
    sessionStorage.setItem(CHECKPOINT, JSON.stringify(c));
    return true;
  } catch {
    return false;
  }
}

/** Ambil sekaligus hapus, jadi memuat ulang sendiri tidak mengulang stage dari titik ini. */
export function takeCheckpoint(): Checkpoint | null {
  try {
    const raw = sessionStorage.getItem(CHECKPOINT);
    sessionStorage.removeItem(CHECKPOINT);
    return raw ? (JSON.parse(raw) as Checkpoint) : null;
  } catch {
    return null;
  }
}

export const profile = (name = save.player): Profile => (save.profiles[name] ??= { sessions: [], letters: {} });

export function recordSession(rec: TypingRecorder, stage: number, difficulty: number, score: number): Session | null {
  const m = rec.metrics();
  if (m.keys < MIN_KEYS) return null;
  const p = profile();
  const s: Session = { ...m, at: Date.now(), stage, difficulty, score };
  p.sessions.push(s);
  p.sessions = p.sessions.slice(-MAX_SESSIONS);
  p.letters = mergeLetters(p.letters, rec.letters);
  persist();
  return s;
}
