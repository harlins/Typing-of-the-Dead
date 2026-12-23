// @vitest-environment node
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createScoreServer } from '../server/server';

const entry = (o = {}) => ({ id: 'abcdef12-0', name: 'raka', score: 1200, stage: 2, difficulty: 1, wpm: 42.5, accuracy: 0.95, index: 55, at: 1_760_000_000_000, ...o });
let server: Server, base: string;

beforeAll(async () => {
  server = createScoreServer({ db: ':memory:', origins: ['https://game.example'], perMinute: 8 });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/scores`;
});
afterAll(() => server.close());

const post = (body: unknown, headers = {}) => fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

describe('server skor', () => {
  it('menyimpan, mengurutkan, dan tidak menggandakan kiriman ulang', async () => {
    expect((await post(entry())).status).toBe(201);
    expect((await post(entry())).status).toBe(201);
    expect((await post(entry({ id: 'abcdef12-1', name: 'SARI', score: 9000 }))).status).toBe(201);
    const { scores } = (await (await fetch(base)).json()) as { scores: { name: string }[] };
    expect(scores.map((s) => s.name)).toEqual(['SARI', 'RAKA']);
  });
  it('menolak data tidak wajar', async () => {
    expect((await post(entry({ name: '<b>x</b>' }))).status).toBe(422);
    expect((await post(entry({ score: 1e12 }))).status).toBe(422);
    expect((await post('{rusak')).status).toBe(400);
    expect((await post('x'.repeat(5000))).status).toBe(413);
  });
  it('CORS hanya untuk origin yang didaftarkan', async () => {
    const ok = await fetch(base, { headers: { Origin: 'https://game.example' } });
    const no = await fetch(base, { headers: { Origin: 'https://lain.example' } });
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://game.example');
    expect(no.headers.get('access-control-allow-origin')).toBeNull();
  });
  it('membatasi kiriman per IP', async () => {
    const codes = [];
    for (let i = 0; i < 9; i++) codes.push((await post(entry(), { 'X-Real-IP': '10.0.0.9' })).status);
    expect(codes.at(-1)).toBe(429);
    expect((await post(entry(), { 'X-Real-IP': '10.0.0.10' })).status).toBe(201);
  });
});
