import type { Pen } from '../engine/pen';
import { PAT } from '../engine/pen';
import { lerp, rgb } from '../engine/math';

/**
 * Semua karakter disusun dari bentuk dasar: kepala besar, mata melotot beda ukuran,
 * badan kecil. Sengaja lucu, bukan seram. Menghadap +Z, kaki di y = 0.
 */

export type Hat = 'none' | 'helmet' | 'hardhat' | 'band' | 'rollers' | 'mirror' | 'party' | 'cap' | 'crown' | 'tophat';
export type Outfit = 'suit' | 'jacket' | 'tank' | 'dress' | 'coat' | 'clown' | 'overall' | 'apron' | 'vest';

export interface Look {
  body: 'human' | 'pocong';
  skin: number;
  main: number;
  accent: number;
  pants: number;
  shoe: number;
  hair: number;
  hat: Hat;
  outfit: Outfit;
  /** Lebar badan; 1 normal. */
  girth: number;
  height: number;
}

export interface Pose {
  t: number;
  walk: number;
  stride: number;
  lean: number;
  /** 1 tepat saat tertembak, meluruh ke 0. */
  stagger: number;
  side: number;
  /** 0 terkulai, 1 terjulur ke depan, 2 diangkat ke atas. */
  arms: number;
  jaw: number;
  squash: number;
  armOff: boolean;
  headOff: boolean;
  /** 0..1 roboh ke belakang. */
  fall: number;
  hold: 'none' | 'sandal' | 'pie' | 'syringe' | 'can';
}

export const restPose = (): Pose => ({
  t: 0, walk: 0, stride: 0, lean: 0.2, stagger: 0, side: 1, arms: 0.5, jaw: 0.2, squash: 0, armOff: false, headOff: false, fall: 0, hold: 'none',
});

const DARK = 0x1a1420;
const EYE = 0xfdfbe8;

function eyes(p: Pen, y: number, z: number, gap: number, r1: number, r2: number, t: number, skin: number) {
  // Kedip sesekali; mata kiri lebih besar supaya konyol.
  const blink = Math.sin(t * 1.7) > 0.985 ? 1 : 0;
  for (const [s, r] of [[-1, r1], [1, r2]] as const) {
    p.part('sphere', EYE, s * gap, y, z, r * 2, r * 2, r * 1.5, { glow: 0.18 });
    const px = Math.sin(t * 0.9 + s) * r * 0.18;
    p.part('ball', DARK, s * gap + px, y - r * 0.05, z + r * 0.66, r * 0.55, r * 0.55, r * 0.3, { line: 0 });
    p.turned('hemi', skin, s * gap, y + r * (blink ? 0 : 0.12), z - 0.005, blink ? 0.9 : -0.12, 0, s * -0.28, r * 2.16, r * 2.16, r * 1.72);
  }
}

