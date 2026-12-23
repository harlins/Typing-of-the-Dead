/** Geometri dasar berukuran satuan (−0.5…0.5). Semua model game disusun dari ini. */
export interface MeshData {
  /** pos(3) normal(3) arah-outline(3) */
  verts: Float32Array;
  index: Uint16Array;
}

export const MESHES = ['box', 'rbox', 'sphere', 'ball', 'cyl', 'cyl8', 'cone', 'torus', 'ring', 'hemi', 'plane'] as const;
export type MeshName = (typeof MESHES)[number];

class Builder {
  v: number[] = [];
  i: number[] = [];
  get n() {
    return this.v.length / 6;
  }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number) {
    const l = Math.hypot(nx, ny, nz) || 1;
    this.v.push(x, y, z, nx / l, ny / l, nz / l);
  }
  /** Titik parametris (u,v) → kisi segitiga. */
  grid(nu: number, nv: number, f: (u: number, v: number) => number[]) {
    const o = this.n;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const p = f(i / nu, j / nv);
        this.vert(p[0], p[1], p[2], p[3], p[4], p[5]);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = o + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
        this.i.push(a, b, d, a, d, c);
      }
  }
  done(): MeshData {
    const n = this.n;
    // Pastikan winding searah normal, apa pun arah parametrisasinya.
    for (let k = 0; k < this.i.length; k += 3) {
      const [a, b, c] = [this.i[k] * 6, this.i[k + 1] * 6, this.i[k + 2] * 6];
      const v = this.v;
      const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
      const wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const d = nx * (v[a + 3] + v[b + 3] + v[c + 3]) + ny * (v[a + 4] + v[b + 4] + v[c + 4]) + nz * (v[a + 5] + v[b + 5] + v[c + 5]);
      if (d < 0) [this.i[k + 1], this.i[k + 2]] = [this.i[k + 2], this.i[k + 1]];
    }
    // Normal rata-rata per posisi: outline tidak sobek di sudut tajam.
    const acc = new Map<string, number[]>();
    const key = (k: number) => [0, 1, 2].map((c) => Math.round(this.v[k * 6 + c] * 1000)).join();
    for (let k = 0; k < n; k++) {
      const a = acc.get(key(k)) ?? [0, 0, 0];
      for (let c = 0; c < 3; c++) a[c] += this.v[k * 6 + 3 + c];
      acc.set(key(k), a);
    }
    const out = new Float32Array(n * 9);
    for (let k = 0; k < n; k++) {
      const a = acc.get(key(k))!;
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      for (let c = 0; c < 6; c++) out[k * 9 + c] = this.v[k * 6 + c];
      for (let c = 0; c < 3; c++) out[k * 9 + 6 + c] = a[c] / l;
    }
    return { verts: out, index: new Uint16Array(this.i) };
  }
}

const TAU = Math.PI * 2;
const FACES: [number[], number[], number[]][] = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];

function box() {
  const b = new Builder();
  for (const [n, u, v] of FACES)
    b.grid(1, 1, (s, t) => {
      const p = [0, 1, 2].map((c) => n[c] * 0.5 + u[c] * (s - 0.5) + v[c] * (t - 0.5));
      return [...p, ...n];
    });
  return b.done();
}

function roundedBox(r = 0.17, seg = 2) {
  const b = new Builder();
  const inner = 0.5 - r;
  // Titik bagi: sudut bulat di kedua ujung, datar di tengah.
  const cuts: number[] = [];
  for (let i = 0; i <= seg; i++) cuts.push(-0.5 + (r * i) / seg);
  const pts = [...cuts, ...cuts.map((c) => -c).reverse()];
  const m = pts.length - 1;
  for (const [n, u, v] of FACES)
    b.grid(m, m, (s, t) => {
      const a = pts[Math.round(s * m)], c = pts[Math.round(t * m)];
      const p = [0, 1, 2].map((k) => n[k] * 0.5 + u[k] * a + v[k] * c);
      const q = p.map((x) => Math.max(-inner, Math.min(inner, x)));
      const d = p.map((x, k) => x - q[k]);
      const l = Math.hypot(d[0], d[1], d[2]) || 1;
      return [...q.map((x, k) => x + (d[k] / l) * r), ...d];
    });
  return b.done();
}

function sphere(nu: number, nv: number, from = 0, to = 1, cap = false) {
  const b = new Builder();
  b.grid(nu, nv, (u, v) => {
    const a = u * TAU, p = (from + (to - from) * v) * Math.PI;
    const n = [Math.sin(p) * Math.cos(a), Math.cos(p), Math.sin(p) * Math.sin(a)];
    return [n[0] / 2, n[1] / 2, n[2] / 2, ...n];
  });
  if (cap) b.grid(nu, 1, (u, v) => [(Math.cos(u * TAU) * v) / 2, 0, (Math.sin(u * TAU) * v) / 2, 0, -1, 0]);
  return b.done();
}

function cylinder(n: number, top: number) {
  const b = new Builder();
  const slope = 0.5 - top;
  b.grid(n, 1, (u, v) => {
    const a = u * TAU, r = v === 0 ? 0.5 : top;
    return [Math.cos(a) * r, v - 0.5, Math.sin(a) * r, Math.cos(a), slope, Math.sin(a)];
  });
  b.grid(n, 1, (u, v) => [(Math.cos(u * TAU) * v) / 2, -0.5, (Math.sin(u * TAU) * v) / 2, 0, -1, 0]);
  if (top > 0.01) b.grid(n, 1, (u, v) => [Math.cos(u * TAU) * v * top, 0.5, Math.sin(u * TAU) * v * top, 0, 1, 0]);
  return b.done();
}

function torus(nu: number, nv: number, tube = 0.12) {
  const b = new Builder();
  const R = 0.5 - tube;
  b.grid(nu, nv, (u, v) => {
    const a = u * TAU, p = v * TAU;
    const n = [Math.cos(p) * Math.cos(a), Math.sin(p), Math.cos(p) * Math.sin(a)];
    return [R * Math.cos(a) + n[0] * tube, n[1] * tube, R * Math.sin(a) + n[2] * tube, ...n];
  });
  return b.done();
}

function plane() {
  const b = new Builder();
  b.grid(1, 1, (u, v) => [u - 0.5, 0, v - 0.5, 0, 1, 0]);
  return b.done();
}

export const buildMeshes = (): Record<MeshName, MeshData> => ({
  box: box(),
  rbox: roundedBox(),
  sphere: sphere(24, 16),
  ball: sphere(10, 7),
  cyl: cylinder(18, 0.5),
  cyl8: cylinder(8, 0.5),
  cone: cylinder(14, 0.001),
  torus: torus(20, 8),
  ring: torus(24, 6, 0.045),
  hemi: sphere(20, 8, 0, 0.5, true),
  plane: plane(),
});
