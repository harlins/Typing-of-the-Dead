import { type Vec3, TAU, lerp, rgb, scale, seeded } from '../engine/math';
import { PAT, type Pen } from '../engine/pen';
import type { Atmosphere, PointLight, Renderer } from '../engine/renderer';
import { SignSheet } from '../engine/signs';
import { CELL, type Particles } from '../engine/sprites';
import { RailPath } from './path';
import type { StageDef } from './stages';

type Env = StageDef['env'] | 'fajar';

export interface World {
  path: RailPath;
  atmos: Atmosphere;
  lights: PointLight[];
  /** Tinggi asal zombie yang jatuh dari atas. */
  ceiling: number;
  draw(p: Pen, t: number): void;
  ambience(fx: Particles, eye: Vec3, dt: number, t: number): void;
  dispose(): void;
}

const c3 = (hex: number, k = 1): Vec3 => scale(rgb(hex), k);

export const ATMOS: Record<Env, Atmosphere> = {
  kota: {
    sunDir: [0.45, 0.75, 0.5], sun: c3(0xa9bcff, 1.5), ambSky: c3(0x7a80d0, 0.8), ambGround: c3(0x74527a, 0.65), rim: c3(0x8aa0ff, 0.5),
    fog: c3(0x2a2350, 0.8), fogParams: [0.021, 1.2, 0.12], skyTop: c3(0x0c1038), skyHorizon: c3(0x573a78, 0.9),
    moonDir: [-0.32, 0.36, -1], moonSize: 0.075, moon: c3(0xfff0c8, 1.1), stars: 0.9, clouds: 0.8, exposure: 1.15,
  },
  pasar: {
    sunDir: [-0.4, 0.8, 0.45], sun: c3(0xc89cff, 0.95), ambSky: c3(0x8a5ab8, 0.62), ambGround: c3(0x7a4030, 0.6), rim: c3(0xffa0d0, 0.5),
    fog: c3(0x4a1f52, 0.75), fogParams: [0.021, 1.5, 0.1], skyTop: c3(0x160a3a), skyHorizon: c3(0x9a3f70, 0.85),
    moonDir: [0.45, 0.42, -1], moonSize: 0.06, moon: c3(0xffe0d0, 1.05), stars: 0.8, clouds: 0.5, exposure: 1.12,
  },
  kuburan: {
    sunDir: [-0.35, 0.62, -0.55], sun: c3(0xa8f0dc, 1.15), ambSky: c3(0x4a9a94, 0.62), ambGround: c3(0x2c4a4c, 0.7), rim: c3(0xb0ffe8, 0.75),
    fog: c3(0x1f5658, 0.72), fogParams: [0.024, 1.1, 0.55], skyTop: c3(0x04202e), skyHorizon: c3(0x2f8074, 0.8),
    moonDir: [0.12, 0.26, -1], moonSize: 0.17, moon: c3(0xf2ffd8, 1.0), stars: 0.6, clouds: 0.9, exposure: 1.15,
  },
  rs: {
    sunDir: [0.12, 1, 0.3], sun: c3(0xe8fff4, 0.4), ambSky: c3(0xa8d8d0, 0.42), ambGround: c3(0x6a8a90, 0.42), rim: c3(0xc0fff0, 0.3),
    fog: c3(0x16343a, 0.8), fogParams: [0.026, 0.6, 0.12], skyTop: c3(0x16343a, 0.8), skyHorizon: c3(0x16343a, 0.8),
    moonDir: [0, -1, 0], moonSize: 0.01, moon: [0, 0, 0], stars: 0, clouds: 0, exposure: 1.1,
  },
  pabrik: {
    sunDir: [0.5, 0.8, 0.4], sun: c3(0xffb070, 1.0), ambSky: c3(0x6a7a9c, 0.5), ambGround: c3(0x3a6a3c, 0.62), rim: c3(0x90ff90, 0.45),
    fog: c3(0x1c3320, 0.8), fogParams: [0.02, 1, 0.3], skyTop: c3(0x0c1414), skyHorizon: c3(0x2c4a2c, 0.7),
    moonDir: [0, -1, 0], moonSize: 0.01, moon: [0, 0, 0], stars: 0, clouds: 0.3, exposure: 1.15,
  },
  fajar: {
    sunDir: [-0.5, 0.42, -0.6], sun: c3(0xffd09a, 2.3), ambSky: c3(0x9cc0ff, 0.75), ambGround: c3(0xb08060, 0.55), rim: c3(0xffd8a0, 0.7),
    fog: c3(0xffb890, 0.75), fogParams: [0.011, 1.5, 0.1], skyTop: c3(0x4a90e0, 0.9), skyHorizon: c3(0xffc890, 1.0),
    moonDir: [-0.3, 0.16, -1], moonSize: 0.1, moon: c3(0xfff0b0, 4), stars: 0, clouds: 0.7, exposure: 1.0,
  },
};

interface Ctx {
  /** Dekorasi yang menjatuhkan bayangan. */
  p: Pen;
  /** Lantai, plafon, benda jauh: tanpa bayangan. */
  n: Pen;
  path: RailPath;
  rnd: () => number;
  sign: SignSheet;
  lights: PointLight[];
  dyn: ((p: Pen, t: number) => void)[];
  taken: { x: number; z: number; r: number }[];
}

/** Samakan posisi pena tanpa-bayangan dengan pena utama. */
const sync = (c: Ctx) => c.n.reset(c.p.m);
const pick = <T>(c: Ctx, a: readonly T[]): T => a[Math.floor(c.rnd() * a.length)];

/** Titik dunia dari matriks pena saat ini. */
const spot = (p: Pen, x: number, y: number, z: number): Vec3 => {
  const m = p.m;
  return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
};

/**
 * Tebarkan dekorasi di kiri-kanan rel. Pena sudah berada di posisinya dan
 * sumbu +Z menghadap ke jalan. Slot yang menabrak jalan atau benda lain dilewati.
 */
function row(c: Ctx, o: { step: number; off: number; r: number; jitter?: number; chance?: number; caps?: boolean; start?: number; /** Geser lingkaran tabrakan ke belakang, untuk bangunan dalam. */ deep?: number }, f: (side: number, i: number) => void) {
  let i = 0;
  const place = (x: number, z: number, fx: number, fz: number, side: number) => {
    i++;
    if (o.chance !== undefined && c.rnd() > o.chance) return;
    const j = o.jitter ?? 0;
    x += (c.rnd() - 0.5) * j;
    z += (c.rnd() - 0.5) * j;
    if (c.path.inside(x, z, o.off - c.path.half - 0.3 - j / 2)) return;
    if (o.r > 0) {
      const cx = x - fx * (o.deep ?? 0), cz = z - fz * (o.deep ?? 0);
      if (c.taken.some((t) => Math.hypot(t.x - cx, t.z - cz) < t.r + o.r)) return;
      c.taken.push({ x: cx, z: cz, r: o.r });
    }
    for (const p of [c.p, c.n]) p.reset().move(x, 0, z).ry(Math.atan2(fx, fz));
    f(side, i);
  };
  const { segs } = c.path;
  segs.forEach((g, gi) => {
    for (let s = -o.off + (o.start ?? 0); s <= g.len + o.off; s += o.step)
      for (const side of [-1, 1]) {
        const rx = -g.dz * side, rz = g.dx * side;
        place(g.x + g.dx * s + rx * o.off, g.z + g.dz * s + rz * o.off, -rx, -rz, side);
      }
    if (o.caps === false) return;
    for (const [on, k, d] of [[gi === 0, 0, -1], [gi === segs.length - 1, g.len, 1]] as const) {
      if (!on) continue;
      for (let l = -o.off; l <= o.off; l += o.step)
        place(g.x + g.dx * (k + d * (o.off + 0.31)) - g.dz * l, g.z + g.dz * (k + d * (o.off + 0.31)) + g.dx * l, -g.dx * d, -g.dz * d, d);
    }
  });
}

