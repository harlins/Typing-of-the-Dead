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
}

export interface Board {
  entries: ScoreEntry[];
  /** true kalau datang dari server, false kalau hanya skor di browser ini. */
  online: boolean;
}

/**
 * Alamat server skor, diatur saat build lewat VITE_SCORE_API,
 * mis. https://skor.contoh.com/api. Kosong berarti papan skor lokal saja.
 */
const API = (import.meta.env.VITE_SCORE_API ?? '').replace(/\/$/, '');
const TOP = 10;

const rank = (a: ScoreEntry[]) => [...a].sort((x, y) => y.score - x.score || x.at - y.at);

async function call(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(API + path, { ...init, signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  return res;
}

/** Kirim skor yang tertunda. Skor yang ditolak server (4xx) dibuang, sisanya dicoba lagi nanti. */
export async function flushScores(): Promise<void> {
  if (!API) return;
  for (const e of [...save.pending]) {
    try {
      await call('/scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(e) });
    } catch (err) {
      const status = (err as { status?: number }).status ?? 0;
      if (status < 400 || status >= 500 || status === 429) return;
    }
    save.pending = save.pending.filter((p) => p.id !== e.id);
    persist();
  }
}

export function submitScore(e: ScoreEntry): Promise<void> {
  save.scores = rank([...save.scores, e]).slice(0, 50);
  if (API) save.pending = [...save.pending, e].slice(-50);
  persist();
  return flushScores();
}

export async function loadBoard(): Promise<Board> {
  if (API) {
    try {
      const body = (await (await call(`/scores?limit=${TOP}`)).json()) as { scores: ScoreEntry[] };
      return { entries: body.scores, online: true };
    } catch {
      // Server tidak terjangkau: tampilkan skor lokal.
    }
  }
  return { entries: rank(save.scores).slice(0, TOP), online: false };
}
