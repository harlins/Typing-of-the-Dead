import { clamp } from '../engine/math';

export interface Along {
  x: number;
  z: number;
  dx: number;
  dz: number;
}

/** Rel kamera: garis patah sejajar sumbu, dengan koridor selebar 2·half. */
export class RailPath {
  readonly segs: { x: number; z: number; dx: number; dz: number; len: number; from: number }[] = [];
  readonly length: number;

  constructor(points: [number, number][], readonly half: number) {
    let s = 0;
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1], [a, b] = points[i];
      const len = Math.hypot(a - x, b - z);
      this.segs.push({ x, z, dx: (a - x) / len, dz: (b - z) / len, len, from: s });
      s += len;
    }
    this.length = s;
  }

  at(s: number): Along {
    const g = this.segs.findLast((q) => s >= q.from) ?? this.segs[0];
    const k = Math.min(s - g.from, g.len);
    return { x: g.x + g.dx * k, z: g.z + g.dz * k, dx: g.dx, dz: g.dz };
  }

  /** Posisi kamera: sudut tikungan dibulatkan. */
  smoothAt(s: number, r = 3): Along {
    const a = this.at(clamp(s - r, 0, this.length)), b = this.at(clamp(s + r, 0, this.length)), c = this.at(clamp(s, 0, this.length));
    if (a.dx === b.dx && a.dz === b.dz) return c;
    return { ...c, x: (a.x + b.x + c.x * 2) / 4, z: (a.z + b.z + c.z * 2) / 4 };
  }

  /** Apakah titik berada di dalam jalan (ditambah margin)? */
  inside(x: number, z: number, margin = 0): boolean {
    const h = this.half + margin;
    return this.segs.some((g) => {
      const rx = x - g.x, rz = z - g.z;
      const along = rx * g.dx + rz * g.dz, side = Math.abs(rx * -g.dz + rz * g.dx);
      return side < h && along > -h && along < g.len + h;
    });
  }
}