function ground(c: Ctx, color: number, pat: number, road: number, roadPat: number, roadHalf: number) {
  const n = c.n.reset();
  const xs = c.path.segs.flatMap((g) => [g.x, g.x + g.dx * g.len]), zs = c.path.segs.flatMap((g) => [g.z, g.z + g.dz * g.len]);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2, mz = (Math.min(...zs) + Math.max(...zs)) / 2;
  n.part('plane', color, mx, -0.02, mz, 420, 1, 420, { pat, line: 0 });
  c.path.segs.forEach((g, i) => {
    n.reset().move(g.x + (g.dx * g.len) / 2, 0, g.z + (g.dz * g.len) / 2).ry(Math.atan2(g.dx, g.dz));
    n.part('box', road, 0, -0.045 + i * 0.002, 0, roadHalf * 2, 0.1, g.len + roadHalf * 2, { pat: roadPat, line: 0 });
  });
}

// ---------------------------------------------------------------- properti bersama

function lamp(c: Ctx, color: number, power: number, h = 4.6, pole = 0x39405a) {
  const p = c.p;
  p.part('cyl8', pole, 0, 0.25, 0, 0.34, 0.5, 0.34, { taper: -0.4 });
  p.part('cyl8', pole, 0, h / 2, 0, 0.13, h, 0.13);
  p.rod(pole, [0, h, 0], [0, h + 0.35, 1.1], 0.05);
  p.part('rbox', pole, 0, h + 0.36, 1.25, 0.36, 0.12, 0.6);
  c.n.part('rbox', color, 0, h + 0.28, 1.25, 0.28, 0.1, 0.5, { glow: 5, line: 0 });
  c.lights.push({ pos: spot(p, 0, h, 1.4), color: c3(color, power), radius: 13 });
}

function tree(c: Ctx, leaf: number, trunk = 0x5a3c34) {
  const p = c.p, h = 1.8 + c.rnd() * 1.2;
  p.ry(c.rnd() * TAU);
  p.part('cyl8', trunk, 0, h / 2, 0, 0.42, h, 0.42, { taper: -0.5 });
  p.part('sphere', leaf, 0, h + 0.9, 0, 2.6, 2.2, 2.6);
  p.part('ball', leaf, 0.9, h + 0.4, 0.3, 1.6, 1.4, 1.6);
  p.part('ball', leaf, -0.8, h + 0.5, 0.5, 1.7, 1.5, 1.7);
  p.part('ball', leaf, 0.1, h + 1.8, -0.4, 1.7, 1.4, 1.6);
}

function crate(c: Ctx, s: number, y = 0) {
  const p = c.p;
  p.part('rbox', 0xb07a45, 0, y + s / 2, 0, s, s, s, { pat: PAT.wood });
  for (const k of [-1, 1]) p.part('box', 0x7a4e2a, 0, y + s / 2 + k * s * 0.42, 0, s * 1.03, s * 0.1, s * 1.03, { line: 0.5 });
}

function barrel(c: Ctx, color: number) {
  const p = c.p;
  p.part('cyl', color, 0, 0.5, 0, 0.68, 1, 0.68);
  for (const y of [0.05, 0.5, 0.95]) p.part('cyl', color, 0, y, 0, 0.74, 0.06, 0.74, { line: 0.5 });
  p.part('box', 0xffd23a, 0, 0.72, 0.33, 0.26, 0.24, 0.06, { line: 0 });
}

function cone(c: Ctx) {
  c.p.part('rbox', 0xe8541f, 0, 0.03, 0, 0.46, 0.06, 0.46).part('cone', 0xff6a2a, 0, 0.36, 0, 0.36, 0.7, 0.36, { pat: PAT.stripes });
}

function gerobak(c: Ctx, name: string, color: number) {
  const p = c.p;
  sync(c);
  p.part('rbox', color, 0, 0.85, 0, 2, 0.8, 0.95, { pat: PAT.wood });
  p.part('box', 0xbfe3ea, 0, 1.55, 0, 1.8, 0.6, 0.75, { glow: 0.35 });
  for (const x of [-0.92, 0.92]) for (const z of [-0.4, 0.4]) p.rod(0xf2ead8, [x, 1.2, z], [x, 2.25, z], 0.03);
  p.part('box', 0xe8443a, 0, 2.3, 0, 2.4, 0.14, 1.4, { pat: PAT.awning, taper: 0 });
  for (const s of [-1, 1]) p.turned('torus', 0x2b2632, s * 0.62, 0.4, 0.5, 1.57, 0, 0, 0.8, 0.9, 0.8);
  p.rod(0x8a5a34, [-1, 0.9, 0.2], [-1.6, 1, 0.2], 0.035);
  for (let i = 0; i < 4; i++) p.part('ball', 0xe0c8a0, -0.6 + i * 0.4, 1.42, 0.2, 0.26, 0.26, 0.26, { line: 0.5 });
  c.sign.put(p, 0, 1.0, 0.5, 1.6, name, { bg: '#fff3d0', fg: '#c1292e', border: '#c1292e' }, 0.8);
  c.n.part('ball', 0xffe0a0, 0, 2.05, 0.3, 0.16, 0.16, 0.16, { glow: 6, line: 0 });
}

function plantPot(c: Ctx) {
  const p = c.p;
  p.part('cyl', 0xc4643a, 0, 0.25, 0, 0.5, 0.5, 0.5, { taper: 0.35 });
  for (let i = 0; i < 6; i++) p.turned('cone', 0x3f9e54, Math.sin(i) * 0.12, 0.85, Math.cos(i) * 0.12, Math.sin(i * 2.1) * 0.5, 0, Math.cos(i * 1.7) * 0.5, 0.18, 0.9, 0.08);
}

// ---------------------------------------------------------------- Stage 1: kota

const SHOPS = ['WARUNG BAKSO', 'WARKOP 24 JAM', 'FOTOKOPI', 'PANGKAS RAMBUT', 'TOKO KELONTONG', 'WARNET', 'LAUNDRY KILAT', 'MARTABAK', 'APOTEK', 'PECEL LELE', 'TAMBAL BAN', 'KOS PUTRA'];

