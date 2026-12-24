/** Halaman statistik: HTML jadi dari server, tanpa JavaScript di browser. */
import type { PlatformStat, Score, StageStat, Stats } from './store.ts';

export const RANGES = [
  { days: 1, name: '24 jam' },
  { days: 7, name: '7 hari' },
  { days: 30, name: '30 hari' },
  { days: 90, name: '90 hari' },
  { days: 0, name: 'Semua' },
] as const;
export const DEFAULT_DAYS = 30;

const STAGES = ['Kota', 'Pasar malam', 'Kuburan', 'Rumah sakit', 'Pabrik'];
const DIFFICULTY = ['Mudah', 'Normal', 'Sulit'];
const PLATFORM: Record<PlatformStat['platform'], string> = { android: 'Android', ios: 'iOS', web: 'Web (desktop)' };
/** Di bawah ini persentase per stage lebih banyak kebetulannya. */
const ENOUGH = 5;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const n = (v: number) => Math.round(v).toLocaleString('id-ID');
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '–');
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
const hours = (s: number) => (s < 5400 ? `${n(s / 60)} menit` : `${(s / 3600).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jam`);
const dash = (v: number | null, show: (v: number) => string) => (v === null ? '–' : show(v));
type Unit = Stats['timeline']['unit'];
const PER: Record<Unit, string> = { hour: 'jam', day: 'hari', month: 'bulan' };
const keyDate = (key: string, unit: Unit): string => unit === 'hour' ? `${keyDate(key.slice(0, 10), 'day')} ${key.slice(11)}.00` :
  new Date(unit === 'day' ? key : `${key}-01`).toLocaleDateString('id-ID', unit === 'day' ? { day: 'numeric', month: 'short', timeZone: 'UTC' } : { month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Batas atas sumbu yang bulat dan bisa dibagi dua. */
function ceiling(max: number): number {
  if (max <= 4) return 4;
  const mag = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 3, 4, 5, 6, 8, 10].map((k) => k * mag).find((v) => v >= max && v % 2 === 0)!;
}

function timeline({ unit, points }: Stats['timeline']): string {
  const max = ceiling(Math.max(...points.map((p) => p.runs)));
  const total = points.reduce((s, p) => s + p.runs, 0);
  const best = points.reduce((a, b) => (b.runs > a.runs ? b : a));
  const per = PER[unit];
  const label = total > 0 ? `Terbanyak ${n(best.runs)} permainan, ${keyDate(best.key, unit)}.` : 'Belum ada permainan di rentang ini.';
  const bars = points.map((p, i) => {
    const side = i < points.length * 0.2 ? ' l' : i > points.length * 0.8 ? ' r' : '';
    return `<i class="col${side}"><b style="height:${(p.runs / max) * 100}%"></b><em>${keyDate(p.key, unit)}<br>${n(p.runs)} permainan</em></i>`;
  }).join('');
  const ends = [points[0], ...(points.length > 14 ? [points[Math.floor(points.length / 2)]] : []), points.at(-1)!];
  return `<h2>Permainan per ${per}</h2><p class="soft">${label}</p>
<div class="plot" role="img" aria-label="Permainan per ${per}. ${label}"><span class="y" style="bottom:100%">${n(max)}</span><span class="y" style="bottom:50%">${n(max / 2)}</span><div class="cols">${bars}</div></div>
<div class="x">${ends.map((p) => `<span>${keyDate(p.key, unit)}</span>`).join('')}</div>`;
}

function hardest(stages: StageStat[]): string {
  const known = stages.filter((s) => s.plays >= ENOUGH);
  if (known.length === 0) return 'Belum cukup data untuk membandingkan level.';
  const worst = known.reduce((a, b) => (b.dead / b.plays > a.dead / a.plays ? b : a));
  if (worst.dead === 0) return stages.some((s) => s.dead > 0) ? 'Belum cukup data untuk menentukan level terberat.' : 'Belum ada yang gugur di level mana pun.';
  return `Paling berat: stage ${worst.stage}, ${STAGES[worst.stage - 1].toLowerCase()}. ${pct(worst.dead, worst.plays)} percobaan di sana berakhir gugur.`;
}

const cells = (heads: string[], values: string[]) => values.map((v, i) => `<td data-l="${heads[i]}">${v}</td>`).join('');

function stageTable(stages: StageStat[]): string {
  const heads = ['Level', 'Dimainkan', 'Tamat', 'Gugur', 'Keluar', 'WPM', 'Akurasi', 'Waktu tamat'];
  const rows = stages.map((s) => `<tr>${cells(heads, [
    `<strong>${s.stage}. ${STAGES[s.stage - 1]}</strong>`,
    n(s.plays),
    `<span class="meter"><i><b style="width:${s.plays > 0 ? (s.clear / s.plays) * 100 : 0}%"></b></i>${pct(s.clear, s.plays)}</span>`,
    pct(s.dead, s.plays), pct(s.quit, s.plays), dash(s.wpm, n), dash(s.accuracy, (v) => pct(v, 1)), dash(s.seconds, clock),
  ])}</tr>`).join('');
  return `<table class="stack"><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
}

function platformTable(platforms: PlatformStat[]): string {
  const heads = ['Perangkat', 'Jumlah', 'Permainan', 'Lewat aplikasi', 'Pasang PWA'];
  const max = Math.max(1, ...platforms.map((p) => p.devices));
  const rows = platforms.map((p) => `<tr>${cells(heads, [
    `<strong>${PLATFORM[p.platform]}</strong>`,
    `<span class="meter"><i><b style="width:${(p.devices / max) * 100}%"></b></i>${n(p.devices)}</span>`,
    n(p.runs), pct(p.pwaRuns, p.runs), n(p.installs),
  ])}</tr>`).join('');
  return `<table class="stack"><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
}

function board(scores: Score[]): string {
  if (scores.length === 0) return '<p class="empty">Belum ada skor di rentang ini.</p>';
  const rows = scores.map((e, i) => `<li><b>${i + 1}</b><span><strong>${esc(e.name)}</strong><small>${e.stage > 5 ? 'Tamat' : `Sampai stage ${e.stage}`} · ${n(e.wpm)} WPM</small></span><em>${n(e.score)}</em></li>`).join('');
  return `<ol class="board">${rows}</ol>`;
}

export function dashboard(s: Stats, o: { base: string; gameUrl?: string }): string {
  const t = s.totals;
  const tabs = RANGES.map((r) => `<a href="${o.base || '/'}?days=${r.days}"${r.days === s.days ? ' aria-current="page"' : ''}>${r.name}</a>`).join('');
  const play = o.gameUrl ? `<a class="play" href="${esc(o.gameUrl)}">Mainkan</a>` : '';
  return `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8"><title>Statistik Typing of the Dead</title>
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#241640">
<link rel="icon" href="${o.base}/assets/icon.png"><style>
@font-face{font-family:Lilita;src:url(${o.base}/assets/lilita-one.woff2) format('woff2');font-display:swap}
@font-face{font-family:Nunito;font-weight:700;src:url(${o.base}/assets/nunito.woff2) format('woff2');font-display:swap}
${CSS}</style></head><body>
<header><div class="wrap">
<img src="${o.base}/assets/icon.png" width="132" height="132" alt="">
<div><h1>Typing of the Dead</h1><p>Statistik permainan. Jam dan hari menurut WIB.</p></div>${play}
</div></header>
<main class="wrap">
<nav aria-label="Rentang waktu">${tabs}</nav>
<section class="top"><dl>
<div class="big"><dt>Permainan</dt><dd>${n(t.runs)}</dd></div>
<div><dt>Perangkat</dt><dd>${n(t.devices)}</dd></div>
<div><dt>Pasang PWA</dt><dd>${n(t.installs)}</dd></div>
<div><dt>Tamat</dt><dd>${n(t.finished)}</dd></div>
<div><dt>Lama bermain</dt><dd>${hours(t.seconds)}</dd></div>
</dl><div>${timeline(s.timeline)}</div></section>
<section><h2>Analisis per level</h2><p class="soft">${hardest(s.stages)}</p>${stageTable(s.stages)}</section>
<section><h2>Leaderboard</h2><div class="three">${s.leaderboards.map((b, i) => `<section><h3>${DIFFICULTY[i]}</h3>${board(b)}</section>`).join('')}</div></section>
<section><h2>Perangkat</h2>${platformTable(s.platforms)}
<p class="soft note">Satu perangkat berarti satu browser atau aplikasi. Di iOS, aplikasi yang dipasang terhitung terpisah dari Safari, dan pemasangannya baru tercatat saat pertama dibuka.</p></section>
</main></body></html>`;
}

const CSS = `
:root{color-scheme:dark;--ink:#1c1230;--bg:#241640;--panel:#2d1c4f;--edge:#4a3278;--cream:#fff3d6;--soft:#cdbfe6;--slime:#b6f24a;--bar:#ff9a3d}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--cream);font:700 16px/1.5 Nunito,system-ui,sans-serif;font-variant-numeric:tabular-nums}
h1,h2,h3,p,dl,dd,ol{margin:0;padding:0}
h1,h2,h3,dd,.play,.board em,.board b{font-family:Lilita,'Arial Black',sans-serif;font-weight:400}
h1{font-size:clamp(34px,6vw,56px);line-height:1;text-wrap:balance}
h2{font-size:26px;line-height:1.1}h3{font-size:20px;line-height:1.2;color:var(--slime)}
a{color:inherit}:focus-visible{outline:3px solid var(--slime);outline-offset:3px}
.wrap{width:min(1120px,100% - 32px);margin-inline:auto}
.soft,header p,small{color:var(--soft)}
header{background:var(--slime);color:var(--ink);border-bottom:4px solid var(--ink)}
header .wrap{display:flex;flex-wrap:wrap;align-items:center;gap:12px 22px;padding-top:20px}
header img{width:clamp(84px,14vw,132px);height:auto;align-self:end;border-radius:22px 22px 0 0;display:block}
header .wrap>div{flex:1 1 220px;padding-bottom:18px}header p{color:#33460d;margin-top:6px}
.play{margin-bottom:18px;padding:11px 24px;border-radius:13px;background:var(--ink);color:var(--slime);font-size:22px;text-decoration:none}
main{padding-block:22px 48px;display:grid;gap:40px}
nav{display:flex;flex-wrap:wrap;gap:8px}
nav a{display:grid;place-items:center;min-height:44px;padding:0 16px;border-radius:11px;background:var(--panel);text-decoration:none}
nav a:hover{background:var(--edge)}nav [aria-current]{background:var(--cream);color:var(--ink)}
section{display:grid;gap:10px;align-content:start}
.top{grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:28px 44px}
dl{display:grid;grid-template-columns:1fr 1fr;gap:18px 24px;align-content:start}
dt{color:var(--soft)}dd{font-size:32px;line-height:1.1}.big{grid-column:1/-1}.big dd{font-size:clamp(76px,12vw,116px);line-height:.95;color:var(--slime)}
.plot{position:relative;height:210px;margin:26px 0 0 38px;border-bottom:1px solid var(--soft);background:linear-gradient(#4a327888 1px,transparent 1px) 0 0/100% 50%}
.y{position:absolute;right:calc(100% + 8px);transform:translateY(50%);font-size:14px;color:var(--soft)}
.cols{position:absolute;inset:0;display:flex}
.col{position:relative;flex:1;display:flex;align-items:flex-end;justify-content:center}
.col b{width:70%;max-width:34px;background:var(--bar);border-radius:4px 4px 0 0}
.col:hover{background:#ffffff14}.col em{display:none;position:absolute;z-index:1;bottom:calc(100% + 6px);left:50%;transform:translateX(-50%);padding:5px 11px;border-radius:9px;background:var(--cream);color:var(--ink);font-style:normal;font-size:14px;line-height:1.3;white-space:nowrap;text-align:center}
.col:hover em{display:block}.col.l em{left:0;transform:none}.col.r em{left:auto;right:0;transform:none}
.x{display:flex;justify-content:space-between;margin:6px 0 0 38px;font-size:14px;color:var(--soft)}
table{width:100%;border-collapse:collapse}
th{font-size:14px;color:var(--soft);font-weight:700}
th,td{padding:11px 10px;text-align:right;border-bottom:1px solid var(--edge)}
th:first-child,td:first-child{text-align:left;padding-left:0}th:last-child,td:last-child{padding-right:0}
.meter{display:flex;align-items:center;justify-content:flex-end;gap:10px}
.meter i{flex:0 1 130px;height:10px;border-radius:5px;background:#3d2a63;overflow:hidden}.meter b{display:block;height:100%;background:var(--bar);border-radius:0 4px 4px 0}
.three{display:grid;grid-template-columns:repeat(3,1fr);gap:28px 36px}
.board{list-style:none}.board li{display:flex;align-items:center;gap:14px;padding:9px 0;border-bottom:1px solid var(--edge)}
.board b{flex:0 0 34px;height:34px;display:grid;place-items:center;border-radius:9px;background:var(--panel);font-size:18px}
.board li:first-child b{background:var(--slime);color:var(--ink)}
.board span{flex:1}.board strong,.board small{display:block;line-height:1.3}.board small{font-size:14px}.board em{font-style:normal;font-size:23px}
.empty{padding:18px;border-radius:13px;background:var(--panel);color:var(--soft)}.note{font-size:14px;max-width:62ch}
@media(max-width:860px){.top,.three{grid-template-columns:minmax(0,1fr)}}
@media(max-width:640px){
.stack thead{display:none}.stack tbody{display:grid;gap:10px}.stack tr{display:grid;grid-template-columns:1fr 1fr;gap:4px 18px;padding:12px 14px;border-radius:13px;background:var(--panel)}
.stack td{display:flex;justify-content:space-between;gap:8px;padding:2px 0;border:0}.stack td::before{content:attr(data-l);color:var(--soft);font-size:14px}
.stack td:first-child,.stack td:nth-child(2),.stack td:nth-child(3),.stack td:nth-child(8){grid-column:1/-1}.stack td:first-child{font-size:18px}.stack td:first-child::before{content:none}
.meter{flex:1}.meter i{flex:1 1 60px}}
`;
