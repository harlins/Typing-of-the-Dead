/**
 * Aturan mengetik — murni logika, tanpa rendering, supaya mudah dites.
 *
 * - Huruf pertama menembak SEMUA zombie yang katanya diawali huruf itu.
 * - Huruf berikutnya hanya menembak kandidat yang masih cocok; sisanya gugur
 *   dan harus diketik ulang dari awal.
 * - Huruf salah tidak menembak dan tidak menghapus progres.
 * - Target satu huruf (benda lemparan) bisa ditangkis kapan saja, juga di tengah kata;
 *   progres kata yang sedang diketik tidak hilang.
 * - Backspace melepas kuncian sehingga bisa pindah target.
 */

export interface Typeable {
  /** Huruf A–Z yang harus diketik (tanpa spasi). */
  readonly keys: string;
}

export type KeyResult<T> =
  | { type: 'miss' }
  | {
      type: 'hit';
      /** Semua target yang tertembak huruf ini. */
      hits: T[];
      /** Kandidat yang gugur karena hurufnya beda; progresnya kembali nol. */
      dropped: T[];
      /** Target yang katanya selesai oleh huruf ini. */
      completed: T | null;
      /** Target satu huruf yang tertangkis; juga ada di `hits`. */
      blocked: T[];
    };

export class TypingEngine<T extends Typeable> {
  buffer = '';
  candidates: T[] = [];

  /** Target tunggal kalau sudah pasti, selain itu null. */
  get locked(): T | null {
    return this.candidates.length === 1 ? this.candidates[0] : null;
  }

  progressOf(t: T): number {
    return this.candidates.includes(t) ? this.buffer.length : 0;
  }

  press(letter: string, active: readonly T[]): KeyResult<T> {
    const at = this.buffer.length;
    const blocked = active.filter((t) => t.keys === letter);
    const pool = at > 0 ? this.candidates : active.filter((t) => t.keys.length > 1);
    const hits = pool.filter((t) => t.keys[at] === letter);
    if (hits.length === 0) return blocked.length > 0 ? { type: 'hit', hits: blocked, dropped: [], completed: null, blocked } : { type: 'miss' };

    const dropped = this.candidates.filter((t) => !hits.includes(t));
    this.buffer += letter;
    this.candidates = hits;

    const completed = hits.find((t) => t.keys.length === this.buffer.length) ?? null;
    if (completed) {
      dropped.push(...hits.filter((t) => t !== completed));
      this.clear();
    }
    return { type: 'hit', hits: [...hits, ...blocked], dropped, completed, blocked };
  }

  /** Backspace. Mengembalikan target yang tadinya terkunci. */
  clear(): T[] {
    const released = this.candidates;
    this.buffer = '';
    this.candidates = [];
    return released;
  }

  /** Target hilang dari arena (mati, kabur). */
  remove(t: T): void {
    if (!this.candidates.includes(t)) return;
    this.candidates = this.candidates.filter((c) => c !== t);
    if (this.candidates.length === 0) this.buffer = '';
  }
}

export const toKeys = (word: string): string => word.toUpperCase().replace(/[^A-Z]/g, '');