function ruko(c: Ctx, i: number) {
  const { p, n } = c;
  const w = 7.4, floors = 2 + Math.floor(c.rnd() * 3), h = 1 + floors * 3.1;
  const wall = pick(c, [0xe08a5a, 0x5aa7a0, 0xd8b45a, 0xb56a9a, 0x6f8fd0, 0xc96a5c, 0x86b06a]);
  p.move(0, 0, -2.6);
  sync(c);
  p.part('box', wall, 0, h / 2, 0, w, h, 5.2, { line: 1.5 });
  p.part('box', 0xefe3cc, 0, h, 0, w + 0.3, 0.3, 5.5);
  p.part('box', 0x4b5166, 0, 1.45, 2.6, w - 1.6, 2.7, 0.12, { pat: PAT.metal });
  for (let k = 0; k < 7; k++) p.part('box', 0x646c86, 0, 0.35 + k * 0.38, 2.68, w - 1.7, 0.07, 0.05, { line: 0 });
  const aw = pick(c, [0xd8353a, 0x2f8fd0, 0x2fa05a, 0xe89a2a]);
  p.turned('box', aw, 0, 3.05, 3.25, 0.32, 0, 0, w - 0.6, 0.1, 1.5, { pat: PAT.awning });
  c.sign.put(p, 0, 3.75, 2.68, 4.8, SHOPS[i % SHOPS.length], { bg: pick(c, ['#b3261e', '#174ea6', '#0d652d', '#7a1fa2', '#b06000']) }, 1.5);
  for (let f = 1; f < floors; f++)
    for (const x of [-2.3, 0, 2.3]) {
      const y = 2.9 + f * 2.75, on = c.rnd() < 0.42;
      if (y > h - 0.9) continue;
      p.part('box', 0xf4ead4, x, y, 2.6, 1.5, 1.6, 0.14);
      n.part('box', on ? 0xffc65c : 0x2a3458, x, y, 2.66, 1.24, 1.34, 0.1, { glow: on ? 1.7 : 0, line: 0 });
      p.part('box', 0xf4ead4, x, y, 2.73, 0.07, 1.34, 0.04, { line: 0 });
      if (c.rnd() < 0.35) p.part('rbox', 0xe6e8ec, x, y - 1.05, 2.85, 0.9, 0.5, 0.5);
    }
  if (c.rnd() < 0.6) {
    // Toren air oranye di atap
    p.part('cyl', 0xff8a2a, 1.8, h + 1.15, -0.4, 1.4, 1.5, 1.4).part('hemi', 0xff8a2a, 1.8, h + 1.9, -0.4, 1.4, 0.6, 1.4);
    p.part('box', 0x565c72, 1.8, h + 0.3, -0.4, 1.3, 0.35, 1.3);
  }
}

function angkot(c: Ctx, color: number) {
  const p = c.p;
  sync(c);
  p.part('rbox', color, 0, 0.95, 0, 1.75, 1.1, 3.7);
  p.part('rbox', color, 0, 1.62, -0.2, 1.62, 0.85, 3.0);
  p.part('box', 0x9fd4e6, 0, 1.68, -0.2, 1.66, 0.45, 2.6, { glow: 0.15 });
  p.part('box', 0x9fd4e6, 0, 1.66, -0.2, 1.3, 0.45, 3.04, { glow: 0.15 });
  p.part('box', 0xf6f2e4, 0, 0.95, 0, 1.78, 0.18, 3.72, { line: 0 });
  for (const x of [-0.8, 0.8]) for (const z of [-1.15, 1.15]) p.turned('cyl', 0x201d28, x, 0.36, z, 0, 0, 1.57, 0.72, 0.28, 0.72).turned('cyl', 0xc8ccd6, x * 1.15, 0.36, z, 0, 0, 1.57, 0.36, 0.12, 0.36, { line: 0 });
  for (const x of [-0.6, 0.6]) c.n.part('ball', 0xffe6a0, x, 0.95, 1.85, 0.3, 0.3, 0.12, { glow: 3.5, line: 0 });
  p.part('rbox', 0xd8dce4, 0, 0.55, 1.88, 1.7, 0.2, 0.14);
}

function kota(c: Ctx) {
  ground(c, 0x4a4458, PAT.soil, 0x4c5068, PAT.asphalt, 4.4);
  // Trotoar dan marka jalan
  row(c, { step: 2, off: 5.3, r: 0, caps: false }, () => c.n.part('box', 0x9a92a6, 0, 0.05, 0, 2.02, 0.2, 1.7, { pat: PAT.tile, line: 0 }));
  for (const g of c.path.segs)
    for (let s = 2; s < g.len - 5; s += 4)
      c.n.reset().move(g.x + g.dx * s, 0.013, g.z + g.dz * s).ry(Math.atan2(g.dx, g.dz)).part('plane', 0xe9e3d2, 0, 0, 0, 0.18, 1, 1.9, { line: 0 });
  row(c, { step: 7.6, off: 6.4, r: 3.6, deep: 3.9 }, (_, i) => ruko(c, i));
  row(c, { step: 15, off: 5.2, r: 0.4, start: 6 }, () => lamp(c, 0xffb45a, 5.5));
  row(c, { step: 24, off: 4.5, r: 2, start: 14, caps: false }, (_, i) => {
    c.p.ry(1.57 + (c.rnd() - 0.5) * 0.3);
    angkot(c, [0x2f86d8, 0x3aa84a, 0xe0483a][i % 3]);
  });
  row(c, { step: 17, off: 5, r: 1.2, start: 10, caps: false }, (_, i) => gerobak(c, ['BAKSO', 'NASI GORENG', 'SATE', 'CILOK'][i % 4], [0x3a7bd0, 0xd0503a, 0x3a9a5a][i % 3]));
  row(c, { step: 6.5, off: 5, r: 0.5, jitter: 0.8, chance: 0.75, caps: false }, () => {
    const k = c.rnd();
    if (k < 0.35) cone(c);
    else if (k < 0.6) plantPot(c);
    else if (k < 0.8) {
      c.p.part('rbox', 0x3f8f5a, 0, 0.42, 0, 0.6, 0.84, 0.6, { taper: 0.2 }).turned('rbox', 0x4fae70, 0, 0.92, -0.1, -0.5, 0, 0, 0.66, 0.08, 0.66);
    } else crate(c, 0.7);
  });
  // Tiang listrik dan kabel kusut
  for (const g of c.path.segs) {
    let prev: Vec3 | null = null;
    for (let s = 3; s < g.len; s += 13) {
      const x = g.x + g.dx * s - g.dz * -5.9, z = g.z + g.dz * s + g.dx * -5.9;
      if (c.path.inside(x, z, -0.5)) continue;
      c.p.reset();
      c.p.part('cyl8', 0x6a5a58, x, 3.6, z, 0.24, 7.2, 0.24, { taper: -0.3 });
      c.p.turned('box', 0x5a4a48, x, 6.8, z, 0, Math.atan2(g.dx, g.dz), 0, 1.6, 0.12, 0.12);
      const top: Vec3 = [x, 6.9, z];
      if (prev) {
        const a = prev;
        for (let w = 0; w < 3; w++) {
          let q: Vec3 = a;
          for (let k = 1; k <= 6; k++) {
            const u = k / 6;
            const r: Vec3 = [lerp(a[0], top[0], u), 6.9 - w * 0.25 - Math.sin(u * Math.PI) * (0.5 + w * 0.3), lerp(a[2], top[2], u)];
            c.n.reset().rod(0x15121c, q, r, 0.022, { line: 0 });
            q = r;
          }
        }
      }
      prev = top;
    }
  }
  // Spanduk melintang
  const banner = (s: number, text: string, sub: string) => {
    const a = c.path.at(s);
    c.p.reset().move(a.x, 0, a.z).ry(Math.atan2(-a.dx, -a.dz));
    c.p.rod(0x2a2433, [-6, 5.4, 0], [6, 5.4, 0], 0.03).part('box', 0x1f7a38, 0, 4.85, -0.03, 6.2, 1.55, 0.04);
    c.sign.put(c.p, 0, 4.85, 0.01, 6, text, { bg: '#18a349', fg: '#f7ffd0', sub }, 1.1);
  };
  banner(26, 'LEMBUR-X', 'MELEK TERUS SAMPAI PAGI');
  banner(84, 'TIDUR ITU KUNO', 'MINUM LEMBUR-X SEKARANG');
}

