import { expect, it } from 'vitest';
import { loadBoard, submitScore } from '../src/game/scores';

it('papan skor lokal dipisah per tingkat, dan skor tinggi di satu tingkat tidak menggusur tingkat lain', async () => {
  const add = (i: number, difficulty: number, score: number) => submitScore({ id: `skor-${difficulty}-${i}`, name: 'RAKA', score, stage: 1, difficulty, wpm: 40, accuracy: 1, index: 50, at: i });
  await add(0, 2, 5);
  for (let i = 0; i < 60; i++) await add(i, 0, 1000 + i);
  expect((await loadBoard(2)).entries.map((e) => e.score)).toEqual([5]);
  expect((await loadBoard(1)).entries).toEqual([]);
  expect((await loadBoard(0)).entries[0].score).toBe(1059);
});
