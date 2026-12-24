import { type Mat4, type Vec3, cross, invertRigid, lookAt, mul, norm, ortho, perspective } from './math';
import { MESHES, type MeshName, buildMeshes } from './meshes';
import { InstanceList, Pen, STRIDE } from './pen';
import * as S from './shaders';
import { paintSpriteAtlas } from './sprites';

export interface Atmosphere {
  sunDir: Vec3;
  sun: Vec3;
  ambSky: Vec3;
  ambGround: Vec3;
  rim: Vec3;
  fog: Vec3;
  /** kepadatan, tinggi kabut tanah, kekuatan kabut tanah */
  fogParams: Vec3;
  skyTop: Vec3;
  skyHorizon: Vec3;
  moonDir: Vec3;
  moonSize: number;
  moon: Vec3;
  stars: number;
  clouds: number;
  exposure: number;
}

export interface PointLight {
  pos: Vec3;
  color: Vec3;
  radius: number;
}

export interface Camera {
  eye: Vec3;
  target: Vec3;
  roll: number;
  fov: number;
}

export interface Post {
  hurt: number;
  white: number;
  fade: number;
  saturation: number;
}

/** Gambar datar bertekstur: papan nama, layar laptop. */
export interface Quad {
  m: Mat4;
  tex: WebGLTexture;
  rect: [number, number, number, number];
  glow: number;
}

interface Program {
  p: WebGLProgram;
  u: (name: string) => WebGLUniformLocation | null;
}
interface Range {
  mesh: MeshName;
  vao: WebGLVertexArrayObject;
  count: number;
  x: number;
  z: number;
  r: number;
  cast: boolean;
}
interface Target {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

const SHADOW = 2048;
const SHADOW_EXTENT = 21;
const CELL = 24;
const BLOOM_LEVELS = 5;
const SPRITE_STRIDE = 12;
export const FAR = 170;

const emptyLists = () => Object.fromEntries(MESHES.map((m) => [m, new InstanceList()])) as Record<MeshName, InstanceList>;

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  /** Bagian dinamis yang menjatuhkan bayangan (karakter, properti bergerak). */
  readonly pen: Pen;
  /** Bagian dinamis tanpa bayangan (laptop first-person). */
  readonly penFx: Pen;
  /** Dekorasi stage; panggil beginStatic → gambar → endStatic. */
  readonly penStatic: Pen;
  readonly penStaticNoShadow: Pen;

  quads: Quad[] = [];
  staticQuads: Quad[] = [];
  vp: Mat4 = new Float32Array(16);
  view: Mat4 = new Float32Array(16);
  width = 1;
  height = 1;
  /** Skala resolusi internal; diturunkan otomatis kalau perangkat kewalahan. */
  quality = 1;

  private meshes = {} as Record<MeshName, { vb: WebGLBuffer; ib: WebGLBuffer; n: number }>;
  private dyn = emptyLists();
  private fx = emptyLists();
  private stat = emptyLists();
  private statNo = emptyLists();
  private dynVao = {} as Record<MeshName, { vao: WebGLVertexArrayObject; buf: WebGLBuffer }>;
  private fxVao = {} as Record<MeshName, { vao: WebGLVertexArrayObject; buf: WebGLBuffer }>;
  private ranges: Range[] = [];
  private statBufs: WebGLBuffer[] = [];
  private prog: Record<'main' | 'line' | 'shadow' | 'sky' | 'sprite' | 'quad' | 'down' | 'up' | 'post', Program>;
  private shadowTex: WebGLTexture;
  private shadowFb: WebGLFramebuffer;
  private hdr: boolean;
  private msaaFb: WebGLFramebuffer | null = null;
  private msaaRb: WebGLRenderbuffer[] = [];
  private scene: Target | null = null;
  private bloom: Target[] = [];
  private emptyVao: WebGLVertexArrayObject;
  private spriteVao: WebGLVertexArrayObject;
  private spriteBuf: WebGLBuffer;
  private spriteTex: WebGLTexture;
  private spriteData = new Float32Array(SPRITE_STRIDE * 1500);
  private spriteCount = 0;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 tidak tersedia');
    this.gl = gl;
    this.hdr = !!gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');

    this.prog = {
      main: this.program(S.mainVS, S.mainFS),
      line: this.program(S.lineVS, S.lineFS),
      shadow: this.program(S.shadowVS, S.shadowFS),
      sky: this.program(S.fullVS, S.skyFS),
      sprite: this.program(S.spriteVS, S.spriteFS),
      quad: this.program(S.quadVS, S.quadFS),
      down: this.program(S.fullVS, S.downFS),
      up: this.program(S.fullVS, S.upFS),
      post: this.program(S.fullVS, S.postFS),
    };

