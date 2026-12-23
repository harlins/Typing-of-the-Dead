import type { Pen } from './pen';
import type { Quad, Renderer } from './renderer';

export interface SignStyle {
  bg?: string;
  fg?: string;
  sub?: string;
  border?: string;
}

/** Lembar tekstur papan nama yang dilukis dengan canvas 2D, satu per stage. */
export class SignSheet {
  private cv = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private n = 0;
  private cache = new Map<string, Quad['rect']>();
  readonly tex: WebGLTexture;

  constructor(private r: Renderer) {
    this.cv.width = 1024;
    this.cv.height = 2048;
    this.g = this.cv.getContext('2d')!;
    this.tex = r.gl.createTexture()!;
  }

  /** Sel 512×128 → rasio 4:1. */
  rect(text: string, s: SignStyle = {}): Quad['rect'] {
    const key = text + JSON.stringify(s);
    const hit = this.cache.get(key);
    if (hit) return hit;
    const i = this.n++ % 32;
    const x = (i % 2) * 512, y = Math.floor(i / 2) * 128;
    const g = this.g;
    g.fillStyle = s.bg ?? '#c8372d';
    g.fillRect(x, y, 512, 128);
    g.strokeStyle = s.border ?? 'rgba(255,255,255,.75)';
    g.lineWidth = 8;
    g.strokeRect(x + 10, y + 10, 492, 108);
    g.fillStyle = s.fg ?? '#fff6d8';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const fit = (t: string, size: number, cy: number) => {
      g.font = `${size}px "Lilita One", "Arial Black", sans-serif`;
      const w = g.measureText(t).width;
      if (w > 460) g.font = `${(size * 460) / w}px "Lilita One", "Arial Black", sans-serif`;
      g.fillText(t, x + 256, cy);
    };
    fit(text, s.sub ? 58 : 74, y + (s.sub ? 50 : 67));
    if (s.sub) fit(s.sub, 30, y + 95);
    const rect: Quad['rect'] = [(x + 2) / 1024, (y + 2) / 2048, (x + 510) / 1024, (y + 126) / 2048];
    this.cache.set(key, rect);
    return rect;
  }

  put(pen: Pen, x: number, y: number, z: number, w: number, text: string, style?: SignStyle, glow = 0.8, ry = 0) {
    pen.push().move(x, y, z);
    if (ry) pen.ry(ry);
    const m = new Float32Array(pen.m);
    pen.pop();
    for (let i = 0; i < 3; i++) {
      m[i] *= w;
      m[4 + i] *= w / 4;
    }
    this.r.staticQuads.push({ m, tex: this.tex, rect: this.rect(text, style), glow });
  }

  upload() {
    this.r.texture(this.cv, this.tex);
  }
  dispose() {
    this.r.gl.deleteTexture(this.tex);
  }
}
