import type { Renderer } from './renderer';
import { type Vec3, rand } from './math';

/** Isi atlas sprite 8×8: A–Z lalu bentuk-bentuk efek. */
export const CELL = { glow: 26, smoke: 27, star: 28, ring: 29, splat: 30, flare: 31, heart: 32, bean: 33, leaf: 34, paper: 35 } as const;
export const letterCell = (c: string) => c.charCodeAt(0) - 65;

const FONT = '"Lilita One", "Arial Black", Impact, sans-serif';

export function paintSpriteAtlas(): HTMLCanvasElement {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S * 8;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const cell = (i: number, f: () => void) => {
    g.save();
    g.translate((i % 8) * S + S / 2, Math.floor(i / 8) * S + S / 2);
    f();
    g.restore();
  };
  const radial = (r: number, stops: [number, number][]) => {
    const h = g.createRadialGradient(0, 0, 0, 0, 0, r);
    for (const [t, a] of stops) h.addColorStop(t, `rgba(255,255,255,${a})`);
    g.fillStyle = h;
    g.fillRect(-S / 2, -S / 2, S, S);
    g.fillStyle = '#fff';
  };
  for (let i = 0; i < 26; i++)
    cell(i, () => {
      g.font = `104px ${FONT}`;
      g.fillText(String.fromCharCode(65 + i), 0, 6);
    });
  cell(CELL.glow, () => radial(62, [[0, 1], [0.25, 0.55], [0.6, 0.13], [1, 0]]));
  cell(CELL.smoke, () => {
    // Awan kartun: gumpalan bulat, bukan asap realistis.
    for (const [x, y, r] of [[0, 4, 34], [-26, 10, 22], [26, 10, 24], [-14, -18, 24], [16, -16, 26]]) {
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    }
  });
  cell(CELL.star, () => {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 24 : 56, a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.fill();
  });
  cell(CELL.ring, () => {
    g.strokeStyle = '#fff';
    g.lineWidth = 9;
    g.beginPath();
    g.arc(0, 0, 50, 0, 7);
    g.stroke();
  });
  cell(CELL.splat, () => {
    g.beginPath();
    g.arc(0, 0, 26, 0, 7);
    g.fill();
    for (let i = 0; i < 9; i++) {
      const a = i * 0.72, r = 30 + (i % 3) * 9;
      g.beginPath();
      g.arc(Math.cos(a) * r, Math.sin(a) * r, 13 - (i % 3) * 3, 0, 7);
      g.fill();
    }
  });
  cell(CELL.flare, () => {
    for (let i = 0; i < 4; i++) {
      g.save();
      g.rotate((i * Math.PI) / 4);
      g.scale(i % 2 ? 0.55 : 1, i % 2 ? 0.05 : 0.09);
      radial(62, [[0, 1], [0.4, 0.5], [1, 0]]);
      g.restore();
    }
    radial(26, [[0, 1], [1, 0]]);
  });
  cell(CELL.heart, () => {
    g.beginPath();
    g.moveTo(0, 48);
    g.bezierCurveTo(-80, -10, -38, -64, 0, -26);
    g.bezierCurveTo(38, -64, 80, -10, 0, 48);
    g.fill();
  });
  cell(CELL.bean, () => {
    g.beginPath();
    g.ellipse(0, 0, 50, 34, 0.5, 0, 7);
    g.fill();
  });
  cell(CELL.leaf, () => {
    g.beginPath();
    g.moveTo(-50, 0);
    g.quadraticCurveTo(0, -46, 50, 0);
    g.quadraticCurveTo(0, 46, -50, 0);
    g.fill();
  });
  cell(CELL.paper, () => g.fillRect(-34, -44, 68, 88));
  return cv;
}

interface P {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; max: number;
  s0: number; s1: number;
  c: Vec3; a: number;
  rot: number; vr: number;
  cell: number; add: number;
  g: number; drag: number; floor: boolean; stretch: number;
}

export interface Emit {
  n?: number;
  cell: number;
  color: Vec3 | Vec3[];
  size?: [number, number];
  /** Kali ukuran di akhir hidup. */
  grow?: number;
  speed?: [number, number];
  /** Arah dasar; tanpa ini menyebar ke segala arah. */
  dir?: Vec3;
  spread?: number;
  life?: [number, number];
  gravity?: number;
  drag?: number;
  alpha?: number;
  add?: number;
  spin?: number;
  /** Sebaran posisi awal. */
  area?: Vec3;
  floor?: boolean;
  upright?: boolean;
}

export class Particles {
  private list: P[] = [];

  emit(x: number, y: number, z: number, e: Emit) {
    const [z0, z1] = e.size ?? [0.1, 0.2], [v0, v1] = e.speed ?? [0, 0], [l0, l1] = e.life ?? [0.4, 0.8];
    const a = e.area ?? [0, 0, 0];
    for (let i = 0; i < (e.n ?? 1); i++) {
      if (this.list.length > 1100) return;
      const th = rand(Math.PI * 2), ph = Math.acos(rand(-1, 1)), v = rand(v0, v1), sp = e.dir ? (e.spread ?? 0.4) : 1;
      const d = e.dir ?? [0, 0, 0];
      const life = rand(l0, l1), s = rand(z0, z1);
      const c = Array.isArray(e.color[0]) ? (e.color as Vec3[])[Math.floor(rand((e.color as Vec3[]).length))] : (e.color as Vec3);
      this.list.push({
        x: x + rand(-a[0], a[0]), y: y + rand(-a[1], a[1]), z: z + rand(-a[2], a[2]),
        vx: (d[0] + Math.sin(ph) * Math.cos(th) * sp) * v,
        vy: (d[1] + Math.cos(ph) * sp) * v,
        vz: (d[2] + Math.sin(ph) * Math.sin(th) * sp) * v,
        life, max: life, s0: s, s1: s * (e.grow ?? 0.3), c, a: e.alpha ?? 1,
        rot: e.upright ? 0 : rand(6.28), vr: rand(-1, 1) * (e.spin ?? 0),
        cell: e.cell, add: e.add ?? 0, g: e.gravity ?? 0, drag: e.drag ?? 0, floor: e.floor ?? false, stretch: 1,
      });
    }
  }

  clear() {
    this.list = [];
  }

  update(dt: number) {
    for (const p of this.list) {
      p.life -= dt;
      p.vy -= p.g * dt;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vy *= k; p.vz *= k;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.rot += p.vr * dt;
      if (p.floor && p.y < 0.03) {
        p.y = 0.03;
        p.vy *= -0.3;
        p.vx *= 0.6; p.vz *= 0.6; p.vr *= 0.5;
      }
    }
    this.list = this.list.filter((p) => p.life > 0);
  }

  draw(r: Renderer) {
    for (const p of this.list) {
      const t = 1 - p.life / p.max;
      const fade = t < 0.1 ? t / 0.1 : t > 0.6 ? (1 - t) / 0.4 : 1;
      r.sprite(p.x, p.y, p.z, p.s0 + (p.s1 - p.s0) * t, p.c, p.a * fade, p.rot, p.cell, p.add, p.stretch);
    }
  }
}
