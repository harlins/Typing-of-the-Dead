import { describe, expect, it } from 'vitest';
import { LEVEL, STAGES, bossPhrases, wordLength } from '../src/game/stages';
import { toKeys } from '../src/game/typing';
import { WordPicker } from '../src/game/words';

const avg = (list: string[]) => list.reduce((n, w) => n + toKeys(w).length, 0) / list.length;

/** Kata untuk satu stage, seperti di game: beberapa kata aktif sekaligus. */
function play(p: WordPicker, stage: number, difficulty: number, n = 35) {
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(p.pick({ ...wordLength(stage, difficulty), stage, active: out.slice(-3), shareChance: 0.35 }));
  return out;
}

describe('acak dan kesulitan', () => {
  it('mengulang stage memberi kata lain, juga setelah halaman dimuat ulang', () => {
    for (let stage = 0; stage < STAGES.length; stage++)
      for (let d = 0; d < LEVEL.length; d++) {
        const saved: string[] = [];
        const first = play(new WordPicker(Math.random, saved), stage, d);
        const again = play(new WordPicker(Math.random, JSON.parse(JSON.stringify(saved))), stage, d);
        expect(again.filter((w) => first.includes(w)).length, `stage ${stage + 1} tingkat ${d}`).toBeLessThanOrEqual(3);
      }
  });

  it('makin sulit, makin panjang katanya dan makin cepat zombienya di semua stage', () => {
    for (let d = 1; d < LEVEL.length; d++) {
      expect(LEVEL[d].speed).toBeGreaterThan(LEVEL[d - 1].speed);
      for (let stage = 0; stage < STAGES.length; stage++) {
        const words = (k: number) => avg(play(new WordPicker(), stage, k, 100));
        expect(words(d), `stage ${stage + 1}`).toBeGreaterThan(words(d - 1));
      }
    }
  });

  it('pembuka stage 1 selalu punya dua kata berawalan sama', () => {
    for (let d = 0; d < LEVEL.length; d++) {
      const p = new WordPicker(); // riwayatnya ikut terisi, seperti pemain yang sering mengulang
      for (let i = 0; i < 300; i++) {
        const o = { ...wordLength(0, d), stage: 0, twin: true };
        const a = p.pick({ ...o, active: [] }), b = p.pick({ ...o, active: [a] });
        expect(b.slice(0, 2)).toBe(a.slice(0, 2));
        expect(b).not.toBe(a);
      }
    }
  });

  it('frasa bos acak, sesuai jumlah nyawa, dan makin panjang di tingkat sulit', () => {
    for (const { boss } of STAGES) {
      const runs = LEVEL.map((_, d) => Array.from({ length: 40 }, () => bossPhrases(boss, d)));
      for (const r of runs) {
        for (const list of r) {
          expect(new Set(list).size).toBe(boss.lives);
          if (boss.finale) expect(list.at(-1)).toBe(boss.finale);
        }
        expect(new Set(r.map(String)).size).toBeGreaterThan(5);
      }
      const len = runs.map((r) => avg(r.flat()));
      expect(len[1]).toBeGreaterThan(len[0]);
      expect(len[2]).toBeGreaterThan(len[1]);
    }
  });
});