    const data = buildMeshes();
    for (const name of MESHES) {
      const vb = gl.createBuffer()!, ib = gl.createBuffer()!;
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      gl.bufferData(gl.ARRAY_BUFFER, data[name].verts, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data[name].index, gl.STATIC_DRAW);
      this.meshes[name] = { vb, ib, n: data[name].index.length };
      for (const set of [this.dynVao, this.fxVao]) {
        const buf = gl.createBuffer()!;
        set[name] = { vao: this.vao(name, buf, 0), buf };
      }
    }

    this.shadowTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW, SHADOW, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    this.texParams(gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    this.shadowFb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);

    this.emptyVao = gl.createVertexArray()!;
    this.spriteVao = gl.createVertexArray()!;
    this.spriteBuf = gl.createBuffer()!;
    gl.bindVertexArray(this.spriteVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuf);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, SPRITE_STRIDE * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    this.spriteTex = this.texture(paintSpriteAtlas());

    this.pen = new Pen((m) => this.dyn[m]);
    this.penFx = new Pen((m) => this.fx[m]);
    this.penStatic = new Pen((m) => this.stat[m]);
    this.penStaticNoShadow = new Pen((m) => this.statNo[m]);
  }

  // ---------------------------------------------------------------- sumber daya

  private program(vs: string, fs: string): Program {
    const gl = this.gl;
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`Shader: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`Program: ${gl.getProgramInfoLog(p)}`);
    const loc = new Map<string, WebGLUniformLocation | null>();
    return {
      p,
      u: (n) => {
        if (!loc.has(n)) loc.set(n, gl.getUniformLocation(p, n));
        return loc.get(n)!;
      },
    };
  }

  private texParams(filter: number) {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  texture(src: HTMLCanvasElement, into?: WebGLTexture): WebGLTexture {
    const gl = this.gl;
    const t = into ?? gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    this.texParams(gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }

  private vao(mesh: MeshName, buf: WebGLBuffer, offset: number): WebGLVertexArrayObject {
    const gl = this.gl, g = this.meshes[mesh];
    const v = gl.createVertexArray()!;
    gl.bindVertexArray(v);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.vb);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.ib);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    for (let i = 0; i < 6; i++) {
      gl.enableVertexAttribArray(3 + i);
      gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, STRIDE * 4, offset + i * 16);
      gl.vertexAttribDivisor(3 + i, 1);
    }
    gl.bindVertexArray(null);
    return v;
  }

  beginStatic() {
    const gl = this.gl;
    for (const r of this.ranges) gl.deleteVertexArray(r.vao);
    for (const b of this.statBufs) gl.deleteBuffer(b);
    this.ranges = [];
    this.statBufs = [];
    this.staticQuads = [];
    for (const m of MESHES) this.stat[m].count = this.statNo[m].count = 0;
    this.penStatic.reset();
    this.penStaticNoShadow.reset();
  }

  /** Kelompokkan instance per petak supaya yang di luar pandangan tidak digambar. */
  endStatic() {
    const gl = this.gl;
    for (const [lists, cast] of [[this.stat, true], [this.statNo, false]] as const)
      for (const mesh of MESHES) {
        const l = lists[mesh];
        if (l.count === 0) continue;
        const cells = new Map<string, number[]>();
        for (let i = 0; i < l.count; i++) {
          const k = i * STRIDE;
          const key = `${Math.floor(l.data[k + 12] / CELL)},${Math.floor(l.data[k + 14] / CELL)}`;
          (cells.get(key) ?? cells.set(key, []).get(key)!).push(i);
        }
        const out = new Float32Array(l.count * STRIDE);
        const buf = gl.createBuffer()!;
        let at = 0;
        const pending: [number, number, number[]][] = [];
        for (const ids of cells.values()) {
          pending.push([at, ids.length, ids]);
          for (const i of ids) out.set(l.data.subarray(i * STRIDE, (i + 1) * STRIDE), at++ * STRIDE);
        }
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, out, gl.STATIC_DRAW);
        this.statBufs.push(buf);
        for (const [start, count, ids] of pending) {
          let x = 0, z = 0;
          for (const i of ids) {
            x += l.data[i * STRIDE + 12] / count;
            z += l.data[i * STRIDE + 14] / count;
          }
          let r = 0;
          for (const i of ids) {
            const k = i * STRIDE, d = l.data;
            const ext = Math.hypot(d[k], d[k + 2]) + Math.hypot(d[k + 4], d[k + 6]) + Math.hypot(d[k + 8], d[k + 10]);
            r = Math.max(r, Math.hypot(d[k + 12] - x, d[k + 14] - z) + ext / 2);
          }
          this.ranges.push({ mesh, vao: this.vao(mesh, buf, start * STRIDE * 4), count, x, z, r, cast });
        }
      }
  }

  private target(w: number, h: number): Target {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (this.hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.texParams(gl.LINEAR);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { fb, tex, w, h };
  }

  resize(cssW: number, cssH: number) {
    const s = Math.min(window.devicePixelRatio || 1, 1.5) * this.quality;
    const w = Math.max(2, Math.round(cssW * s)), h = Math.max(2, Math.round(cssH * s));
    if (w === this.width && h === this.height && this.scene) return;
    const gl = this.gl;
    this.width = this.canvas.width = w;
    this.height = this.canvas.height = h;
    for (const t of [this.scene, ...this.bloom])
      if (t) {
        gl.deleteTexture(t.tex);
        gl.deleteFramebuffer(t.fb);
      }
    for (const r of this.msaaRb) gl.deleteRenderbuffer(r);
    if (this.msaaFb) gl.deleteFramebuffer(this.msaaFb);

    this.scene = this.target(w, h);
    this.bloom = [];
    for (let i = 1; i <= BLOOM_LEVELS; i++) this.bloom.push(this.target(Math.max(2, w >> i), Math.max(2, h >> i)));

    const color = this.hdr ? gl.RGBA16F : gl.RGBA8;
    const samples = Math.min(4, (gl.getInternalformatParameter(gl.RENDERBUFFER, color, gl.SAMPLES) as Int32Array)[0] ?? 0);
    this.msaaFb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.msaaFb);
    this.msaaRb = ([[color, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]] as const).map(([fmt, att]) => {
      const rb = gl.createRenderbuffer()!;
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, att, gl.RENDERBUFFER, rb);
      return rb;
    });
  }

  // ---------------------------------------------------------------- per frame

  sprite(x: number, y: number, z: number, size: number, c: Vec3, alpha: number, rot: number, cell: number, additive: number, stretch = 1) {
    const k = this.spriteCount * SPRITE_STRIDE;
    if (k + SPRITE_STRIDE > this.spriteData.length) return;
    const d = this.spriteData;
    d[k] = x; d[k + 1] = y; d[k + 2] = z; d[k + 3] = size;
    d[k + 4] = c[0]; d[k + 5] = c[1]; d[k + 6] = c[2]; d[k + 7] = alpha;
    d[k + 8] = rot; d[k + 9] = cell; d[k + 10] = additive; d[k + 11] = stretch;
    this.spriteCount++;
  }

  beginFrame() {
    for (const m of MESHES) this.dyn[m].count = this.fx[m].count = 0;
    this.quads = [];
    this.spriteCount = 0;
    for (const p of [this.pen, this.penFx]) {
      p.reset();
      p.flash = 0;
      p.line = 1;
      p.tint = null;
    }
  }

  setCamera(cam: Camera) {
    const f = norm([cam.target[0] - cam.eye[0], cam.target[1] - cam.eye[1], cam.target[2] - cam.eye[2]]);
    const side = norm(cross(f, [0, 1, 0]));
    const up = cross(side, f);
    const c = Math.cos(cam.roll), s = Math.sin(cam.roll);
    this.view = lookAt(cam.eye, cam.target, [up[0] * c + side[0] * s, up[1] * c + side[1] * s, up[2] * c + side[2] * s]);
    mul(perspective(cam.fov, this.width / this.height, 0.08, FAR), this.view, this.vp);
  }

  /** Posisi dunia → fraksi layar [0..1]; w ≤ 0 berarti di belakang kamera. */
  project(p: Vec3): { x: number; y: number; w: number } {
    const m = this.vp;
    const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    return {
      x: ((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w) * 0.5 + 0.5,
      y: 0.5 - ((m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w) * 0.5,
      w,
    };
  }

  render(cam: Camera, a: Atmosphere, lights: readonly PointLight[], post: Post, time: number) {
    const gl = this.gl;
    this.setCamera(cam);
    const inv = invertRigid(this.view);
    const fwd: Vec3 = [-inv[8], -inv[9], -inv[10]];
    const tanY = Math.tan(cam.fov / 2), tanX = tanY * (this.width / this.height);

    for (const [lists, set] of [[this.dyn, this.dynVao], [this.fx, this.fxVao]] as const)
      for (const m of MESHES)
        if (lists[m].count > 0) {
          gl.bindBuffer(gl.ARRAY_BUFFER, set[m].buf);
          gl.bufferData(gl.ARRAY_BUFFER, lists[m].data.subarray(0, lists[m].count * STRIDE), gl.DYNAMIC_DRAW);
        }

    // Bayangan mengikuti area di depan kamera, dikunci ke texel supaya tidak berkedip.
    const fl = Math.hypot(fwd[0], fwd[2]) || 1;
    const cx = cam.eye[0] + (fwd[0] / fl) * SHADOW_EXTENT * 0.72, cz = cam.eye[2] + (fwd[2] / fl) * SHADOW_EXTENT * 0.72;
    const sv = lookAt([a.sunDir[0], a.sunDir[1], a.sunDir[2]], [0, 0, 0]);
    const texel = (2 * SHADOW_EXTENT) / SHADOW;
    const snap = (r: number) => Math.round((sv[r] * cx + sv[8 + r] * cz) / texel) * texel;
    const [sx, sy] = [snap(0), snap(1)];
    const sd = sv[2] * cx + sv[10] * cz;
    const sunVP = mul(ortho(sx - SHADOW_EXTENT, sx + SHADOW_EXTENT, sy - SHADOW_EXTENT, sy + SHADOW_EXTENT, -sd - 45, -sd + 45), sv);

    const drawDyn = (lists: Record<MeshName, InstanceList>, set: typeof this.dynVao) => {
      for (const m of MESHES)
        if (lists[m].count > 0) {
          gl.bindVertexArray(set[m].vao);
          gl.drawElementsInstanced(gl.TRIANGLES, this.meshes[m].n, gl.UNSIGNED_SHORT, 0, lists[m].count);
        }
    };
    const drawRange = (r: Range) => {
      gl.bindVertexArray(r.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, this.meshes[r.mesh].n, gl.UNSIGNED_SHORT, 0, r.count);
    };

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFb);
    gl.viewport(0, 0, SHADOW, SHADOW);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog.shadow.p);
    gl.uniformMatrix4fv(this.prog.shadow.u('uVP'), false, sunVP);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2, 3);
    for (const r of this.ranges) if (r.cast && Math.hypot(r.x - cx, r.z - cz) < SHADOW_EXTENT * 1.6 + r.r) drawRange(r);
    drawDyn(this.dyn, this.dynVao);
    gl.disable(gl.POLYGON_OFFSET_FILL);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.msaaFb);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(a.fog[0], a.fog[1], a.fog[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const fl2 = Math.hypot(fwd[0], fwd[2]) || 1;
    const fx = fwd[0] / fl2, fz = fwd[2] / fl2;
    const visible = this.ranges.filter((r) => {
      const dx = r.x - cam.eye[0], dz = r.z - cam.eye[2];
      const depth = dx * fx + dz * fz, lat = Math.abs(dx * fz - dz * fx);
      return depth > -r.r && depth < FAR + r.r && lat < Math.max(depth, 0) * tanX * 1.15 + r.r * 1.5;
    });

    const fog = (p: Program) => {
      gl.uniform3fv(p.u('uFogCol'), a.fog);
      gl.uniform4f(p.u('uFog'), a.fogParams[0], a.fogParams[1], a.fogParams[2], 0);
      gl.uniform3fv(p.u('uEye'), cam.eye);
      gl.uniformMatrix4fv(p.u('uVP'), false, this.vp);
    };

    // Lampu terdekat dengan titik di depan kamera.
    const near = lights.length > 10
      ? [...lights].sort((p, q) => Math.hypot(p.pos[0] - cx, p.pos[2] - cz) - Math.hypot(q.pos[0] - cx, q.pos[2] - cz)).slice(0, 10)
      : lights;
    const lp = new Float32Array(40), lc = new Float32Array(30);
    near.forEach((l, i) => {
      lp.set([...l.pos, l.radius], i * 4);
      lc.set(l.color, i * 3);
    });

    const M = this.prog.main;
    gl.useProgram(M.p);
    fog(M);
    gl.uniformMatrix4fv(M.u('uSunVP'), false, sunVP);
    gl.uniform3fv(M.u('uSunDir'), norm(a.sunDir));
    gl.uniform3fv(M.u('uSunCol'), a.sun);
    gl.uniform3fv(M.u('uAmbSky'), a.ambSky);
    gl.uniform3fv(M.u('uAmbGround'), a.ambGround);
    gl.uniform3fv(M.u('uRim'), a.rim);
    gl.uniform4fv(M.u('uLP'), lp);
    gl.uniform3fv(M.u('uLC'), lc);
    gl.uniform1i(M.u('uLN'), near.length);
    gl.uniform1f(M.u('uTime'), time);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.uniform1i(M.u('uShadow'), 0);
    drawDyn(this.fx, this.fxVao);
    drawDyn(this.dyn, this.dynVao);
    for (const r of visible) drawRange(r);

    const L = this.prog.line;
    gl.useProgram(L.p);
    fog(L);
    gl.cullFace(gl.FRONT);
    drawDyn(this.fx, this.fxVao);
    drawDyn(this.dyn, this.dynVao);
    for (const r of visible) drawRange(r);
    gl.cullFace(gl.BACK);

    const K = this.prog.sky;
    gl.useProgram(K.p);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.bindVertexArray(this.emptyVao);
    gl.uniformMatrix4fv(K.u('uCam'), false, inv);
    gl.uniform2f(K.u('uTan'), tanX, tanY);
    gl.uniform3fv(K.u('uTop'), a.skyTop);
    gl.uniform3fv(K.u('uHor'), a.skyHorizon);
    gl.uniform3fv(K.u('uFogCol'), a.fog);
    gl.uniform4f(K.u('uMoon'), ...norm(a.moonDir), a.moonSize);
    gl.uniform3fv(K.u('uMoonCol'), a.moon);
    gl.uniform1f(K.u('uStars'), a.stars);
    gl.uniform1f(K.u('uCloud'), a.clouds);
    gl.uniform1f(K.u('uTime'), time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthFunc(gl.LESS);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const Q = this.prog.quad;
    gl.useProgram(Q.p);
    fog(Q);
    gl.uniform1i(Q.u('uTex'), 0);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -1);
    for (const list of [this.staticQuads, this.quads])
      for (const q of list) {
        const dx = q.m[12] - cam.eye[0], dz = q.m[14] - cam.eye[2];
        if (Math.hypot(dx, dz) > 90 || dx * fx + dz * fz < -6) continue;
        gl.bindTexture(gl.TEXTURE_2D, q.tex);
        gl.uniformMatrix4fv(Q.u('uM'), false, q.m);
        gl.uniform4fv(Q.u('uRect'), q.rect);
        gl.uniform1f(Q.u('uGlow'), q.glow);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    gl.disable(gl.POLYGON_OFFSET_FILL);

    if (this.spriteCount > 0) {
      const P = this.prog.sprite;
      gl.useProgram(P.p);
      fog(P);
      gl.uniform3f(P.u('uRight'), inv[0], inv[1], inv[2]);
      gl.uniform3f(P.u('uUp'), inv[4], inv[5], inv[6]);
      gl.uniform1i(P.u('uTex'), 0);
      gl.bindTexture(gl.TEXTURE_2D, this.spriteTex);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this.spriteData.subarray(0, this.spriteCount * SPRITE_STRIDE), gl.DYNAMIC_DRAW);
      gl.bindVertexArray(this.spriteVao);
      gl.disable(gl.CULL_FACE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.spriteCount);
      gl.enable(gl.CULL_FACE);
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaaFb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.scene!.fb);
    gl.blitFramebuffer(0, 0, this.width, this.height, 0, 0, this.width, this.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.emptyVao);
    const pass = (p: Program, src: Target, dst: Target | null) => {
      gl.useProgram(p.p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst?.fb ?? null);
      gl.viewport(0, 0, dst?.w ?? this.width, dst?.h ?? this.height);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(p.u('uTex'), 0);
      gl.uniform2f(p.u('uPx'), 1 / src.w, 1 / src.h);
    };
    let src = this.scene!;
    this.bloom.forEach((b, i) => {
      pass(this.prog.down, src, b);
      gl.uniform1f(this.prog.down.u('uFirst'), i === 0 ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      src = b;
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = this.bloom.length - 1; i > 0; i--) {
      pass(this.prog.up, this.bloom[i], this.bloom[i - 1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);

    const F = this.prog.post;
    pass(F, this.scene!, null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bloom[0].tex);
    gl.uniform1i(F.u('uBloom'), 1);
    gl.uniform1f(F.u('uHurt'), post.hurt);
    gl.uniform1f(F.u('uWhite'), post.white);
    gl.uniform1f(F.u('uFade'), post.fade);
    gl.uniform1f(F.u('uSat'), post.saturation);
    gl.uniform1f(F.u('uExp'), a.exposure);
    gl.uniform1f(F.u('uTime'), time % 10);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
  }
}
