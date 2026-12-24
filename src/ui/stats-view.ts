import { type LetterStats, type Session, letterScores, levelOf, progress, weakLetters } from '../game/stats';
import type { Board, ScoreEntry } from '../game/scores';
import { el } from './hud';

const NS = 'http://www.w3.org/2000/svg';
function svg(tag: string, attrs: Record<string, string | number>, text?: string): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  return e;
}

export const DIFFICULTY = ['Mudah', 'Normal', 'Sulit'];
const pct = (v: number) => `${Math.round(v * 100)}%`;
const date = (t: number) => new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
const time = (t: number) => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const signed = (v: number, unit = '') => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v)}${unit}`;

interface Metric {
  key: 'index' | 'wpm' | 'accuracy';
  name: string;
  value: (s: Session) => number;
  show: (v: number) => string;
  range: (max: number, min: number) => [number, number];
}
const METRICS: Metric[] = [
  { key: 'index', name: 'Indeks', value: (s) => s.index, show: (v) => String(Math.round(v)), range: () => [0, 100] },
  { key: 'wpm', name: 'WPM', value: (s) => s.wpm, show: (v) => String(Math.round(v)), range: (max) => [0, Math.max(40, Math.ceil(max / 20) * 20)] },
  { key: 'accuracy', name: 'Akurasi', value: (s) => s.accuracy * 100, show: (v) => `${Math.round(v)}%`, range: (_, min) => [Math.min(80, Math.floor(min / 20) * 20), 100] },
];

function lineChart(sessions: readonly Session[], m: Metric): HTMLElement {
  const W = 620, H = 210, L = 38, R = 46, T = 14, B = 26;
  const vals = sessions.map(m.value);
  const [lo, hi] = m.range(Math.max(...vals), Math.min(...vals));
  const x = (i: number) => (sessions.length === 1 ? (L + W - R) / 2 : L + (i / (sessions.length - 1)) * (W - L - R));
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${m.name} per sesi, dari ${m.show(vals[0])} ke ${m.show(vals.at(-1)!)}` });
  for (let i = 0; i <= 4; i++) {
    const v = lo + ((hi - lo) * i) / 4;
    s.append(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), svg('text', { x: L - 8, y: y(v) + 4, class: 'tick', 'text-anchor': 'end' }, m.show(v)));
  }
  const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  if (vals.length > 1) {
    s.append(svg('polygon', { points: `${x(0)},${y(lo)} ${pts.join(' ')} ${x(vals.length - 1)},${y(lo)}`, class: 'wash' }), svg('polyline', { points: pts.join(' '), class: 'line' }));
  }
  if (vals.length <= 24) vals.forEach((v, i) => s.append(svg('circle', { cx: x(i), cy: y(v), r: 4, class: 'dot' })));
  const last = vals.length - 1;
  s.append(svg('circle', { cx: x(last), cy: y(vals[last]), r: 5.5, class: 'dot' }), svg('text', { x: x(last) + 11, y: y(vals[last]) + 5, class: 'end' }, m.show(vals[last])));
  s.append(svg('text', { x: x(0), y: H - 6, class: 'tick', 'text-anchor': vals.length > 1 ? 'start' : 'middle' }, date(sessions[0].at)));
  if (vals.length > 1) s.append(svg('text', { x: x(last), y: H - 6, class: 'tick', 'text-anchor': 'end' }, date(sessions[last].at)));

  const cross = svg('line', { y1: T, y2: H - B, class: 'cross', visibility: 'hidden' }), mark = svg('circle', { r: 6, class: 'dot', visibility: 'hidden' });
  s.append(cross, mark);
  const tip = el('div', 'tooltip');
  tip.hidden = true;
  const box = el('div', 'chart', s as unknown as Node, tip);
  const move = (e: PointerEvent) => {
    const r = s.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = sessions.length === 1 ? 0 : Math.max(0, Math.min(last, Math.round(((px - L) / (W - L - R)) * last)));
    for (const n of [cross, mark]) n.setAttribute('visibility', 'visible');
    cross.setAttribute('x1', String(x(i)));
    cross.setAttribute('x2', String(x(i)));
    mark.setAttribute('cx', String(x(i)));
    mark.setAttribute('cy', String(y(vals[i])));
    tip.hidden = false;
    tip.replaceChildren(el('b', '', `${m.name} ${m.show(vals[i])}`), `Stage ${sessions[i].stage + 1} · ${time(sessions[i].at)}`);
    tip.style.left = `${Math.min(82, Math.max(18, (x(i) / W) * 100))}%`;
  };
  s.addEventListener('pointermove', move as EventListener);
  s.addEventListener('pointerleave', () => {
    tip.hidden = true;
    for (const n of [cross, mark]) n.setAttribute('visibility', 'hidden');
  });
  return box;
}

