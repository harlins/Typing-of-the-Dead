// @vitest-environment node
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGameServer } from '../server/server';
import { Store, stageBonus } from '../server/store';
import { stageBonus as gameBonus } from '../src/game/stats';
import { platformOf } from '../src/game/telemetry';

const entry = (o = {}) => ({ id: 'abcdef12-0', name: 'raka', score: 1200, stage: 2, difficulty: 1, wpm: 42.5, accuracy: 0.95, index: 55, at: 1_760_000_000_000, ...o });
let server: Server, site: string, base: string;

beforeAll(async () => {
  server = createGameServer({ db: ':memory:', origins: ['https://game.example'], base: '/totd', perMinute: 8 });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  base = `${site}/totd/api/scores`;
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
  it('memisahkan papan skor per tingkat kesulitan', async () => {
    const s = new Store(':memory:');
    [0, 1, 2, 1].forEach((difficulty, i) => s.addScore(entry({ id: `abcdef12-${i}`, score: 100 * (i + 1), difficulty })));
    expect(s.topScores(10, 1).map((e) => e.score)).toEqual([400, 200]);
    expect(s.topScores(10).map((e) => e.score)).toEqual([400, 300, 200, 100]);
    expect(s.stats(0).leaderboards.map((b) => b.map((e) => e.score))).toEqual([[100], [400, 200], [300]]);
    const { scores } = (await (await fetch(`${base}?difficulty=2`)).json()) as { scores: unknown[] };
    expect(scores).toEqual([]);
    expect((await fetch(`${base}?difficulty=9`)).status).toBe(400);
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

describe('path /totd', () => {
  it('menyajikan dashboard dan API, dengan atau tanpa awalan yang dipotong nginx', async () => {
    for (const path of ['/totd', '/totd/', '/totd?days=1', '/totd?days=7', '/']) {
      const res = await fetch(site + path);
      expect(res.headers.get('content-type')).toContain('text/html');
      expect(await res.text()).toContain('Analisis per level');
    }
    for (const path of ['/totd/api/health', '/api/health', '/totd/api/stats', '/totd/assets/icon.png']) expect((await fetch(site + path)).status).toBe(200);
    for (const path of ['/totdx', '/totd/lain', '/totd/assets/../server.ts']) expect((await fetch(site + path)).status).toBe(404);
  });
  it('menerima event dan menolak amplop yang rusak', async () => {
    const send = (body: unknown) => fetch(`${site}/totd/api/events`, { method: 'POST', headers: { 'X-Real-IP': '10.0.0.20' }, body: JSON.stringify(body) });
    const ok = await send({ client: 'perangkat-1', platform: 'android', events: [{ type: 'install', at: Date.now() }, { type: 'aneh' }] });
    expect([ok.status, await ok.json()]).toEqual([202, { saved: 1 }]);
    expect((await send({ client: 'perangkat-1', platform: 'kulkas', events: [] })).status).toBe(422);
    expect((await send({ client: '<script>', platform: 'web', events: [] })).status).toBe(422);
  });
});

describe('statistik', () => {
  const DAY = 86_400_000;
  const now = Date.UTC(2026, 11, 24, 3); // 10.00 WIB
  const play = (run: string, at = now, o = {}) => ({ type: 'play', run, stage: 1, difficulty: 1, pwa: false, at, ...o });
  const stage = (run: string, n: number, outcome: string, at = now, o = {}) => ({ type: 'stage', run, stage: n, difficulty: 1, outcome, seconds: 100, keys: 200, wpm: 40, accuracy: 0.9, kills: 20, revives: 0, at, ...o });
  const send = (s: Store, client: string, platform: string, ...events: unknown[]) => s.addEvents({ client, platform, events }, now);

  it('menghitung permainan, perangkat, pemasangan, dan hasil per level', () => {
    const s = new Store(':memory:');
    send(s, 'client-aa', 'android', play('run-aaaa1'), play('run-aaaa2', now, { pwa: true }), stage('run-aaaa1', 1, 'clear', now, { seconds: 80 }), stage('run-aaaa1', 2, 'dead', now, { wpm: 60 }), { type: 'install', at: now }, { type: 'install', at: now });
    send(s, 'client-bb', 'ios', play('run-bbbb1'), stage('run-bbbb1', 1, 'quit', now, { keys: 3, wpm: 0 }));
    const r = s.stats(7, now);
    expect(r.totals).toEqual({ runs: 3, devices: 2, installs: 1, finished: 0, seconds: 280 });
    expect(r.stages[0]).toMatchObject({ plays: 2, clear: 1, dead: 0, quit: 1, wpm: 40, seconds: 80 });
    expect(r.stages[1]).toMatchObject({ plays: 1, dead: 1, seconds: null });
    expect(r.platforms).toEqual([
      { platform: 'android', devices: 1, runs: 2, pwaRuns: 1, installs: 1 },
      { platform: 'ios', devices: 1, runs: 1, pwaRuns: 0, installs: 0 },
      { platform: 'web', devices: 0, runs: 0, pwaRuns: 0, installs: 0 },
    ]);
  });
  it('hasil akhir menimpa laporan tab ditutup, dan kiriman ulang tidak dobel', () => {
    const s = new Store(':memory:');
    send(s, 'client-aa', 'web', play('run-aaaa1'), stage('run-aaaa1', 5, 'quit', now - 9000));
    send(s, 'client-aa', 'web', play('run-aaaa1'), stage('run-aaaa1', 5, 'clear'));
    send(s, 'client-aa', 'web', stage('run-aaaa1', 5, 'quit', now - 9000));
    send(s, 'client-zz', 'web', stage('run-aaaa1', 5, 'dead'));
    const r = s.stats(7, now);
    expect(r.totals).toMatchObject({ runs: 1, finished: 1 });
    expect(r.stages[4]).toMatchObject({ plays: 1, clear: 1 });
  });
  it('mengelompokkan hari menurut WIB dan mengisi hari kosong', () => {
    const s = new Store(':memory:');
    // 23 Des 18.00 UTC sudah 24 Des 01.00 WIB; 23 Des 16.00 UTC masih 23 Des.
    send(s, 'client-aa', 'web', play('run-aaaa1', Date.UTC(2026, 11, 23, 18)), play('run-aaaa2', Date.UTC(2026, 11, 23, 16)), play('run-aaaa3', now - 10 * DAY));
    const t = s.stats(7, now).timeline;
    expect(t.points.map((p) => p.key)).toEqual(['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']);
    expect(t.points.map((p) => p.runs)).toEqual([0, 0, 0, 0, 0, 1, 1]);
    expect(s.stats(0, now).totals.runs).toBe(3);
    send(s, 'client-aa', 'web', play('run-aaaa4', now - 200 * DAY));
    expect(s.stats(0, now).timeline).toMatchObject({ unit: 'month' });
    expect(s.stats(0, now).timeline.points).toHaveLength(7);
  });
  it('24 jam terakhir dihitung per jam WIB, melewati tengah malam', () => {
    const s = new Store(':memory:'), at = now + 25 * 60_000; // 10.25 WIB
    s.addEvents({ client: 'client-aa', platform: 'web', events: [play('run-aaaa1', at), play('run-aaaa2', now), play('run-aaaa3', now - 23 * 3_600_000), play('run-aaaa4', now - 23 * 3_600_000 - 1), stage('run-aaaa4', 1, 'clear', now - DAY)] }, at);
    const r = s.stats(1, at), p = r.timeline.points;
    expect(r.timeline.unit).toBe('hour');
    expect(p).toHaveLength(24);
    expect([p[0], p[22], p[23]]).toEqual([{ key: '2026-12-23T11', runs: 1 }, { key: '2026-12-24T09', runs: 0 }, { key: '2026-12-24T10', runs: 2 }]);
    expect(r.totals).toMatchObject({ runs: 3, seconds: 0 });
  });
  it('skor dari game lama dihitung ulang dengan bonus kecepatan baru', () => {
    const s = new Store(':memory:');
    const old = (id: string, o = {}) => ({ id, name: 'RAKA', score: 5000, stage: 2, difficulty: 1, wpm: 60.1, accuracy: 0.95, index: 50, at: now, ...o });
    // Skornya bisa tiba lebih dulu daripada hasil stage-nya.
    s.addScore(old('skor-lama-1'));
    s.addScore(old('skor-tanpa-data', { accuracy: 0.5 }));
    s.addScore(old('skor-baru-1', { v: 2 }));
    expect(s.topScores(9).map((e) => e.score)).toEqual([5000, 5000, 5000]);
    send(s, 'client-aa', 'web', play('run-aaaa1'), stage('run-aaaa1', 1, 'clear', now, { wpm: 40, accuracy: 0.9 }), stage('run-aaaa1', 2, 'dead', now, { wpm: 60.12, accuracy: 0.95 }));
    const get = (id: string) => s.topScores(9).find((e) => e.id === id)!;
    // Hanya stage yang tamat yang dapat bonus: 900 + 40*10 menjadi 900 + 40*0.9*50.
    expect(get('skor-lama-1')).toMatchObject({ score: 5000 + 1400, wpm: 50.1 });
    expect(get('skor-lama-1').accuracy).toBeCloseTo(0.925);
    expect([get('skor-tanpa-data').score, get('skor-baru-1').score]).toEqual([5000, 5000]);
    send(s, 'client-aa', 'web', { type: 'install', at: now });
    expect(get('skor-lama-1').score).toBe(6400);
    for (const m of [{ wpm: 53.3, accuracy: 0.917 }, { wpm: 82, accuracy: 0.96 }]) expect(stageBonus(m)).toBe(gameBonus(m));
  });
  it('mengenali perangkat, termasuk iPad yang mengaku Mac', () => {
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';
    expect(platformOf('Mozilla/5.0 (Linux; Android 15; Pixel 9)', 5)).toBe('android');
    expect(platformOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5)).toBe('ios');
    expect(platformOf(mac, 5)).toBe('ios');
    expect(platformOf(mac, 0)).toBe('web');
  });
});