function hat(p: Pen, l: Look, t: number) {
  switch (l.hat) {
    case 'helmet':
      p.part('sphere', l.main, 0, 0.16, -0.04, 0.74, 0.62, 0.74);
      p.part('hemi', l.accent, 0, 0.2, -0.04, 0.755, 0.58, 0.755);
      p.turned('box', 0x9fd8e8, 0, 0.29, 0.31, -0.75, 0, 0, 0.5, 0.2, 0.03, { glow: 0.12 });
      break;
    case 'hardhat':
      p.part('hemi', l.accent, 0, 0.17, -0.02, 0.7, 0.62, 0.72);
      p.part('cyl', l.accent, 0, 0.18, 0.05, 0.78, 0.035, 0.84);
      p.part('rbox', l.accent, 0, 0.42, -0.02, 0.12, 0.14, 0.6);
      break;
    case 'band':
      p.part('cyl', l.accent, 0, 0.16, 0, 0.63, 0.09, 0.61);
      p.turned('rbox', l.accent, 0.2, 0.12, -0.32, 0.5 + Math.sin(t * 8) * 0.3, 0, 0.4, 0.07, 0.24, 0.03);
      break;
    case 'rollers':
      for (let i = 0; i < 7; i++) {
        const a = (i / 6 - 0.5) * 2.6;
        p.turned('cyl8', i % 2 ? 0xff7fb0 : 0x6fd3e8, Math.sin(a) * 0.29, 0.13 + Math.cos(a) * 0.2, 0.02 - Math.abs(a) * 0.05, 1.57, 0, 0, 0.13, 0.24, 0.13);
      }
      break;
    case 'mirror':
      p.part('cyl', 0x2b2f3a, 0, 0.17, 0, 0.64, 0.05, 0.62);
      p.turned('cyl', 0xdfe9f2, 0.05, 0.28, 0.3, 1.35, 0, 0, 0.2, 0.03, 0.2, { glow: 0.35 });
      break;
    case 'party':
      p.turned('cone', l.accent, 0.03, 0.46, -0.02, -0.08, 0, -0.14, 0.34, 0.52, 0.34, { pat: PAT.stripes });
      p.part('ball', 0xffe04a, 0.07, 0.73, -0.04, 0.12, 0.12, 0.12, { glow: 0.3 });
      break;
    case 'cap':
      p.part('hemi', l.accent, 0, 0.15, -0.02, 0.67, 0.5, 0.68);
      p.turned('cyl', l.accent, 0, 0.17, 0.32, 0.12, 0, 0, 0.46, 0.035, 0.4);
      break;
    case 'crown':
      p.part('cyl', 0xffc93c, 0, 0.33, 0, 0.5, 0.12, 0.5, { glow: 0.25 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 6.283;
        p.part('cone', 0xffc93c, Math.sin(a) * 0.21, 0.46, Math.cos(a) * 0.21, 0.13, 0.2, 0.13, { glow: 0.25 });
      }
      p.part('ball', 0xff4060, 0, 0.34, 0.25, 0.1, 0.1, 0.06, { glow: 0.6 });
      break;
    case 'tophat':
      p.part('cyl', 0x201a2b, 0, 0.27, -0.02, 0.76, 0.04, 0.76);
      p.part('cyl', 0x201a2b, 0, 0.5, -0.02, 0.44, 0.46, 0.44, { taper: 0.2 });
      p.part('cyl', l.accent, 0, 0.33, -0.02, 0.45, 0.09, 0.45);
      break;
  }
}

/** Origin di pangkal leher. */
export function drawHead(p: Pen, l: Look, o: Pose) {
  const s = l.skin;
  p.push().move(0, 0.24, 0.05);
  p.rz(Math.sin(o.t * 1.3) * 0.07 + o.stagger * o.side * 0.5).rx(-o.stagger * 0.55);
  p.part('sphere', s, 0, 0.09, 0, 0.62, 0.58, 0.58);
  p.part('sphere', s, 0, -0.06, 0.06, 0.52, 0.34, 0.48);
  // Rahang
  p.push().move(0, -0.12, 0).rx(o.jaw * 0.6);
  p.part('rbox', s, 0, -0.07, 0.09, 0.42, 0.16, 0.42);
  p.part('rbox', 0x4a1626, 0, 0.005, 0.12, 0.35, 0.06, 0.38, { line: 0 });
  p.part('rbox', 0xe8dfae, -0.1, 0.035, 0.29, 0.07, 0.09, 0.05, { line: 0.5 });
  p.part('rbox', 0xe8dfae, 0.09, 0.03, 0.29, 0.06, 0.07, 0.05, { line: 0.5 });
  p.pop();
  p.part('rbox', 0x4a1626, 0, -0.11, 0.235, 0.33, 0.07, 0.12, { line: 0 });
  p.part('rbox', 0xe8dfae, 0.02, -0.105, 0.3, 0.08, 0.08, 0.05, { line: 0.5 });
  if (l.outfit === 'clown') {
    p.part('sphere', 0xff3b30, 0, 0.02, 0.34, 0.2, 0.2, 0.2, { glow: 0.15 });
    for (const k of [-1, 1]) {
      p.part('ball', l.hair, k * 0.34, 0.14, -0.04, 0.3, 0.32, 0.3);
      p.part('ball', l.hair, k * 0.4, 0.0, -0.06, 0.2, 0.2, 0.2);
      p.part('ball', 0xff8fa8, k * 0.2, -0.04, 0.24, 0.13, 0.1, 0.06, { line: 0 });
    }
  } else p.part('sphere', s, 0, -0.005, 0.31, 0.1, 0.09, 0.09);
  eyes(p, 0.11, 0.21, 0.135, 0.135, 0.11, o.t, s);
  for (const k of [-1, 1]) {
    p.part('ball', s, k * 0.31, 0.03, 0, 0.09, 0.15, 0.12);
    p.turned('rbox', l.hair, k * 0.14, 0.27, 0.25, 0, 0, k * -0.35 + 0.1, 0.17, 0.035, 0.05, { line: 0.4 });
  }
  if (l.hat === 'none') {
    for (let i = 0; i < 5; i++) p.turned('cone', l.hair, -0.12 + i * 0.06, 0.4, -0.02, -0.4, 0, 0.5 - i * 0.26, 0.05, 0.2, 0.05);
    for (const k of [-1, 1]) p.part('ball', l.hair, k * 0.25, 0.12, -0.1, 0.14, 0.24, 0.24);
  } else if (l.hat === 'rollers' || l.hat === 'band' || l.hat === 'cap' || l.hat === 'mirror')
    p.part('hemi', l.hair, 0, 0.08, -0.05, 0.66, 0.66, 0.6);
  hat(p, l, o.t);
  p.pop();
}

function heldItem(p: Pen, h: Pose['hold']) {
  if (h === 'sandal') drawSandal(p);
  else if (h === 'pie') drawPie(p);
  else if (h === 'syringe') drawSyringe(p);
  else if (h === 'can') drawCan(p);
}

export function drawArm(p: Pen, l: Look, hold: Pose['hold'] = 'none') {
  const sleeve = l.outfit === 'tank' ? l.skin : l.main;
  p.limb(sleeve, 0.27, 0.075, 0.07);
  p.move(0, -0.27, 0).rx(-0.35);
  p.limb(l.outfit === 'dress' || l.outfit === 'vest' || l.outfit === 'apron' ? l.skin : sleeve, 0.18, 0.07, 0.075);
  p.part('cyl', l.skin, 0, -0.23, 0, 0.09, 0.1, 0.09);
  p.move(0, -0.31, 0);
  p.part('sphere', l.skin, 0, 0, 0, 0.15, 0.16, 0.13);
  for (let i = -1; i <= 1; i++) p.turned('ball', l.skin, i * 0.055, -0.1, 0.01, 0.25, 0, i * 0.25, 0.055, 0.14, 0.055);
  if (hold !== 'none') p.at(0, -0.16, 0.04, () => heldItem(p, hold));
}

export function drawZombie(p: Pen, l: Look, o: Pose) {
  if (l.body === 'pocong') return drawPocong(p, l, o);
  p.push();
  p.size(l.height);
  p.rx(-o.fall * 1.5);
  if (o.squash) {
    // Gepeng saat mendarat: skala tidak seragam, aman karena hanya di akar.
    const k = 1 - o.squash * 0.3;
    for (let r = 0; r < 3; r++) p.m[4 + r] *= k;
  }
  const g = l.girth, w = o.walk, st = o.stride;
  const bob = Math.abs(Math.sin(w)) * 0.05 * st;

  for (const s of [-1, 1]) {
    const ph = Math.sin(w + (s > 0 ? Math.PI : 0));
    // Satu kaki diseret, khas zombie.
    const drag = s > 0 ? 0.55 : 1;
    p.push().move(s * 0.13 * lerp(1, g, 0.6), 0.62 + bob, 0).rx(-ph * 0.5 * st * drag - o.stagger * 0.15);
    p.limb(l.pants, 0.28, 0.095, 0.085);
    p.move(0, -0.28, 0).rx(Math.max(0, -ph) * 0.7 * st * drag + 0.08);
    p.limb(l.pants, 0.22, 0.085, 0.09);
    p.part('rbox', l.shoe, 0, -0.27, 0.06, 0.19, 0.13, 0.34);
    p.pop();
  }

  p.push().move(0, 0.6 + bob, 0);
  p.rz(Math.sin(w) * 0.07 * st + o.stagger * o.side * 0.22).rx(o.lean - o.stagger * 0.75);
  const long = l.outfit === 'coat' || l.outfit === 'dress';
  if (long) p.part('cyl', l.main, 0, 0.0, 0, 0.56 * g, 0.5, 0.42 * g, { taper: -0.35 });
  p.part('rbox', l.outfit === 'overall' ? l.pants : l.main, 0, 0.28, 0, 0.5 * g, 0.62, 0.36 * Math.max(1, g * 0.95), { taper: g > 1.2 ? -0.25 : 0.12 });
  if (g > 1.2) p.part('sphere', l.outfit === 'apron' ? l.accent : l.main, 0, 0.18, 0.09, 0.56 * g, 0.5 * g, 0.42 * g);
  const fz = 0.185 * Math.max(1, g * 0.95);
  switch (l.outfit) {
    case 'suit':
    case 'coat':
      p.part('rbox', 0xf2ede0, 0, 0.33, fz - 0.03, 0.2, 0.46, 0.05, { taper: 0.5, line: 0 });
      p.turned('box', l.accent, 0, 0.3, fz + 0.015, -0.1 - o.stagger * 0.8 + Math.sin(w) * 0.12 * st, 0, 0.06, 0.09, 0.34, 0.025, { taper: -0.5 });
      p.part('rbox', l.accent, 0, 0.48, fz + 0.01, 0.09, 0.07, 0.05);
      if (l.outfit === 'coat') p.part('rbox', 0xd8434a, -0.15, 0.4, fz + 0.005, 0.09, 0.03, 0.02, { line: 0 }).part('rbox', 0xd8434a, -0.15, 0.4, fz + 0.005, 0.03, 0.09, 0.02, { line: 0 });
      break;
    case 'jacket':
      p.part('box', l.accent, 0, 0.32, fz, 0.52 * g, 0.09, 0.02, { line: 0, glow: 0.25 });
      p.part('box', DARK, 0, 0.28, fz + 0.005, 0.02, 0.5, 0.02, { line: 0 });
      break;
    case 'vest':
      for (const s of [-1, 1]) p.part('box', 0xe9ff5a, s * 0.15 * g, 0.3, fz, 0.07, 0.56, 0.03, { line: 0, glow: 0.5 });
      p.part('box', 0xe9ff5a, 0, 0.18, fz + 0.005, 0.48 * g, 0.07, 0.03, { line: 0, glow: 0.5 });
      break;
    case 'tank':
      p.part('box', l.accent, 0, 0.36, fz, 0.22, 0.16, 0.02, { line: 0 });
      break;
    case 'dress':
      for (let i = 0; i < 9; i++) p.part('ball', i % 2 ? l.accent : 0xfff3c4, Math.sin(i * 2.4) * 0.19 * g, 0.06 + (i / 9) * 0.45, fz - 0.015, 0.08, 0.08, 0.05, { line: 0 });
      break;
    case 'clown':
      p.part('torus', 0xfff3d8, 0, 0.58, 0.02, 0.56, 0.5, 0.5);
      for (let i = 0; i < 3; i++) p.part('ball', l.accent, 0, 0.12 + i * 0.15, fz + (g > 1.2 ? 0.16 : 0.01), 0.1, 0.1, 0.06);
      break;
    case 'overall':
      p.part('rbox', l.main, 0, 0.47, 0, 0.51 * g, 0.28, 0.37);
      for (const s of [-1, 1]) p.part('box', l.pants, s * 0.14, 0.46, fz, 0.06, 0.3, 0.03);
      p.part('ball', 0xffd447, 0.14, 0.34, fz + 0.02, 0.06, 0.06, 0.03, { line: 0 });
      break;
    case 'apron':
      p.part('box', 0xf5f0e6, 0, 0.12, fz + 0.2, 0.34 * g, 0.3, 0.02, { line: 0.4 });
      break;
  }

  for (const s of [-1, 1]) {
    if (s > 0 && o.armOff) {
      p.part('ball', 0x7d3550, 0.27 * g, 0.5, 0, 0.13, 0.13, 0.13);
      continue;
    }
    p.push().move(s * (0.23 * g + 0.05), 0.52, 0);
    const swing = Math.sin(w + (s > 0 ? 0 : Math.PI)) * 0.22 * st;
    const raise = o.arms <= 1 ? o.arms * 1.45 : 1.45 + (o.arms - 1) * 1.35;
    p.rx(-raise - o.lean + swing + Math.sin(o.t * 2.1 + s) * 0.07 + o.stagger * 0.9);
    p.rz(s * (0.12 + o.stagger * 1.1));
    drawArm(p, l, s < 0 ? o.hold : 'none');
    p.pop();
  }

  p.part('cyl', l.skin, 0, 0.62, 0.02, 0.17, 0.16, 0.17);
  if (o.headOff) p.part('ball', 0x7d3550, 0, 0.69, 0.02, 0.14, 0.07, 0.14);
  else p.at(0, 0.66, 0.04, () => {
    p.rx(-o.lean * 0.8);
    drawHead(p, l, o);
  });
  p.pop();
  p.pop();
}

/** Pocong: hantu terbungkus kain yang melompat-lompat. */
export function drawPocong(p: Pen, l: Look, o: Pose) {
  p.push().size(l.height).rx(-o.fall * 1.5);
  const k = 1 - o.squash * 0.35;
  for (let r = 0; r < 3; r++) p.m[4 + r] *= k;
  const c = l.main;
  p.rz(Math.sin(o.t * 2) * 0.05 + o.stagger * o.side * 0.3).rx(o.lean * 0.5 - o.stagger * 0.6);
  p.part('ball', c, 0, 0.12, 0.02, 0.36, 0.22, 0.34);
  p.part('cyl', c, 0, 0.44, 0, 0.44, 0.7, 0.36, { taper: 0.4 });
  p.part('sphere', c, 0, 0.8, 0, 0.56, 0.62, 0.44);
  for (const y of [0.26, 0.56, 0.86]) p.part('torus', l.accent, 0, y, 0, 0.4 + y * 0.2, 0.32, 0.34 + y * 0.13);
  // Bentuk tangan bersedekap di balik kain
  p.turned('ball', c, 0, 0.74, 0.17, 0, 0, 0.3, 0.42, 0.14, 0.16);
  p.push().move(0, 1.12, 0.02).rz(o.stagger * o.side * 0.4).rx(-o.stagger * 0.5);
  if (!o.headOff) {
    p.part('sphere', c, 0, 0.16, -0.03, 0.72, 0.72, 0.64);
    p.part('cone', c, 0, 0.62, -0.04, 0.26, 0.36, 0.26);
    p.part('torus', l.accent, 0, 0.53, -0.04, 0.26, 0.3, 0.26);
    p.turned('cone', c, 0.02, 0.82, -0.04, 3.14, 0, 0.2, 0.3, 0.26, 0.3);
    p.part('sphere', l.skin, 0, 0.13, 0.13, 0.52, 0.54, 0.44);
    eyes(p, 0.2, 0.27, 0.12, 0.12, 0.1, o.t, l.skin);
    p.turned('sphere', 0x4a1626, 0, -0.03 - o.jaw * 0.03, 0.33, -0.15, 0, 0, 0.2, 0.06 + o.jaw * 0.16, 0.07, { line: 0.5 });
    p.part('rbox', 0xe8dfae, 0.03, 0.0, 0.365, 0.05, 0.06, 0.03, { line: 0 });
    for (const s of [-1, 1]) p.part('ball', 0xe89aa0, s * 0.18, 0.05, 0.3, 0.1, 0.07, 0.05, { line: 0 });
    if (l.hat === 'crown') p.at(0, 0.2, 0, () => p.size(1.15) && hat(p, l, o.t));
  }
  p.pop();
  p.pop();
}

// ---------------------------------------------------------------- benda

export function drawSandal(p: Pen) {
  p.part('rbox', 0x2f7de0, 0, 0, 0, 0.17, 0.06, 0.42);
  p.part('rbox', 0xffffff, 0, 0.03, 0, 0.15, 0.03, 0.4, { line: 0 });
  p.rod(0x2f7de0, [0, 0.05, 0.1], [-0.07, 0.07, -0.06], 0.014).rod(0x2f7de0, [0, 0.05, 0.1], [0.07, 0.07, -0.06], 0.014);
}
export function drawPie(p: Pen) {
  p.part('cyl', 0xd9a05b, 0, 0, 0, 0.4, 0.09, 0.4, { taper: 0.8 });
  p.part('hemi', 0xfff6e5, 0, 0.04, 0, 0.38, 0.26, 0.38);
  p.part('ball', 0xe8243c, 0, 0.19, 0, 0.1, 0.1, 0.1);
}
export function drawSyringe(p: Pen) {
  p.part('cyl', 0xcfeaf2, 0, 0, 0, 0.13, 0.34, 0.13, { glow: 0.1 });
  p.part('cyl', 0x7dff5a, 0, -0.05, 0, 0.135, 0.2, 0.135, { glow: 0.8, line: 0 });
  p.part('cyl', 0xd0d4dc, 0, 0.24, 0, 0.04, 0.16, 0.04).part('cyl', 0xd0d4dc, 0, 0.33, 0, 0.13, 0.03, 0.13);
  p.part('cone', 0xe8ecf2, 0, -0.29, 0, 0.03, -0.24, 0.03);
}
export function drawCan(p: Pen) {
  p.part('cyl', 0x3ddc5b, 0, 0, 0, 0.17, 0.3, 0.17, { glow: 0.35 });
  p.part('cyl', 0x201a2b, 0, 0.02, 0, 0.175, 0.1, 0.175, { line: 0 });
  p.part('cyl', 0xcfd4dc, 0, 0.16, 0, 0.15, 0.03, 0.15);
}
export function drawMedkit(p: Pen, t: number) {
  p.push().ry(Math.sin(t * 1.4) * 0.5);
  p.part('rbox', 0xfdfdf8, 0, 0, 0, 0.74, 0.54, 0.34, { glow: 0.25 });
  p.part('box', 0x2fbf71, 0, 0, 0, 0.755, 0.1, 0.35, { line: 0, glow: 0.2 });
  p.part('box', 0x2fbf71, 0, 0, 0.172, 0.13, 0.36, 0.02, { line: 0, glow: 0.9 }).part('box', 0x2fbf71, 0, 0, 0.172, 0.36, 0.13, 0.02, { line: 0, glow: 0.9 });
  p.part('rbox', 0x2a3a4a, 0, 0.32, 0, 0.3, 0.05, 0.07).part('rbox', 0x2a3a4a, -0.13, 0.28, 0, 0.05, 0.1, 0.07).part('rbox', 0x2a3a4a, 0.13, 0.28, 0, 0.05, 0.1, 0.07);
  p.pop();
}

// ---------------------------------------------------------------- manusia

export type Human = 'raka' | 'sari';

export interface HumanPose {
  t: number;
  typing: number;
  talk: number;
  walk: number;
  stride: number;
}

export function drawHuman(p: Pen, who: Human, o: HumanPose) {
  const raka = who === 'raka';
  const skin = raka ? 0xc98a5b : 0xe0a878, hair = raka ? 0x231a26 : 0x3a2030;
  const top = raka ? 0xff7a2f : 0xf4f6fb, pants = raka ? 0x2c4270 : 0x4b5a86;
  p.push();
  const bob = Math.abs(Math.sin(o.walk)) * 0.04 * o.stride + Math.sin(o.t * 2.2) * 0.006;
  for (const s of [-1, 1]) {
    const ph = Math.sin(o.walk + (s > 0 ? Math.PI : 0)) * o.stride;
    p.push().move(s * 0.12, 0.64 + bob, 0).rx(-ph * 0.6);
    p.limb(pants, 0.3, 0.09, 0.08).move(0, -0.3, 0).rx(Math.max(0, -ph) * 0.8);
    p.limb(pants, 0.22, 0.08, 0.075);
    p.part('rbox', raka ? 0xf5f5f0 : 0x7a4a3a, 0, -0.27, 0.05, 0.17, 0.13, 0.31);
    if (raka) p.part('box', 0xe5344a, 0, -0.27, 0.05, 0.175, 0.04, 0.3, { line: 0 });
    p.pop();
  }
  p.push().move(0, 0.62 + bob, 0);
  if (!raka) p.part('cyl', top, 0, 0.0, 0, 0.5, 0.5, 0.38, { taper: -0.25 });
  p.part('rbox', top, 0, 0.29, 0, 0.47, 0.62, 0.33, { taper: 0.1 });
  if (raka) {
    p.part('torus', top, 0, 0.6, -0.05, 0.42, 0.6, 0.42);
    p.part('rbox', 0xffa466, 0, 0.1, 0.16, 0.32, 0.16, 0.05);
    // Tali rafia silang yang mengikat laptop ke badan
    for (const s of [-1, 1]) p.rod(0x37d67a, [s * 0.22, 0.58, 0.1], [s * -0.2, 0.18, 0.2], 0.02, { glow: 0.12 });
    p.push().move(0, 0.27, 0.24).rx(0.12);
    p.part('rbox', 0x3c4152, 0, 0, 0.12, 0.54, 0.035, 0.34);
    p.push().move(0, 0.01, 0.28).rx(0.42);
    p.part('rbox', 0x4b5266, 0, 0.17, 0, 0.54, 0.35, 0.03);
    p.turned('cyl', 0x7dff5a, 0, 0.18, 0.018, 1.57, 0, 0, 0.09, 0.012, 0.09, { glow: 0.9, line: 0 });
    p.part('cyl', 0xffc93c, 0, 0.37, 0, 0.05, 0.08, 0.05).part('ball', 0xffe98a, 0, 0.42, 0, 0.07, 0.07, 0.07, { glow: 0.9 });
    p.pop().pop();
  } else {
    p.part('rbox', 0x2ab7a9, 0, 0.36, 0.13, 0.18, 0.44, 0.08, { taper: 0.5 });
    p.part('rbox', 0xffffff, -0.15, 0.36, 0.17, 0.1, 0.12, 0.02);
    p.part('box', 0x2ab7a9, -0.15, 0.38, 0.182, 0.07, 0.03, 0.01, { line: 0 });
    // Papan klip
    p.turned('rbox', 0xb9793f, 0.16, 0.16, 0.26, -0.5, 0, 0, 0.26, 0.34, 0.025);
    p.turned('box', 0xffffff, 0.16, 0.165, 0.275, -0.5, 0, 0, 0.22, 0.28, 0.01, { line: 0 });
  }
  for (const s of [-1, 1]) {
    p.push().move(s * 0.26, 0.52, 0).rx(raka ? -0.55 : s > 0 ? -0.6 : -0.1 + Math.sin(o.t * 1.6) * 0.05).rz(s * (raka ? 0.05 : 0.14));
    p.limb(top, 0.26, 0.075, 0.068);
    p.move(0, -0.26, 0).rx((raka ? -1.0 : s > 0 ? -0.9 : -0.25) + Math.sin(o.t * 21 + s * 2) * 0.12 * o.typing).rz(raka ? s * -0.55 : 0);
    p.limb(top, 0.18, 0.068, 0.06);
    p.part('sphere', skin, 0, -0.27, 0, 0.13, 0.15, 0.12);
    p.pop();
  }
  p.part('cyl', skin, 0, 0.62, 0, 0.15, 0.14, 0.15);
  p.push().move(0, 0.92, 0.03).rz(Math.sin(o.t * 1.4) * 0.03).rx(Math.sin(o.t * 9) * 0.03 * o.talk);
  p.part('sphere', skin, 0, 0, 0, 0.56, 0.56, 0.52);
  p.part('sphere', skin, 0, -0.12, 0.05, 0.44, 0.3, 0.42);
  p.part('ball', skin, 0, -0.04, 0.28, 0.08, 0.08, 0.08);
  const blink = Math.sin(o.t * 1.3 + 1) > 0.98;
  for (const s of [-1, 1]) {
    p.part('ball', skin, s * 0.28, -0.02, 0, 0.09, 0.14, 0.11);
    p.part('sphere', 0xffffff, s * 0.12, 0.03, 0.215, 0.15, blink ? 0.02 : 0.17, 0.09, { glow: 0.12, line: 0.5 });
    if (!blink) p.part('ball', 0x2b1a14, s * 0.115, 0.025, 0.255, 0.075, 0.095, 0.04, { line: 0 });
    p.turned('rbox', hair, s * 0.125, 0.16, 0.25, 0, 0, s * (0.12 - o.talk * 0.2), 0.14, 0.035, 0.04, { line: 0 });
    if (raka) p.turned('ring', 0x1b1b24, s * 0.125, 0.03, 0.265, 1.57, 0, 0, 0.245, 0.3, 0.245, { line: 0 });
  }
  if (raka) p.part('box', 0x1b1b24, 0, 0.04, 0.29, 0.05, 0.02, 0.02, { line: 0 });
  const mouth = 0.02 + Math.abs(Math.sin(o.t * 13)) * 0.07 * o.talk;
  p.part('sphere', 0x7a2430, 0, -0.15, 0.245, 0.13, mouth, 0.06, { line: 0 });
  p.part('hemi', hair, 0, 0.06, -0.03, 0.62, 0.6, 0.6);
  if (raka) {
    for (let i = 0; i < 7; i++) p.turned('cone', hair, -0.21 + i * 0.07, 0.24 + Math.sin(i * 1.9) * 0.03, 0.14, 0.9, 0, 0.6 - i * 0.2, 0.14, 0.24, 0.14);
    // Headphone
    p.turned('ring', 0x23263a, 0, 0.05, -0.02, 1.57, 0, 0, 0.7, 1.1, 0.7);
    for (const s of [-1, 1]) p.turned('cyl', 0x35d0ff, s * 0.32, 0, -0.01, 0, 0, 1.57, 0.2, 0.09, 0.2, { glow: 0.25 });
  } else {
    p.part('sphere', hair, 0, 0.3, -0.12, 0.3, 0.28, 0.3);
    p.turned('rbox', 0xffd447, 0, 0.32, -0.02, 0, 0, 0.9, 0.03, 0.44, 0.03);
    for (const s of [-1, 1]) p.part('ball', hair, s * 0.24, 0.02, 0.06, 0.13, 0.36, 0.2);
  }
  p.pop().pop().pop();
}

/** Laptop yang terikat di dada, dilihat dari mata pemain (ruang kamera, −Z ke depan). */
export function drawLaptopFP(p: Pen, o: { t: number; left: number; right: number; kick: number; battery: number }) {
  // Tutup laptop
  p.push().move(0, 0.012, -0.17).rx(-0.62 + o.kick * 0.05);
  p.part('rbox', 0x4b5266, 0, 0.105, 0, 0.385, 0.222, 0.018);
  p.part('box', 0x14161f, 0, 0.107, 0.0095, 0.365, 0.196, 0.003, { line: 0 });
  // Pemancar huruf
  p.part('cyl', 0x3c4152, 0, 0.222, -0.004, 0.06, 0.03, 0.03, { line: 0.4 });
  p.part('ball', 0x9dff7a, 0, 0.243, -0.004, 0.034, 0.034, 0.034, { glow: 1.2 + o.kick * 10, line: 0.4 });
  p.pop();
  p.part('rbox', 0x3c4152, 0, -0.004, 0, 0.47, 0.026, 0.34);
  p.part('box', 0x232633, 0, 0.0095, -0.045, 0.42, 0.003, 0.17, { line: 0 });
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 11; c++) p.part('box', 0x5b6480, -0.19 + c * 0.0365 + r * 0.005, 0.0135, -0.115 + r * 0.042, 0.03, 0.007, 0.034, { line: 0, glow: 0.12 });
  p.part('box', 0x5b6480, 0, 0.0135, 0.053, 0.17, 0.007, 0.03, { line: 0, glow: 0.12 });
  // Tali rafia
  for (const s of [-1, 1]) {
    p.rod(0x37d67a, [s * 0.215, 0.01, -0.12], [s * 0.36, -0.12, 0.2], 0.009, { line: 0.4, glow: 0.15 });
    p.part('torus', 0x37d67a, s * 0.215, 0.004, -0.12, 0.05, 0.12, 0.05, { line: 0.4 });
  }
  for (const s of [-1, 1]) {
    const press = s < 0 ? o.left : o.right;
    p.push().move(s * 0.105, 0.05 - press * 0.014, -0.012 + Math.sin(o.t * 1.3 + s) * 0.002).ry(s * 0.3);
    p.push().rx(-0.25);
    p.part('cyl', 0xff7a2f, 0, -0.035, 0.17, 0.085, 0.02, 0.085, { line: 0 });
    p.turned('cyl', 0xff7a2f, 0, -0.03, 0.2, 1.57, 0, 0, 0.095, 0.2, 0.095, { line: 0.4 });
    p.turned('cyl', 0xc98a5b, 0, -0.01, 0.085, 1.57, 0, 0, 0.06, 0.09, 0.06, { line: 0.4 });
    p.pop();
    p.part('sphere', 0xc98a5b, 0, 0, 0.02, 0.095, 0.045, 0.095, { line: 0.4 });
    for (let f = 0; f < 4; f++) {
      const down = press * (f === Math.floor(o.t * 7) % 4 ? 1 : 0.35);
      p.push().move(-0.034 + f * 0.0225, 0.004, -0.018).rx(0.35 + down * 0.25);
      p.turned('ball', 0xc98a5b, 0, 0, -0.018, 0, 0, 0, 0.024, 0.023, 0.046, { line: 0.4 });
      p.turned('ball', 0xc98a5b, 0, -0.008, -0.038, 0.6, 0, 0, 0.022, 0.021, 0.03, { line: 0.4 });
      p.pop();
    }
    p.turned('ball', 0xc98a5b, s * -0.05, -0.008, 0.008, 0, s * 0.5, 0, 0.022, 0.02, 0.06, { line: 0.4 });
    p.pop();
  }
}