// ---------------------------------------------------------------- Stage 2: pasar malam

function tent(c: Ctx, i: number) {
  const p = c.p;
  const col = [0xe8344e, 0x2f8fe0, 0xf2a62a, 0x9a4ae0, 0x2fae7a][i % 5];
  p.move(0, 0, -1.6);
  sync(c);
  for (const x of [-1.8, 1.8]) for (const z of [-1.4, 1.4]) p.part('cyl8', 0xf4ead4, x, 1.3, z, 0.1, 2.6, 0.1);
  p.part('box', 0x5a2f4a, 0, 1.4, -1.45, 3.7, 2.6, 0.08, { pat: PAT.awning });
  p.part('rbox', col, 0, 0.55, 1.1, 3.8, 1.1, 0.7);
  p.part('box', 0xfff0cf, 0, 1.13, 1.1, 4, 0.08, 0.9);
  p.part('cone', col, 0, 3.5, 0, 6, 2, 5.2, { pat: PAT.awning });
  p.part('cyl', col, 0, 2.45, 0, 5.4, 0.3, 4.7, { pat: PAT.awning });
  p.part('ball', 0xffe04a, 0, 4.55, 0, 0.3, 0.3, 0.3, { glow: 1.5 });
  c.sign.put(p, 0, 0.6, 1.48, 2.8, ['LEMPAR GELANG', 'GULALI', 'JAGUNG BAKAR', 'TEMBAK KALENG', 'RUMAH HANTU', 'ES CENDOL'][i % 6], { bg: '#fff3d0', fg: '#a01846', border: '#a01846' }, 0.9);
  for (let k = 0; k < 5; k++) {
    const x = -1.4 + k * 0.7;
    if (i % 2) p.part('ball', [0xff8fc0, 0x8fd8ff, 0xffe08a][k % 3], x, 1.42, 1.1, 0.42, 0.5, 0.42);
    else p.part('cyl', [0xe8344e, 0x2fae7a, 0xf2c230][k % 3], x, 1.36, 1.1, 0.24, 0.4, 0.24);
  }
  c.n.part('ball', 0xffd890, 0, 2.2, 0.6, 0.24, 0.24, 0.24, { glow: 6, line: 0 });
  if (i % 2) c.lights.push({ pos: spot(p, 0, 2.1, 1.6), color: c3([0xff9a5a, 0xff6aa0, 0xffc05a][i % 3], 4), radius: 9 });
}

