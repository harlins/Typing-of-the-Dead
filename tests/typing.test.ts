import { describe, expect, it } from 'vitest';
import { TypingEngine, toKeys } from '../src/game/typing';
import { THEME_WORDS, WORDS, WordPicker } from '../src/game/words';

const z = (word: string) => ({ word, keys: toKeys(word) });

describe('TypingEngine', () => {
  const apel = z('APEL');
  const apung = z('APUNG');
  const pisang = z('PISANG');
  const all = [apel, apung, pisang];

  const type = (e: TypingEngine<ReturnType<typeof z>>, s: string, active = all) => [...s].map((c) => e.press(c, active));

  it('menembak semua zombie dengan awalan yang sama', () => {
    const e = new TypingEngine<ReturnType<typeof z>>();
    const [a, p] = type(e, 'AP');
    expect(a).toMatchObject({ type: 'hit', hits: [apel, apung], dropped: [] });
    expect(p).toMatchObject({ type: 'hit', hits: [apel, apung], dropped: [] });
    expect(e.locked).toBeNull();
  });

  it('huruf ketiga menentukan target dan mereset yang lain', () => {
    const e = new TypingEngine<ReturnType<typeof z>>();
    type(e, 'AP');
    expect(e.press('E', all)).toMatchObject({ type: 'hit', hits: [apel], dropped: [apung] });
    expect(e.locked).toBe(apel);
    expect(e.progressOf(apung)).toBe(0);
    expect(e.progressOf(apel)).toBe(3);
  });

  it('huruf salah tidak menembak dan huruf itu bisa diulang', () => {
    const e = new TypingEngine<ReturnType<typeof z>>();
    type(e, 'AP');
    expect(e.press('X', all)).toEqual({ type: 'miss' });
    expect(e.buffer).toBe('AP');
    expect(e.press('U', all)).toMatchObject({ type: 'hit', hits: [apung], dropped: [apel] });
  });

  it('setelah APEL selesai, APUNG harus diketik dari awal', () => {
    const e = new TypingEngine<ReturnType<typeof z>>();
    expect(type(e, 'APEL').at(-1)).toMatchObject({ completed: apel });
    expect(e.buffer).toBe('');
    const rest = [apung, pisang];
    expect(e.press('U', rest)).toEqual({ type: 'miss' });
    expect(type(e, 'APUNG', rest).at(-1)).toMatchObject({ completed: apung });
  });

  it('target terkunci: huruf awal kata lain tidak menembak sampai backspace', () => {
    const e = new TypingEngine<ReturnType<typeof z>>();
    type(e, 'APE');
    expect(e.press('P', all)).toEqual({ type: 'miss' });
    expect(e.clear()).toEqual([apel]);
    expect(e.press('P', all)).toMatchObject({ type: 'hit', hits: [pisang] });
  });

  it('melepas buffer saat kandidat terakhir hilang', () => {
    const e = new TypingEngine<ReturnType<typeof z>>();
    type(e, 'AP');
    e.remove(apel);
    expect(e.buffer).toBe('AP');
    e.remove(apung);
    expect(e.buffer).toBe('');
  });

  it('benda lemparan bisa ditangkis di tengah kata tanpa menghapus progres', () => {
    const e = new TypingEngine<ReturnType<typeof z>>(), sandal = z('S'), withSandal = [...all, sandal];
    type(e, 'APE', withSandal);
    expect(e.press('S', withSandal)).toEqual({ type: 'hit', hits: [sandal], dropped: [], completed: null, blocked: [sandal] });
    expect([e.buffer, e.locked]).toEqual(['APE', apel]);
    expect(e.press('L', all)).toMatchObject({ completed: apel, blocked: [] });
  });

  it('huruf lemparan yang sama dengan huruf berikutnya mengenai keduanya', () => {
    const e = new TypingEngine<ReturnType<typeof z>>(), pai = z('E');
    type(e, 'AP', [...all, pai]);
    expect(e.press('E', [...all, pai])).toMatchObject({ hits: [apel, pai], dropped: [apung], blocked: [pai] });
    expect(e.locked).toBe(apel);
  });

  it('spasi pada frasa bos tidak perlu diketik', () => {
    expect(toKeys('Tutup laptop!')).toBe('TUTUPLAPTOP');
  });
});

describe('WordPicker', () => {
  it('hanya berisi A–Z dan cukup banyak untuk tiap panjang', () => {
    for (const w of [...WORDS, ...THEME_WORDS.flat()]) expect(w).toMatch(/^[A-Z]{3,}$/);
    for (let n = 3; n <= 10; n++) expect(WORDS.filter((w) => w.length === n).length).toBeGreaterThan(20);
  });

  it('tidak pernah memberi kata yang jadi awalan kata aktif lain', () => {
    const p = new WordPicker();
    for (let i = 0; i < 400; i++) {
      const active: string[] = [];
      for (let k = 0; k < 6; k++) {
        const w = p.pick({ min: 3, max: 6, stage: i % 5, active, shareChance: 0.5 });
        expect(active.some((a) => a.startsWith(w) || w.startsWith(a))).toBe(false);
        active.push(w);
      }
    }
  });

  it('memunculkan awalan kembar saat diminta', () => {
    for (let i = 0; i < 50; i++) expect(new WordPicker().pick({ min: 4, max: 6, stage: 0, active: ['APEL'], shareChance: 1 })[0]).toBe('A');
  });

  it('huruf lemparan langka, tidak ada di kata yang tampil, dan berbeda satu sama lain', () => {
    const p = new WordPicker(), seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const active: string[] = [];
      for (let k = 0; k < 7; k++) active.push(p.pick({ min: 4, max: 9, stage: i % 5, active }));
      for (let k = 0; k < 3; k++) {
        const c = p.letter(active);
        expect(c).toMatch(/^[QXZVFYW]$/);
        if (k < 2) expect(active.some((w) => w.includes(c))).toBe(false);
        expect(active).not.toContain(c);
        active.push(c);
        seen.add(c);
      }
    }
    expect(seen.size).toBeGreaterThan(5);
  });

  it('menghindari huruf yang sedang diketik', () => {
    const p = new WordPicker();
    for (let i = 0; i < 100; i++) expect(p.pick({ min: 4, max: 6, stage: 0, active: [], avoidFirst: 'K' })[0]).not.toBe('K');
  });
});
