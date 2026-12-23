import { describe, expect, it } from 'vitest';
import { type Session, TypingRecorder, levelOf, mergeLetters, progress, typingIndex, weakLetters } from '../src/game/stats';

function typeAt(gap: number, words: string[], missEvery = 0) {
  const r = new TypingRecorder();
  let t = 1000, k = 0;
  for (const w of words) {
    r.ready(t);
    t += 500;
    [...w].forEach((c, i) => {
      if (missEvery && ++k % missEvery === 0) r.miss(c);
      r.hit(c, t, i === 0);
      t += gap;
    });
    r.completed(t);
  }
  return r.metrics();
}
const words = Array(10).fill('PISANG') as string[];

describe('TypingRecorder', () => {
  it('200 ms per huruf = 60 WPM, ritme rata, akurasi penuh', () => {
    const m = typeAt(200, words);
    expect(m.wpm).toBeCloseTo(60);
    expect(m.accuracy).toBe(1);
    expect(m.consistency).toBeCloseTo(1);
    expect(m.index).toBe(76);
  });
  it('jeda antar kata dan jeda panjang tidak menurunkan WPM', () => {
    const r = new TypingRecorder();
    r.hit('A', 0, true);
    r.hit('B', 200, false);
    r.hit('C', 400, false);
    r.hit('D', 9000, false);
    expect(r.metrics().wpm).toBeCloseTo(60, 0);
  });
  it('salah ketik menurunkan akurasi dan indeks', () => {
    const m = typeAt(200, words, 10);
    expect(m.accuracy).toBeCloseTo(60 / 66);
    expect(m.index).toBeLessThan(76);
  });
  it('sesi kosong tidak menghasilkan NaN', () => {
    expect(new TypingRecorder().metrics()).toEqual({ wpm: 0, accuracy: 0, consistency: 0, reaction: 0, index: 0, keys: 0 });
  });
});

describe('indeks dan kemajuan', () => {
  it('berada di 0..100 dan punya level', () => {
    expect(typingIndex(0, 0.5, 0)).toBe(0);
    expect(typingIndex(150, 1, 1)).toBe(100);
    expect(levelOf(0).name).toBe('Pemula');
    expect(levelOf(100).name).toBe('Master');
  });
  it('membandingkan sesi awal dan akhir', () => {
    const s = [20, 22, 24, 40, 42, 44].map((index) => ({ index, wpm: index, accuracy: 0.9 }) as Session);
    expect(progress(s)).toMatchObject({ sessions: 6, from: { index: 22 }, to: { index: 42 } });
    expect(progress(s.slice(0, 1))).toBeNull();
  });
  it('menemukan huruf lemah', () => {
    const ok = { n: 20, err: 0, ms: 20 * 180 };
    const l = mergeLetters({}, { A: ok, B: ok, C: ok, Q: { n: 10, err: 5, ms: 10 * 500 } });
    expect(weakLetters(l).map((x) => x.letter)).toEqual(['Q']);
  });
});