function pasar(c: Ctx) {
  ground(c, 0x5c4a3a, PAT.soil, 0x8a6a50, PAT.soil, 5.4);
  // Wahana besar dipasang lebih dulu supaya dapat tempat
  const wheels: { m: Float32Array; r: number; y: number }[] = [];
  const seat = [0xe8344e, 0xffc93c, 0x2f8fe0, 0x3ac07a, 0xb04ae0, 0xff8a2a];
  const wheel = (x: number, z: number, ry: number, r: number) => {
    c.taken.push({ x, z, r: 6 });
    c.p.reset().move(x, 0, z).ry(ry);
    for (const s of [-1, 1]) for (const k of [-1, 1]) c.p.rod(0xf4ead4, [k * r * 0.55, 0, s * 1.3], [0, r + 1.4, s * 0.9], 0.16);
    wheels.push({ m: new Float32Array(c.p.m), r, y: r + 1.4 });
  };
  wheel(-17, -34, 1.0, 7.5);
  wheel(-26, -84, 0.2, 8.5);
  wheel(-63, -134, 0.7, 8.5);
  c.dyn.push((p, t) => {
    for (const w of wheels) {
      p.reset(w.m).move(0, w.y, 0).rz(t * 0.22);
      const N = 12;
      for (const s of [-0.8, 0.8])
        for (let i = 0; i < N; i++) {
          const a = (i / N) * TAU, b = ((i + 1) / N) * TAU;
          p.rod(0xff5a8a, [Math.cos(a) * w.r, Math.sin(a) * w.r, s], [Math.cos(b) * w.r, Math.sin(b) * w.r, s], 0.08, { glow: 0.3 });
          p.rod(0xf4ead4, [0, 0, s], [Math.cos(a) * w.r, Math.sin(a) * w.r, s], 0.045);
          p.part('ball', [0xffe07a, 0x7ae0ff, 0xff8ac0][(i + Math.floor(t * 3)) % 3], Math.cos(a) * w.r, Math.sin(a) * w.r, s * 1.15, 0.32, 0.32, 0.32, { glow: 4, line: 0 });
        }
      for (let i = 0; i < N; i += 2) {
        const a = (i / N) * TAU;
        p.push().move(Math.cos(a) * w.r, Math.sin(a) * w.r, 0).rz(-t * 0.22);
        p.part('rbox', seat[i / 2], 0, -0.9, 0, 1.3, 0.8, 1.2).part('cone', seat[i / 2], 0, 0.1, 0, 1.6, 0.6, 1.5);
        p.pop();
      }
    }
  });
  // Komidi putar
  const cx = 14, cz = -46;
  c.taken.push({ x: cx, z: cz, r: 5.5 });
  c.p.reset().move(cx, 0, cz);
  c.p.part('cyl', 0xf2a62a, 0, 0.2, 0, 9, 0.4, 9, { pat: PAT.awning }).part('cone', 0xe8344e, 0, 5.2, 0, 10, 2.4, 10, { pat: PAT.awning }).part('cyl', 0xfff0cf, 0, 2.3, 0, 1.2, 4, 1.2);
  c.lights.push({ pos: [cx - 3, 3, cz], color: c3(0xffb060, 6), radius: 13 });
  c.dyn.push((p, t) => {
    p.reset().move(cx, 0, cz).ry(t * 0.5);
    for (let i = 0; i < 6; i++) {
      p.push().ry((i / 6) * TAU).move(3.3, 1.35 + Math.sin(t * 2 + i * 2) * 0.35, 0);
      const col = seat[i];
      p.part('cyl8', 0xffe07a, 0, 0.7, 0, 0.09, 4, 0.09, { line: 0.5 });
      p.part('sphere', 0xfff4e4, 0, 0, 0, 0.55, 0.6, 1.3).part('rbox', col, 0, 0.27, 0, 0.5, 0.14, 0.5);
      p.turned('sphere', 0xfff4e4, 0, 0.5, 0.62, 0.5, 0, 0, 0.32, 0.75, 0.36).part('sphere', 0xfff4e4, 0, 0.82, 0.85, 0.3, 0.3, 0.52);
      p.part('ball', col, 0, 0.75, 0.5, 0.12, 0.55, 0.3);
      for (const x of [-0.16, 0.16]) for (const z of [-0.4, 0.4]) p.turned('cyl8', 0xfff4e4, x, -0.45, z, z, 0, 0, 0.13, 0.6, 0.13);
      p.pop();
    }
  });
  row(c, { step: 6.4, off: 6.2, r: 2.9, deep: 2.6 }, (_, i) => tent(c, i));
  row(c, { step: 9, off: 5.2, r: 0.5, jitter: 0.6, chance: 0.8, start: 3 }, () => {
    if (c.rnd() < 0.55) {
      // Balon gas
      const p = c.p;
      p.part('rbox', 0x4a3a5a, 0, 0.2, 0, 0.4, 0.4, 0.4);
      for (let i = 0; i < 5; i++) {
        const x = Math.sin(i * 2.4) * 0.5, y = 2.3 + (i % 3) * 0.45, z = Math.cos(i * 2.4) * 0.4;
        p.rod(0xf4f4f4, [0, 0.4, 0], [x, y, z], 0.008, { line: 0 }).part('sphere', seat[i], x, y + 0.3, z, 0.56, 0.68, 0.56, { glow: 0.12 });
      }
    } else crate(c, 0.8);
  });
  row(c, { step: 9, off: 14, r: 2.2, jitter: 4 }, () => tree(c, pick(c, [0x3a6a5a, 0x4a7a4a, 0x35605f])));
  // Lampu gantung melintang jalan
  for (const g of c.path.segs)
    for (let s = 2; s < g.len + 3; s += 6) {
      c.n.reset().move(g.x + g.dx * s, 0, g.z + g.dz * s).ry(Math.atan2(g.dx, g.dz));
      let q: Vec3 = [-6, 5, 0];
      for (let k = 1; k <= 12; k++) {
        const u = k / 12, r: Vec3 = [-6 + u * 12, 5 - Math.sin(u * Math.PI) * 1.1, 0];
        c.n.rod(0x1c1524, q, r, 0.015, { line: 0 });
        if (k < 12) c.n.part('ball', [0xffd45a, 0xff6a8a, 0x6ad8ff, 0x8aff9a][k % 4], r[0], r[1] - 0.14, 0, 0.2, 0.24, 0.2, { glow: 4.5, line: 0 });
        q = r;
      }
      if (Math.floor(s / 6) % 2) c.lights.push({ pos: [g.x + g.dx * s, 3.7, g.z + g.dz * s], color: c3(0xffb070, 4.2), radius: 11 });
    }
}

// ---------------------------------------------------------------- Stage 3: kuburan

function grave(c: Ctx, i: number) {
  const p = c.p;
  p.rz((c.rnd() - 0.5) * 0.16);
  sync(c);
  const stone = pick(c, [0x9aa8a8, 0x8a9a94, 0xb0b0a0]);
  p.part('rbox', 0x5a6a50, 0, 0.12, -0.7, 0.95, 0.26, 1.7);
  p.part('box', stone, 0, 0.1, -0.7, 1.15, 0.2, 1.95);
  if (i % 3 === 0) p.part('rbox', stone, 0, 0.62, 0.22, 0.75, 1.1, 0.2).part('cyl', stone, 0, 0.3, 0.22, 0.2, 0.1, 0.2);
  else if (i % 3 === 1) p.part('box', stone, 0, 0.5, 0.22, 0.66, 0.9, 0.18).turned('cyl', stone, 0, 0.95, 0.22, 1.57, 0, 0, 0.66, 0.18, 0.66);
  else p.part('cyl', stone, 0, 0.5, 0.22, 0.3, 0.9, 0.3, { taper: -0.25 }).part('ball', stone, 0, 1.02, 0.22, 0.34, 0.34, 0.34);
  if (c.rnd() < 0.4) p.part('ball', 0x5f8a4a, 0.3, 0.12, 0.35, 0.5, 0.26, 0.4, { line: 0.6 });
  if (c.rnd() < 0.35) {
    p.part('cyl', 0xf6efdc, -0.32, 0.26, 0.4, 0.1, 0.24, 0.1);
    c.n.part('cone', 0xffb040, -0.32, 0.46, 0.4, 0.07, 0.18, 0.07, { glow: 7, line: 0 });
  }
}

function kamboja(c: Ctx) {
  const p = c.p;
  p.ry(c.rnd() * TAU);
  const bark = 0x7a6a66;
  const grow = (l: number, r: number, depth: number) => {
    p.part('cyl8', bark, 0, l / 2, 0, r * 1.75, l * 1.06, r * 1.75, { taper: -0.28 });
    p.move(0, l, 0);
    if (depth === 0) {
      for (let i = 0; i < 4; i++) p.push().ry(i * 1.57 + c.rnd()).rx(0.9).turned('ball', 0x3f8a5c, 0, 0.35, 0, 0, 0, 0, 0.26, 0.75, 0.07, { line: 0.6 }).pop();
      p.part('ball', 0xfff6d8, 0, 0.14, 0, 0.26, 0.18, 0.26, { glow: 0.5, line: 0.6 });
      return;
    }
    for (let i = 0; i < 3; i++) {
      p.push().ry((i / 3) * TAU + c.rnd()).rx(0.5 + c.rnd() * 0.35);
      grow(l * 0.72, r * 0.72, depth - 1);
      p.pop();
    }
  };
  grow(1.35, 0.2, 2);
}