/** Peta panas keyboard: makin terang makin perlu dilatih. */
function keyboard(letters: LetterStats): HTMLElement {
  const by = new Map(letterScores(letters).map((s) => [s.letter, s]));
  const box = el('div', 'heat');
  for (const r of ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']) {
    const line = el('div');
    for (const c of r) {
      const s = by.get(c);
      const step = s ? Math.min(4, Math.floor(s.weakness / 0.18)) : -1;
      const k = el('span', s ? `h${step}` : 'none', c);
      k.tabIndex = 0;
      const info = s ? `${c}: ${Math.round(s.ms)} ms, salah ${pct(s.errorRate)}` : `${c}: data belum cukup`;
      k.setAttribute('aria-label', info);
      k.dataset.info = info;
      line.append(k);
    }
    box.append(line);
  }
  const scale = el('p', 'scale', 'Lancar ', ...[0, 1, 2, 3, 4].map((i) => el('i', `h${i}`)), ' Perlu dilatih');
  return el('div', '', box, scale);
}

const tile = (label: string, value: string, delta?: string, good?: boolean) =>
  el('div', 'tile', el('span', '', label), el('b', '', value), ...(delta ? [el('small', good === undefined ? '' : good ? 'up' : 'down', delta)] : []));

export function statsView(player: string, sessions: readonly Session[], letters: LetterStats): Node[] {
  const head = el('h2', '', `Kemajuan ${player}`);
  if (sessions.length === 0)
    return [head, el('p', 'empty', 'Belum ada sesi yang tercatat. Mainkan satu stage dulu, lalu lihat Indeks Ketikmu di sini.')];

  const last = sessions.at(-1)!, p = progress(sessions);
  const gain = p ? Math.round(p.to.index) - Math.round(p.from.index) : 0;
  const hero = el('div', 'hero',
    el('div', 'big', el('b', '', String(last.index)), el('span', '', `Indeks Ketik · ${levelOf(last.index).name}`)),
    el('p', '', p
      ? gain > 0 ? `Naik ${gain} poin sejak sesi pertamamu. Kecepatan ${Math.round(p.from.wpm)} → ${Math.round(p.to.wpm)} WPM, akurasi ${pct(p.from.accuracy)} → ${pct(p.to.accuracy)}.`
        : gain < 0 ? `Turun ${-gain} poin dari sesi awal. Wajar kalau stage atau tingkat kesulitannya naik.` : 'Masih sama dengan sesi awalmu. Coba latih huruf yang paling terang di bawah.'
      : 'Ini titik awalmu. Main lagi untuk melihat perubahannya.'));

  const tiles = el('div', 'tiles',
    tile('Kecepatan', `${Math.round(last.wpm)} WPM`, p ? `${signed(Math.round(p.to.wpm - p.from.wpm))} sejak awal` : undefined, p ? p.to.wpm >= p.from.wpm : undefined),
    tile('Akurasi', pct(last.accuracy), p ? `${signed(Math.round((p.to.accuracy - p.from.accuracy) * 100), ' poin')} sejak awal` : undefined, p ? p.to.accuracy >= p.from.accuracy : undefined),
    tile('Ritme', pct(last.consistency), 'makin tinggi makin rata'),
    tile('Reaksi', `${(last.reaction / 1000).toFixed(1).replace('.', ',')} dtk`, 'sampai huruf pertama'));

  const holder = el('div');
  const tabs = el('div', 'tabs');
  const show = (m: Metric) => {
    holder.replaceChildren(lineChart(sessions.slice(-60), m));
    [...tabs.children].forEach((b, i) => b.setAttribute('aria-pressed', String(METRICS[i] === m)));
  };
  for (const m of METRICS) {
    const b = el('button', '', m.name);
    b.type = 'button';
    b.addEventListener('click', () => show(m));
    tabs.append(b);
  }
  show(METRICS[0]);

  const weak = weakLetters(letters);
  const note = el('p', '', weak.length > 0 ? `Latih dulu: ${weak.map((w) => w.letter).join(', ')}. Kata dengan huruf ini akan lebih sering muncul di game.` : 'Belum ada huruf yang menonjol lemah.');

  const table = el('table');
  table.append(el('thead', '', el('tr', '', ...['Waktu', 'Stage', 'Tingkat', 'Indeks', 'WPM', 'Akurasi'].map((h) => el('th', '', h)))));
  table.append(el('tbody', '', ...[...sessions].reverse().slice(0, 30).map((s) =>
    el('tr', '', ...[time(s.at), String(s.stage + 1), DIFFICULTY[s.difficulty], String(s.index), String(Math.round(s.wpm)), pct(s.accuracy)].map((v) => el('td', '', v))))));

  return [
    head, hero, tiles,
    el('section', '', el('div', 'row', el('h3', '', 'Per sesi'), tabs), holder),
    el('section', '', el('h3', '', 'Huruf demi huruf'), keyboard(letters), note),
    el('details', '', el('summary', '', 'Lihat semua angka'), el('div', 'scroll', table)),
    el('details', '', el('summary', '', 'Cara menghitung indeks'), el('p', '', '60 poin dari kecepatan (penuh di 100 WPM), 25 poin dari akurasi di atas 80%, dan 15 poin dari ritme. WPM dihitung hanya saat sebuah kata sedang diketik, jadi waktu mencari zombie tidak ikut dihitung.')),
  ];
}

