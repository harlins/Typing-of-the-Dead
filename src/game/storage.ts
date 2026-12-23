import { type LetterStats, type Session, type TypingRecorder, MIN_KEYS, mergeLetters } from './stats';
import type { ScoreEntry } from './scores';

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
}

const KEY = 'typing-of-the-dead/v1';
const MAX_SESSIONS = 300;

const blank = (): Save => ({ player: '', difficulty: 1, muted: false, unlocked: 0, profiles: {}, scores: [], pending: [] });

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