function kuburan(c: Ctx) {
  ground(c, 0x4a7058, PAT.soil, 0x86785e, PAT.soil, 3.2);
  row(c, { step: 11, off: 7.5, r: 1.3, jitter: 1.6, start: 3 }, () => kamboja(c));
  row(c, { step: 2.3, off: 5.3, r: 0.95, jitter: 0.5, chance: 0.9 }, (_, i) => grave(c, i));
  row(c, { step: 2.6, off: 8.4, r: 1.0, jitter: 0.8, chance: 0.8 }, (_, i) => grave(c, i));
  row(c, { step: 3, off: 11.4, r: 1.0, jitter: 1, chance: 0.6 }, (_, i) => grave(c, i));
  row(c, { step: 12, off: 4.6, r: 0.3, start: 5, caps: false }, () => {
    // Lentera bambu
    const p = c.p;
    p.rod(0x9a7a4a, [0, 0, 0], [0.1, 2.3, 0], 0.05).rod(0x9a7a4a, [0.1, 2.3, 0], [0.1, 2.4, 0.6], 0.035);
    p.part('cyl', 0x3a2c2a, 0.1, 2.16, 0.6, 0.34, 0.06, 0.34).part('cyl', 0x3a2c2a, 0.1, 1.76, 0.6, 0.34, 0.06, 0.34);
    c.n.part('cyl', 0xffc060, 0.1, 1.96, 0.6, 0.26, 0.34, 0.26, { glow: 3.5, line: 0 });
    c.lights.push({ pos: spot(p, 0.1, 2, 1), color: c3(0xffa550, 5.5), radius: 10 });
  });
  row(c, { step: 7, off: 16, r: 2.4, jitter: 3 }, () => {
    if (c.rnd() < 0.5) return tree(c, pick(c, [0x1f5a50, 0x28685a, 0x1c4c4c]), 0x3a3a3c);
    for (let i = 0; i < 9; i++) {
      // Rumpun bambu
      const x = (c.rnd() - 0.5) * 2, z = (c.rnd() - 0.5) * 2, h = 5 + c.rnd() * 3, l = (c.rnd() - 0.5) * 1.6;
      c.p.rod(0x5f9a4a, [x, 0, z], [x + l, h, z + l * 0.5], 0.09);
      for (let k = 0; k < 3; k++) c.p.turned('ball', 0x3f7f4c, x + l * (0.6 + k * 0.2), h * (0.65 + k * 0.17), z + l * 0.4, 0.5, k * 2 + i, 0.5, 1.5, 0.12, 0.4, { line: 0.6 });
    }
  });
  row(c, { step: 2.4, off: 13, r: 0, caps: true }, () => {
    c.p.part('box', 0x5a4438, 0, 0.75, 0, 0.14, 1.5, 0.1).part('box', 0x5a4438, 0, 1.1, 0.04, 2.5, 0.12, 0.07).part('box', 0x5a4438, 0, 0.55, 0.04, 2.5, 0.12, 0.07);
  });
  // Gapura masuk
  const gate = (s: number, text: string, sub: string) => {
    const a = c.path.at(s);
    const p = c.p.reset().move(a.x, 0, a.z).ry(Math.atan2(-a.dx, -a.dz));
    for (const x of [-3.9, 3.9]) {
      p.part('box', 0x8a6a5a, x, 1.6, 0, 1, 3.2, 1, { pat: PAT.brick }).part('box', 0xb0a08a, x, 3.3, 0, 1.3, 0.25, 1.3);
      p.part('cone', 0x8a4a3a, x, 4, 0, 1.4, 1.3, 1.4);
    }
    p.part('box', 0x6a4a3a, 0, 3.75, 0, 7.6, 0.9, 0.35);
    c.sign.put(p, 0, 3.75, 0.19, 3.6, text, { bg: '#2c3f38', fg: '#e8f5c8', sub }, 1.2);
  };
  gate(6.5 + 14, 'BUKIT KAMBOJA', 'TAMU HARAP LAPOR');
  gate(92, 'RUMAH TERAKHIR', 'BUKA 24 JAM');
}

// ---------------------------------------------------------------- Stage 4: rumah sakit

/** Tinggi plafon; bos stage ini harus muat berdiri di bawahnya. */
const RS_CEILING = 4.7;

