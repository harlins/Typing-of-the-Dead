import { API, call, post } from './api';
import { persist, save } from './storage';

export interface ScoreEntry {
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
  /** Versi rumus skor; 2 = bonus kecepatan baru, angka ketikan rata-rata semua stage. */
  v?: number;
}

export interface Board {
  entries: ScoreEntry[];
  /** true kalau datang dari server, false kalau hanya skor di browser ini. */
  online: boolean;
}

const TOP = 10;

const rank = (a: ScoreEntry[]) => [...a].sort((x, y) => y.score - x.score || x.at - y.at);

/** Kirim skor yang tertunda. Skor yang isinya ditolak server dibuang, sisanya dicoba lagi nanti. */
export async function flushScores(): Promise<void> {
  if (!API) return;
  for (const e of [...save.pending]) {
    if (!(await post('/scores', e))) return;
    save.pending = save.pending.filter((p) => p.id !== e.id);
    persist();
  }
}

export function submitScore(e: ScoreEntry): Promise<void> {
  save.scores = [0, 1, 2].flatMap((d) => rank([...save.scores, e].filter((s) => s.difficulty === d)).slice(0, 20));
  if (API) save.pending = [...save.pending, e].slice(-50);
  persist();
  return flushScores();
}

/** Sepuluh besar satu tingkat kesulitan. */
export async function loadBoard(difficulty: number): Promise<Board> {
  if (API) {
    try {
      const body = (await (await call(`/scores?limit=${TOP}&difficulty=${difficulty}`)).json()) as { scores: ScoreEntry[] };
      return { entries: body.scores, online: true };
    } catch {
      // Server tidak terjangkau: tampilkan skor lokal.
    }
  }
  return { entries: rank(save.scores.filter((s) => s.difficulty === difficulty)).slice(0, TOP), online: false };
}