/** Lima besar untuk layar menu; di ponsel hanya tiga yang tampil. */
export function topView(b: Board, difficulty: number, isMine: (e: ScoreEntry) => boolean): Node[] {
  const head = el('h3', '', `Leaderboard ${DIFFICULTY[difficulty]}`);
  const note = b.online ? [] : [el('p', '', 'Skor di browser ini')];
  if (b.entries.length === 0) return [head, ...note, el('p', '', 'Masih kosong. Jadilah yang pertama!')];
  const rows = b.entries.slice(0, 5).map((e) => el('li', isMine(e) ? 'me' : '', el('span', '', e.name), el('b', '', e.score.toLocaleString('id-ID'))));
  return [head, ...note, el('ol', '', ...rows)];
}

export function boardView(b: Board, difficulty: number, mine?: string): Node[] {
  const head = [el('h2', '', `Papan skor ${DIFFICULTY[difficulty]}`), el('p', 'help', b.online ? `Sepuluh besar dari semua pemain di tingkat ${DIFFICULTY[difficulty]}.` : 'Skor yang tersimpan di browser ini.')];
  if (b.entries.length === 0) return [...head, el('p', 'empty', 'Masih kosong. Jadilah yang pertama.')];
  const row = (e: ScoreEntry, i: number) => {
    const tr = el('tr', e.id === mine ? 'mine' : '');
    tr.append(...[String(i + 1), e.name, e.score.toLocaleString('id-ID'), e.stage > 5 ? 'Tamat' : `Stage ${e.stage}`, String(Math.round(e.wpm)), String(e.index)].map((v) => el('td', '', v)));
    return tr;
  };
  const t = el('table', 'board');
  t.append(el('thead', '', el('tr', '', ...['#', 'Nama', 'Skor', 'Sampai', 'WPM', 'Indeks'].map((h) => el('th', '', h)))), el('tbody', '', ...b.entries.map(row)));
  return [...head, el('div', 'scroll', t)];
}

export function resultView(title: string, s: { score: number; kills: number; session: Session | null; prev: Session | null; letters: LetterStats; rank: string }): Node[] {
  const m = s.session;
  const nodes: Node[] = [el('p', 'help', title), el('div', 'rank', el('b', '', s.rank), el('div', '', el('strong', '', s.score.toLocaleString('id-ID')), el('span', '', `poin · ${s.kills} zombie tumbang`)))];
  if (!m) return [...nodes, el('p', 'help', 'Ketikanmu di stage ini terlalu sedikit untuk dihitung ke Indeks Ketik.')];
  const d = s.prev ? m.index - s.prev.index : null;
  nodes.push(el('div', 'tiles',
    tile('Indeks Ketik', String(m.index), d === null ? levelOf(m.index).name : `${signed(d)} dari sesi lalu`, d === null ? undefined : d >= 0),
    tile('Kecepatan', `${Math.round(m.wpm)} WPM`), tile('Akurasi', pct(m.accuracy)), tile('Ritme', pct(m.consistency))));
  const weak = weakLetters(s.letters, 3);
  if (weak.length > 0) nodes.push(el('p', '', `Huruf yang perlu dilatih: ${weak.map((w) => w.letter).join(', ')}`));
  return nodes;
}