function rs(c: Ctx) {
  const H = RS_CEILING, W = c.path.half;
  ground(c, 0x203038, PAT.none, 0xcfe4de, PAT.tile, W);
  for (const g of c.path.segs) {
    c.n.reset().move(g.x + (g.dx * g.len) / 2, H + 0.05, g.z + (g.dz * g.len) / 2).ry(Math.atan2(g.dx, g.dz));
    c.n.part('box', 0xb8cfcb, 0, 0, 0, W * 2, 0.1, g.len + W * 2, { pat: PAT.tile, line: 0 });
  }
  const names = ['IGD', 'RADIOLOGI', 'FARMASI', 'RUANG MAWAR', 'RUANG MELATI', 'POLI GIGI', 'KAMAR MAYAT', 'TOILET', 'LABORATORIUM'];
  row(c, { step: 2, off: W, r: 0 }, (_, i) => {
    const p = c.p, n = c.n;
    n.part('box', 0xe2f0ea, 0, H / 2 + 0.55, -0.1, 2.02, H - 1.1, 0.2, { line: 0 });
    n.part('box', 0x3fa59a, 0, 0.55, -0.09, 2.02, 1.1, 0.2, { line: 0 });
    n.part('box', 0xf6fbf6, 0, 1.12, 0.02, 2.02, 0.1, 0.08, { line: 0.4 });
    n.part('box', 0x2b6f6c, 0, 0.08, 0.02, 2.02, 0.16, 0.06, { line: 0 });
    if (i % 5 === 1) {
      p.part('box', 0xf6fbf6, 0, 1.2, 0.02, 1.5, 2.4, 0.12);
      p.part('box', pick(c, [0x4a8fb0, 0x5a9a7a, 0xc07a5a]), 0, 1.17, 0.06, 1.26, 2.26, 0.1);
      p.part('box', 0xbfeef0, 0.0, 1.65, 0.12, 0.5, 0.6, 0.02, { glow: c.rnd() < 0.5 ? 0.9 : 0.1 });
      p.part('ball', 0xe0e4ea, 0.46, 1.08, 0.15, 0.11, 0.11, 0.11);
      c.sign.put(p, 0, 2.72, 0.1, 1.5, names[i % names.length], { bg: '#0f6b66', fg: '#eafff6' }, 1.3);
    } else if (i % 5 === 3 && c.rnd() < 0.7) {
      p.part('rbox', 0xffffff, 0, 1.75, 0.05, 1.1, 0.8, 0.06);
      p.part('box', pick(c, [0xe86a5a, 0xf2b63a, 0x5ab0e0]), 0, 1.75, 0.085, 0.9, 0.6, 0.02, { line: 0 });
      p.part('ball', 0xffffff, -0.15, 1.75, 0.1, 0.3, 0.34, 0.03, { line: 0 });
    }
  });
  row(c, { step: 4.6, off: W - 0.65, r: 0.8, chance: 0.62, start: 2, caps: false }, (_, i) => {
    const p = c.p;
    switch (i % 5) {
      case 0: // Ranjang dorong
        p.ry(1.57 + (c.rnd() - 0.5) * 0.25);
        p.part('rbox', 0xf4fafa, 0, 0.78, 0, 0.8, 0.18, 2).part('rbox', 0xffffff, 0, 0.92, -0.75, 0.6, 0.14, 0.4).part('rbox', 0x6ac0c8, 0, 0.88, 0.35, 0.84, 0.12, 1.2);
        for (const x of [-0.33, 0.33]) for (const z of [-0.8, 0.8]) p.rod(0xb8c4cc, [x, 0.1, z], [x, 0.7, z], 0.025).part('ball', 0x2a2f38, x, 0.08, z, 0.15, 0.15, 0.15);
        break;
      case 1: // Tiang infus
        p.rod(0xc8d4dc, [0, 0.1, 0], [0, 2, 0], 0.022).part('cyl', 0x8a98a4, 0, 0.06, 0, 0.55, 0.05, 0.55).part('rbox', 0x9dff8a, 0.1, 1.75, 0, 0.16, 0.34, 0.08, { glow: 0.7 }).rod(0xc8d4dc, [-0.14, 2, 0], [0.14, 2, 0], 0.018);
        break;
      case 2: // Bangku tunggu
        for (const x of [-0.6, 0, 0.6]) p.part('rbox', 0xf2a23a, x, 0.48, 0, 0.54, 0.09, 0.5).part('rbox', 0xf2a23a, x, 0.82, -0.24, 0.54, 0.6, 0.08);
        p.part('box', 0x6a7680, 0, 0.4, 0, 1.8, 0.06, 0.1).part('box', 0x6a7680, -0.7, 0.2, 0, 0.06, 0.4, 0.4).part('box', 0x6a7680, 0.7, 0.2, 0, 0.06, 0.4, 0.4);
        break;
      case 3:
        plantPot(c);
        break;
      default: // Mesin minuman
        p.part('rbox', 0x2fae4a, 0, 1.05, -0.15, 1, 2.1, 0.7).part('box', 0x0f2a18, -0.12, 1.3, 0.21, 0.62, 1.1, 0.02, { line: 0 });
        for (let k = 0; k < 9; k++) p.part('cyl8', 0x5dff7a, -0.32 + (k % 3) * 0.2, 0.95 + Math.floor(k / 3) * 0.35, 0.23, 0.12, 0.24, 0.06, { glow: 1.1, line: 0 });
        c.sign.put(p, 0, 1.98, 0.215, 0.9, 'LEMBUR-X', { bg: '#d8ff5a', fg: '#0d652d' }, 1.4);
        c.lights.push({ pos: spot(p, 0, 1.3, 0.9), color: c3(0x6aff8a, 2.6), radius: 5 });
    }
  });
  // Lampu plafon; sebagian berkedip
  const panels: { x: number; z: number; ry: number; light: PointLight; base: Vec3; flick: number }[] = [];
  for (const g of c.path.segs)
    for (let s = 1; s < g.len + 2; s += 6) {
      const x = g.x + g.dx * s, z = g.z + g.dz * s;
      const base = c3(0xe0fff4, 1.7), light = { pos: [x, H - 0.5, z] as Vec3, color: base, radius: 9.6 };
      c.lights.push(light);
      panels.push({ x, z, ry: Math.atan2(g.dx, g.dz), light, base, flick: c.rnd() < 0.35 ? 3 + c.rnd() * 9 : 0 });
    }
  c.dyn.push((p, t) => {
    for (const q of panels) {
      const on = q.flick ? (Math.sin(t * q.flick) + Math.sin(t * q.flick * 2.7 + q.x) > -0.5 ? 1 : 0.12) : 1;
      q.light.color = scale(q.base, on);
      p.reset().move(q.x, H - 0.03, q.z).ry(q.ry).part('box', 0xeafff8, 0, 0, 0, 1.1, 0.08, 1.9, { glow: 1.3 * on, line: 0.4 });
    }
  });
}

// ---------------------------------------------------------------- Stage 5: pabrik

function vat(c: Ctx, r: number, h: number) {
  const p = c.p;
  sync(c);
  p.part('cyl', 0x6a7688, 0, h / 2, 0, r * 2, h, r * 2, { pat: PAT.metal });
  for (const y of [0.2, h * 0.5, h]) p.part('cyl', 0x8a96a8, 0, y, 0, r * 2.12, 0.18, r * 2.12);
  c.n.part('cyl', 0x4aff5a, 0, h + 0.06, 0, r * 1.86, 0.1, r * 1.86, { glow: 1.3, pat: PAT.liquid, line: 0 });
  p.part('box', 0x1a2420, 0, h * 0.5, r * 0.98, 0.5, h * 0.62, 0.14);
  c.n.part('box', 0x5dff6a, 0, h * 0.42, r * 1.03, 0.3, h * 0.42, 0.1, { glow: 2.6, line: 0 });
  c.lights.push({ pos: spot(p, 0, h * 0.6, r + 1.3), color: c3(0x6aff6a, 5), radius: 10 });
}

