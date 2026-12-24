import { beforeEach, expect, it } from 'vitest';
import { endResume, keepResume, pendingResume, save } from '../src/game/storage';

const point = { stage: 3, run: 'run-aaaa1', score: 45_000, hp: 80, combo: 60, credits: 2, typed: [{ wpm: 50, accuracy: 0.9, index: 40 }] };
beforeEach(() => Object.assign(save, { player: 'RAKA', difficulty: 2, unlocked: 0, resume: null }));

it('menyimpan permainan beserta tingkatnya dan membuka stage', () => {
  keepResume(point);
  save.difficulty = 0;
  expect(pendingResume(5)).toMatchObject({ ...point, difficulty: 2 });
  expect(save.unlocked).toBe(3);
});
it('hanya untuk pemain yang sama', () => {
  keepResume(point);
  save.player = 'SARI';
  expect(pendingResume(5)).toBeNull();
});
it('dihapus oleh permainan yang sama saja', () => {
  keepResume(point);
  endResume('run-lain1');
  expect(pendingResume(5)).not.toBeNull();
  endResume(point.run);
  expect(pendingResume(5)).toBeNull();
});
it('mengabaikan data rusak', () => {
  for (const bad of [{ stage: 9 }, { stage: 0 }, { score: Number.NaN }, { hp: 0 }]) {
    keepResume({ ...point, ...bad });
    expect(pendingResume(5)).toBeNull();
  }
});