// ---------------------------------------------------------------- daftar tampilan

const look = (o: Partial<Look>): Look => ({
  body: 'human', skin: 0x9dbf7a, main: 0x7a5a42, accent: 0xd23b3b, pants: 0x4a5270, shoe: 0x3a2a22, hair: 0x4a3a30, hat: 'none', outfit: 'suit', girth: 1, height: 1, ...o,
});

export const LOOKS = {
  kantor: look({}),
  kantor2: look({ main: 0x5d6f94, accent: 0xf2b632, pants: 0x3a3f55, skin: 0xa6c487 }),
  ojol: look({ main: 0x2faa4a, accent: 0x1f7a38, pants: 0x2e3346, hat: 'helmet', outfit: 'jacket', skin: 0x95b87a }),
  pelari: look({ main: 0xf2c230, accent: 0xe8344e, pants: 0x2f62b8, shoe: 0xf4f4f4, hat: 'band', outfit: 'tank', girth: 0.86, skin: 0xa9cc80, height: 0.96 }),
  bakso: look({ main: 0xd8d2c4, accent: 0xc9473a, pants: 0x3f4a62, hat: 'cap', outfit: 'apron', girth: 1.5, height: 1.12, skin: 0x8fb072 }),
  emak: look({ main: 0xb44fa0, accent: 0xffd447, pants: 0x9dbf7a, shoe: 0x2f7de0, hat: 'rollers', outfit: 'dress', girth: 1.12, height: 0.95, skin: 0xa3c184, hair: 0x35262e }),
  pocong: look({ body: 'pocong', main: 0xf1ead8, accent: 0xcbbd9a, skin: 0x9fb98c }),
  badut: look({ main: 0x3f8fe8, accent: 0xff4f7b, pants: 0xffc93c, shoe: 0xe8344e, hair: 0xff7a1f, hat: 'party', outfit: 'clown', skin: 0xdfe9cf }),
  dokter: look({ main: 0xeef4f6, accent: 0x2ab7a9, pants: 0x5a8f99, hat: 'mirror', outfit: 'coat', skin: 0x9cc29a, hair: 0x8a8f98 }),
  buruh: look({ main: 0xe8702a, accent: 0xffd02e, pants: 0x34548f, hat: 'hardhat', outfit: 'overall', skin: 0x93b56c }),
  bosParkir: look({ main: 0xff7a1f, accent: 0x2b3a67, pants: 0x3a4a3a, hat: 'cap', outfit: 'vest', girth: 1.35, height: 2.1, skin: 0x86ab62 }),
  bosBadut: look({ main: 0xb03ae0, accent: 0xffd447, pants: 0x35c9a0, shoe: 0xe8344e, hair: 0xff3b6b, hat: 'tophat', outfit: 'clown', girth: 1.5, height: 2.1, skin: 0xe6edd8 }),
  bosPocong: look({ body: 'pocong', main: 0xe9dcc0, accent: 0xd8a92e, skin: 0x86ab72, hat: 'crown', height: 2.2 }),
  bosDokter: look({ main: 0xe6eef0, accent: 0xe0344e, pants: 0x46707a, hat: 'mirror', outfit: 'coat', girth: 1.15, height: 1.95, skin: 0x8dba8f, hair: 0xe8ecf0 }),
  bosBesar: look({ main: 0x2a2340, accent: 0x3ddc5b, pants: 0x2a2340, shoe: 0x0f0c18, hat: 'tophat', outfit: 'suit', girth: 1.55, height: 2.4, skin: 0x8fc05a }),
} satisfies Record<string, Look>;

export type LookName = keyof typeof LOOKS;
export const GOO = rgb(0x8bd450);