function pabrik(c: Ctx) {
  ground(c, 0x2a3434, PAT.soil, 0x6a7480, PAT.metal, 6);
  row(c, { step: 2, off: 5.7, r: 0, caps: false }, () => c.n.part('box', 0xf2c22a, 0, 0.02, 0, 2.02, 0.05, 0.34, { pat: PAT.hazard, line: 0 }));
  row(c, { step: 13, off: 9.4, r: 2.6, start: 4 }, () => vat(c, 2.2, 3.2 + c.rnd() * 1.4));
  row(c, { step: 13, off: 7.6, r: 1.6, start: 10 }, (_, i) => {
    const p = c.p;
    if (i % 2) {
      // Panel kontrol
      p.part('rbox', 0x4a5a78, 0, 0.6, 0, 2.6, 1.2, 0.9).turned('rbox', 0x5a6c8c, 0, 1.3, -0.05, 0.6, 0, 0, 2.6, 0.12, 0.9);
      for (let k = 0; k < 8; k++) p.part('ball', [0xff4a4a, 0xffd23a, 0x5dff6a, 0x4ac8ff][k % 4], -1.05 + k * 0.3, 1.42, 0.12, 0.15, 0.11, 0.15, { glow: 1.8, line: 0.4 });
      c.sign.put(p, 0, 0.62, 0.47, 1.9, ['SHIFT MALAM', 'TARGET 200%', 'LIBUR: TIDAK ADA'][i % 3], { bg: '#f2c22a', fg: '#20180a', border: '#20180a' }, 0.9);
    } else {
      crate(c, 1.2);
      c.p.move(0.1, 1.2, 0).ry(0.4);
      crate(c, 0.95);
      c.sign.put(c.p, 0, 0.5, 0.5, 0.8, 'LEMBUR-X', { bg: '#0f5a2a', fg: '#d8ff5a' }, 0.9);
    }
  });
  row(c, { step: 5, off: 6.7, r: 0.6, jitter: 0.5, chance: 0.7, start: 2 }, () => barrel(c, pick(c, [0x3ab05a, 0xe0702a, 0x3a78c0])));
  // Dinding dengan jendela tinggi, rangka, dan pipa
  row(c, { step: 6, off: 13.5, r: 0 }, (_, i) => {
    const { p, n } = c;
    n.part('box', 0x55606e, 0, 5, -0.2, 6.05, 10, 0.4, { pat: PAT.brick, line: 0 });
    n.part('box', 0xffa860, 0, 7.2, 0.02, 3.4, 1.7, 0.1, { glow: 0.55, line: 0 });
    for (const x of [-1.1, 0, 1.1]) n.part('box', 0x2a3038, x, 7.2, 0.08, 0.1, 1.8, 0.08, { line: 0 });
    p.part('box', 0x39424e, -3, 5, 0.25, 0.5, 10, 0.6);
    p.rod([0xd86a3a, 0x3a90b0][i % 2], [-3, 4.6, 0.8], [3, 4.6, 0.8], 0.26).rod(0xc8b03a, [-3, 3.7, 0.7], [3, 3.7, 0.7], 0.15);
  });
  for (const g of c.path.segs)
    for (let s = 0; s < g.len + 6; s += 10) {
      // Balok atap dan lampu gantung
      c.n.reset().move(g.x + g.dx * s, 0, g.z + g.dz * s).ry(Math.atan2(g.dx, g.dz));
      c.n.part('box', 0x39424e, 0, 9.4, 0, 27, 0.5, 0.4).rod(0x20262c, [0, 9.2, 0], [0, 6.6, 0], 0.03, { line: 0 });
      c.n.part('cone', 0xe0702a, 0, 6.6, 0, 1.3, 0.7, 1.3).part('ball', 0xffe0a0, 0, 6.3, 0, 0.5, 0.4, 0.5, { glow: 6, line: 0 });
      c.lights.push({ pos: [g.x + g.dx * s, 5.4, g.z + g.dz * s], color: c3(0xffb870, 6.5), radius: 12 });
    }
  // Konveyor kaleng yang terus berjalan
  const belts: Float32Array[] = [];
  for (const [g, side] of [[c.path.segs[0], -1], [c.path.segs[1], 1], [c.path.segs[2], -1]] as const) {
    c.p.reset().move(g.x + g.dx * g.len * 0.5 - g.dz * side * 6.9, 0, g.z + g.dz * g.len * 0.5 + g.dx * side * 6.9).ry(Math.atan2(g.dx, g.dz));
    belts.push(new Float32Array(c.p.m));
    c.p.part('box', 0x3a4450, 0, 2.55, 0, 1, 0.16, 26).part('box', 0xf2c22a, 0.5, 2.62, 0, 0.08, 0.2, 26).part('box', 0xf2c22a, -0.5, 2.62, 0, 0.08, 0.2, 26);
    for (let z = -12; z <= 12; z += 6) c.p.part('box', 0x39424e, 0, 1.25, z, 0.2, 2.5, 0.2);
  }
  c.dyn.push((p, t) => {
    for (const m of belts) {
      p.reset(m);
      for (let i = 0; i < 18; i++) {
        const z = (((i * 1.44 + t * 1.3) % 26) + 26) % 26 - 13;
        p.part('cyl', 0x3ddc5b, 0, 2.92, z, 0.36, 0.6, 0.36, { glow: 0.5 }).part('cyl', 0xd8dce4, 0, 3.23, z, 0.32, 0.04, 0.32, { line: 0 });
      }
    }
  });
  // Tangki utama di ujung arena terakhir
  const e = c.path.at(c.path.length), g = c.path.segs[2];
  c.p.reset().move(e.x + g.dx * 11, 0, e.z + g.dz * 11).ry(Math.atan2(-g.dx, -g.dz));
  c.n.reset(c.p.m);
  vat(c, 4.2, 6.4);
  c.sign.put(c.p, 0, 5, 4.35, 5, 'TANGKI UTAMA', { bg: '#d8ff5a', fg: '#0d3a1a', border: '#0d3a1a' }, 1.3);
}

// ----------------------------------------------------------------

const BUILD: Record<Env, (c: Ctx) => void> = { kota, pasar, kuburan, rs, pabrik, fajar: kota };

export function buildWorld(r: Renderer, stage: StageDef, env: Env = stage.env): World {
  r.beginStatic();
  const sign = new SignSheet(r);
  const c: Ctx = {
    p: r.penStatic, n: r.penStaticNoShadow, path: new RailPath(stage.points, stage.half), rnd: seeded(stage.points[2][0] + 77), sign, lights: [], dyn: [], taken: [],
  };
  BUILD[env](c);
  r.endStatic();
  sign.upload();
  if (env === 'fajar') for (const l of c.lights) l.color = scale(l.color, 0.12);

  let acc = 0;
  return {
    path: c.path,
    atmos: ATMOS[env],
    lights: c.lights,
    ceiling: env === 'rs' ? RS_CEILING - 0.3 : 8,
    draw: (p, t) => {
      for (const d of c.dyn) d(p, t);
    },
    ambience(fx, eye, dt, t) {
      acc += dt * 14;
      const around = (h: number): Vec3 => [eye[0] + (Math.random() - 0.5) * 26, h, eye[2] + (Math.random() - 0.5) * 26];
      for (; acc > 1; acc--) {
        if (env === 'kuburan') {
          const [x, y, z] = around(0.4 + Math.random() * 2.4);
          fx.emit(x, y, z, { cell: CELL.glow, color: rgb(0xc8ff6a), size: [0.09, 0.16], speed: [0.1, 0.4], life: [1.5, 3], add: 1, alpha: 1 });
        } else if (env === 'pabrik') {
          const [x, , z] = around(0);
          fx.emit(x, 0.2, z, { cell: CELL.glow, color: rgb(0x6aff6a), size: [0.05, 0.12], dir: [0, 1, 0], spread: 0.3, speed: [0.4, 1], life: [2, 4], add: 1 });
        } else if (env === 'pasar' || env === 'fajar') {
          const [x, , z] = around(0);
          const colors = env === 'pasar' ? [rgb(0xff5a8a), rgb(0xffd23a), rgb(0x5ac8ff), rgb(0x7aff8a)] : [rgb(0xfff0c0), rgb(0xb8ffb0)];
          fx.emit(x, 6, z, { cell: env === 'pasar' ? CELL.paper : CELL.glow, color: colors, size: [0.07, 0.13], grow: 1, dir: [Math.sin(t) * 0.3, -1, 0], spread: 0.4, speed: [0.5, 1], life: [4, 6], spin: 4 });
        } else if (env === 'kota' && Math.random() < 0.5) {
          const [x, , z] = around(0);
          fx.emit(x, 0.3 + Math.random(), z, { cell: CELL.paper, color: rgb(0xcfc8e0), size: [0.08, 0.14], grow: 1, dir: [1, 0.15, 0.2], spread: 0.3, speed: [0.8, 2], life: [2, 4], spin: 5, alpha: 0.7 });
        }
      }
    },
    dispose() {
      sign.dispose();
    },
  };
}
