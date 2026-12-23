import { type Mat4, type Vec3, identity, rgb } from './math';
import type { MeshName } from './meshes';

/** mat4(16) rgb+emissive(4) taper,pattern,flash,outline(4) */
export const STRIDE = 24;

/** Pola permukaan prosedural; nomornya dipakai langsung di shader. */
export const PAT = { none: 0, asphalt: 1, tile: 2, soil: 3, brick: 4, wood: 5, hazard: 6, check: 7, stripes: 8, metal: 9, liquid: 10, awning: 11 } as const;

export interface PartOptions {
  /** Pancaran cahaya sendiri (0 = tidak menyala). */
  glow?: number;
  /** >0 melebar ke atas, <0 menyempit ke atas. */
  taper?: number;
  pat?: number;
  /** Tebal outline; 0 = tanpa outline. */
  line?: number;
}

export class InstanceList {
  data = new Float32Array(STRIDE * 64);
  count = 0;
  reserve(): number {
    if ((this.count + 1) * STRIDE > this.data.length) {
      const d = new Float32Array(this.data.length * 2);
      d.set(this.data);
      this.data = d;
    }
    return this.count++ * STRIDE;
  }
}

/**
 * "Pena" bergaya immediate-mode: gerakkan matriks, lalu gambar bagian demi bagian.
 * Karakter digambar ulang tiap frame sehingga animasinya cukup berupa rumus.
 */
export class Pen {
  m: Mat4 = identity();
  /** Kilat putih saat tertembak. */
  flash = 0;
  /** Ketebalan outline default untuk semua bagian. */
  line = 1;
  /** Campuran warna global, mis. membuat bos memerah. */
  tint: Vec3 | null = null;
  tintAmount = 0;
  private stack: Mat4[] = [];
  private depth = 0;

  constructor(private sink: (mesh: MeshName) => InstanceList) {}

  retarget(sink: (mesh: MeshName) => InstanceList) {
    this.sink = sink;
  }

  reset(m?: Mat4): this {
    if (m) this.m.set(m);
    else {
      this.m.fill(0);
      this.m[0] = this.m[5] = this.m[10] = this.m[15] = 1;
    }
    this.depth = 0;
    return this;
  }
  push(): this {
    (this.stack[this.depth] ??= new Float32Array(16)).set(this.m);
    this.depth++;
    return this;
  }
  pop(): this {
    this.m.set(this.stack[--this.depth]);
    return this;
  }
  /** Jalankan f lalu kembalikan matriks. */
  at(x: number, y: number, z: number, f: () => void): this {
    this.push().move(x, y, z);
    f();
    return this.pop();
  }
  move(x: number, y: number, z: number): this {
    const m = this.m;
    for (let r = 0; r < 3; r++) m[12 + r] += m[r] * x + m[4 + r] * y + m[8 + r] * z;
    return this;
  }
  size(s: number): this {
    for (let i = 0; i < 12; i++) this.m[i] *= s;
    return this;
  }
  private rot(a: number, i: number, j: number): this {
    const c = Math.cos(a), s = Math.sin(a), m = this.m;
    for (let r = 0; r < 3; r++) {
      const p = m[i + r], q = m[j + r];
      m[i + r] = p * c + q * s;
      m[j + r] = q * c - p * s;
    }
    return this;
  }
  rx(a: number) {
    return this.rot(a, 4, 8);
  }
  ry(a: number) {
    return this.rot(a, 8, 0);
  }
  rz(a: number) {
    return this.rot(a, 0, 4);
  }

  part(mesh: MeshName, color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, o?: PartOptions): this {
    const list = this.sink(mesh);
    const k = list.reserve();
    const d = list.data, m = this.m;
    for (let r = 0; r < 3; r++) {
      d[k + r] = m[r] * sx;
      d[k + 4 + r] = m[4 + r] * sy;
      d[k + 8 + r] = m[8 + r] * sz;
      d[k + 12 + r] = m[12 + r] + m[r] * x + m[4 + r] * y + m[8 + r] * z;
    }
    d[k + 3] = d[k + 7] = d[k + 11] = 0;
    d[k + 15] = 1;
    const c = rgb(color), t = this.tint, a = this.tintAmount;
    d[k + 16] = t ? c[0] + (t[0] - c[0]) * a : c[0];
    d[k + 17] = t ? c[1] + (t[1] - c[1]) * a : c[1];
    d[k + 18] = t ? c[2] + (t[2] - c[2]) * a : c[2];
    d[k + 19] = o?.glow ?? 0;
    d[k + 20] = o?.taper ?? 0;
    d[k + 21] = o?.pat ?? 0;
    d[k + 22] = this.flash;
    d[k + 23] = o?.line ?? this.line;
    return this;
  }

  /** Bagian yang diputar di tempatnya. */
  turned(mesh: MeshName, color: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy: number, sz: number, o?: PartOptions): this {
    this.push().move(x, y, z);
    if (ry) this.ry(ry);
    if (rx) this.rx(rx);
    if (rz) this.rz(rz);
    return this.part(mesh, color, 0, 0, 0, sx, sy, sz, o).pop();
  }

  /** Ruas tangan/kaki dari titik sekarang ke bawah sepanjang l, ujungnya bulat. */
  limb(color: number, l: number, r0: number, r1 = r0): this {
    this.part('cyl', color, 0, -l / 2, 0, r0 + r1, l, r0 + r1, { taper: (r0 - r1) / ((r0 + r1) / 2) });
    this.part('ball', color, 0, 0, 0, r0 * 2, r0 * 2, r0 * 2);
    return this.part('ball', color, 0, -l, 0, r1 * 2, r1 * 2, r1 * 2);
  }

  /** Batang lurus antara dua titik lokal (kabel, pipa, tali). */
  rod(color: number, a: Vec3, b: Vec3, r: number, o?: PartOptions): this {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const l = Math.hypot(dx, dy, dz);
    this.push().move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    this.ry(Math.atan2(dx, dz)).rx(Math.acos(dy / (l || 1)));
    return this.part('cyl8', color, 0, 0, 0, r * 2, l, r * 2, o).pop();
  }
}
