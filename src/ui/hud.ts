import type { Target } from '../game/entities';
import { type TypingEngine, TypingEngine as Engine, toKeys } from '../game/typing';
import type { Renderer } from '../engine/renderer';
import type { Vec3 } from '../engine/math';

/** Buat elemen; anak berupa string selalu jadi teks, tidak pernah HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
}

export interface MenuItem<T> {
  word: string;
  value: T;
  hint?: string;
  /** Dipilih saat menekan Enter. */
  primary?: boolean;
  disabled?: boolean;
}

interface Tag {
  root: HTMLElement;
  letters: HTMLElement[];
  label: string;
  progress: number;
  h: number;
}

export class Hud {
  readonly root: HTMLElement;
  private tags = new Map<Target, Tag>();
  private tagLayer = el('div', 'tags');
  private popLayer = el('div', 'pops');
  private bar = el('div', 'hud');
  private name = el('span', 'who');
  private hpFill = el('i', 'fill');
  private hpGhost = el('i', 'ghost');
  private hpNum = el('b');
  private life = el('div', 'life');
  private score = el('div', 'score');
  private combo = el('div', 'combo');
  private stage = el('div', 'stage');
  private bossBox = el('div', 'bossbar');
  private bossName = el('strong');
  private bossPips = el('div', 'pips');
  private tip = el('div', 'tip');
  private banner = el('div', 'banner');
  private dialog = el('div', 'dialog');
  private screen = el('div', 'screen');
  private tipTimer = 0;
  private menu: { engine: TypingEngine<{ keys: string }>; items: { keys: string; el: HTMLElement; pick: () => void }[]; enter: (() => void) | null } | null = null;
  private advance: (() => void) | null = null;
  private skip: (() => void) | null = null;
  private touch = matchMedia('(pointer: coarse)').matches;
  /** Dipanggil tiap tombol menu ditekan (untuk suara). */
  onMenuKey: (ok: boolean) => void = () => {};
  onLetter: (c: string) => void = () => {};
  onBackspace: () => void = () => {};
  onPause: () => void = () => {};

  constructor(root: HTMLElement) {
    this.root = root;
    const track = el('div', 'track', this.hpGhost, this.hpFill);
    this.life.append(el('div', 'lifehead', this.name, this.hpNum), track);
    const stop = el('button', 'pause', 'Jeda');
    stop.type = 'button';
    stop.addEventListener('click', () => {
      stop.blur();
      this.onPause();
    });
    this.bar.append(el('div', 'left', this.life, this.score), el('div', 'right', this.stage, stop, this.combo));
    this.bossBox.append(this.bossName, this.bossPips);
    this.tip.setAttribute('role', 'status');
    root.append(this.tagLayer, this.popLayer, this.bar, this.bossBox, this.tip, this.banner, this.dialog, this.screen);
    this.show(false);
    if (this.touch) this.touchKeys();
  }

  private touchKeys() {
    const pad = el('div', 'keys');
    const keys: { b: HTMLElement; press: () => void }[] = [];
    for (const r of ['QWERTYUIOP', 'ASDFGHJKL>', 'ZXCVBNM<']) {
      const line = el('div');
      for (const c of r) {
        const b = el('button', c === '>' ? 'enter' : '', c === '<' ? '⌫' : c === '>' ? '↵' : c);
        b.type = 'button';
        if (c === '<') b.setAttribute('aria-label', 'Hapus');
        if (c === '>') b.setAttribute('aria-label', 'Enter');
        keys.push({ b, press: () => (c === '<' ? this.onBackspace() : c === '>' ? this.key('Enter') : this.onLetter(c)) });
        line.append(b);
      }
      pad.append(line);
    }
    // Sentuhan di sela tombol dianggap mengenai tombol terdekat.
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const far = (b: HTMLElement) => {
        const q = b.getBoundingClientRect();
        return Math.hypot(Math.max(q.left - e.clientX, 0, e.clientX - q.right), Math.max(q.top - e.clientY, 0, e.clientY - q.bottom));
      };
      const near = keys.map((k) => ({ k, d: far(k.b) })).reduce((a, b) => (b.d < a.d ? b : a));
      if (near.d < 16) near.k.press();
    });
    this.root.append(pad);
    document.body.classList.add('touch');
    this.askUpright();
  }

  /** Ponsel mendatar terlalu pendek untuk gambar dan papan ketik sekaligus. Tablet tidak terpengaruh. */
  private askUpright() {
    const o = screen.orientation;
    if (!o || Math.min(screen.width, screen.height) >= 540) return;
    const stay = el('button', '', 'Tetap mendatar');
    stay.type = 'button';
    const box = el('div', 'upright', el('i'), el('h2', '', 'Putar ponselmu'), el('p', '', 'Game ini lebih nyaman dimainkan dengan ponsel tegak.'), stay);
    box.setAttribute('role', 'alertdialog');
    let accepted = false;
    const check = () => {
      box.hidden = accepted || !o.type.startsWith('landscape');
      if (!box.hidden) this.onPause();
    };
    stay.addEventListener('click', () => {
      accepted = true;
      check();
    });
    o.addEventListener('change', check);
    this.root.append(box);
    box.hidden = !o.type.startsWith('landscape');
  }

  show(on: boolean) {
    this.bar.hidden = !on;
    if (!on) this.boss(null);
  }

  update(s: { player: string; hp: number; score: number; combo: number; mult: number; stage: string }) {
    this.name.textContent = s.player;
    this.hpNum.textContent = String(Math.ceil(s.hp));
    this.hpFill.style.width = this.hpGhost.style.width = `${s.hp}%`;
    this.life.dataset.level = s.hp > 55 ? 'ok' : s.hp > 25 ? 'warn' : 'low';
    this.score.textContent = Math.round(s.score).toLocaleString('id-ID');
    this.stage.textContent = s.stage;
    this.combo.hidden = s.combo < 5;
    this.combo.replaceChildren(el('b', '', `×${s.mult}`), `${s.combo} huruf beruntun`);
  }

  boss(b: { name: string; hp: number; max: number } | null) {
    this.bossBox.hidden = !b;
    if (!b) return;
    this.bossName.textContent = b.name;
    if (this.bossPips.childElementCount !== b.max) this.bossPips.replaceChildren(...Array.from({ length: b.max }, () => el('i')));
    [...this.bossPips.children].forEach((p, i) => p.classList.toggle('off', i >= b.hp));
    this.bossBox.setAttribute('aria-label', `${b.name}: ${b.hp} dari ${b.max} nyawa`);
  }

  // ---------------------------------------------------------------- label kata

  labels(targets: readonly Target[], typing: TypingEngine<Target>, r: Renderer, at: (t: Target) => Vec3) {
    // Tinggi kanvas, bukan layar: di ponsel kanvas berhenti di balik papan ketik.
    const W = this.root.clientWidth, H = r.canvas.clientHeight;
    const live = targets.filter((t) => t.typeable);
    for (const [t, tag] of this.tags)
      if (!live.includes(t)) {
        tag.root.remove();
        this.tags.delete(t);
      }
    // Batas atas label. Di layar sempit HUD memenuhi lebar layar, jadi kata harus mulai di bawahnya.
    const roof = W > 720 ? 78 : Math.max(this.bar.offsetHeight, this.bossBox.hidden ? 0 : this.bossBox.offsetTop + this.bossBox.offsetHeight) + 4;
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    // Yang paling mendesak dapat posisi terbaik; sisanya naik kalau bertumpuk.
    const order = live
      .map((t) => ({ t, threat: t.threat(), p: r.project(at(t)) }))
      .sort((a, b) => b.threat - a.threat || a.p.w - b.p.w);
    order.forEach(({ t, threat, p }, i) => {
      let tag = this.tags.get(t);
      if (!tag || tag.label !== t.label) {
        tag?.root.remove();
        const letters: HTMLElement[] = [];
        const word = el('div', 'word');
        for (const c of t.label) {
          const s = el('span', c === ' ' ? 'gap' : '', c);
          if (c !== ' ') letters.push(s);
          word.append(s);
        }
        tag = { root: el('div', `tag ${t.style}`, word), letters, label: t.label, progress: 0, h: 0 };
        this.tagLayer.append(tag.root);
        tag.h = tag.root.offsetHeight;
        this.tags.set(t, tag);
      }
      const prog = typing.progressOf(t);
      if (prog !== tag.progress) {
        tag.letters.forEach((s, k) => s.classList.toggle('hit', k < prog));
        const cls = prog > tag.progress ? 'bump' : prog === 0 ? 'lost' : '';
        tag.root.classList.remove('bump', 'lost');
        if (cls) {
          void tag.root.offsetWidth; // mulai ulang animasi
          tag.root.classList.add(cls);
        }
        tag.progress = prog;
      }
      tag.root.classList.toggle('locked', typing.locked === t);
      tag.root.classList.toggle('dim', typing.candidates.length > 0 && prog === 0 && t.style !== 'missile');
      tag.root.classList.toggle('danger', threat > 0.72);
      const visible = p.w > 0.2;
      tag.root.hidden = !visible;
      if (!visible) return;
      const s = Math.min(1.25, Math.max(0.78, 1.45 - p.w * 0.045)) * (typing.locked === t ? 1.12 : 1);
      const w = (tag.root.offsetWidth || 60) * s, h = (tag.root.offsetHeight || 30) * s;
      const x = Math.min(W - w / 2 - 8, Math.max(w / 2 + 8, p.x * W));
      let y = Math.min(H * 0.7, Math.max(h + roof, p.y * H));
      for (let k = 0; k < 8; k++) {
        const hit = placed.find((q) => Math.abs(q.x - x) < (q.w + w) / 2 + 4 && y > q.y - q.h - 4 && y - h < q.y + 4);
        if (!hit) break;
        y = hit.y - hit.h - 5;
      }
      // Kalau mentok atas, taruh di bawah semua yang menghalangi.
      if (y < h + (W > 720 ? 8 : roof - 1)) y = Math.max(...placed.filter((q) => Math.abs(q.x - x) < (q.w + w) / 2 + 4).map((q) => q.y)) + h + 5;
      placed.push({ x, y, w, h });
      tag.root.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%) scale(${s})`;
      tag.root.style.zIndex = String((t.style === 'missile' ? 200 : 100) - i);
    });
  }

  clearLabels() {
    this.tagLayer.replaceChildren();
    this.tags.clear();
  }

  pop(text: string, p: { x: number; y: number; w: number }, cls = '') {
    if (p.w <= 0) return;
    const e = el('div', `pop ${cls}`, text);
    e.style.left = `${Math.min(92, Math.max(8, p.x * 100))}%`;
    e.style.top = `${Math.min(80, Math.max(12, p.y * 100))}%`;
    e.addEventListener('animationend', () => e.remove());
    this.popLayer.append(e);
  }

  toast(text: string, ms = 4500) {
    this.tip.textContent = text;
    this.tip.classList.add('on');
    clearTimeout(this.tipTimer);
    this.tipTimer = window.setTimeout(() => this.tip.classList.remove('on'), ms);
  }

  title(big: string, small: string, cls = '') {
    this.banner.className = `banner on ${cls}`;
    this.banner.replaceChildren(el('p', '', small), el('h2', '', big));
  }
  hideTitle() {
    this.banner.className = 'banner';
  }

  // ---------------------------------------------------------------- dialog

  /** Layar sentuh tidak punya Enter/Esc, jadi dialog diberi tombol sendiri. */
  private dialogButtons(): HTMLElement {
    const make = (text: string, cls: string, act: () => void) => {
      const b = el('button', cls, text);
      b.type = 'button';
      b.addEventListener('click', (e) => {
        e.stopPropagation(); // kotak dialognya sendiri juga bisa diketuk
        act();
      });
      return b;
    };
    return el('div', 'acts', make('Lewati', '', () => this.skip?.()), make('Lanjut', 'next', () => this.advance?.()));
  }

  /** Tampilkan satu baris dialog; selesai saat pemain melanjutkan. true = lewati semua. */
  say(name: string, portrait: string, text: string, signal: AbortSignal, onChar: () => void): Promise<boolean> {
    return new Promise((resolve, reject) => {
      const img = el('img');
      img.src = portrait;
      img.alt = '';
      const body = el('p');
      this.dialog.replaceChildren(img, el('div', '', el('strong', '', name), body, this.touch ? this.dialogButtons() : el('small', '', 'Enter lanjut · Esc lewati')));
      this.dialog.classList.add('on');
      let n = 0;
      const timer = setInterval(() => {
        n = Math.min(text.length, n + 1);
        body.textContent = text.slice(0, n);
        if (n % 3 === 0 && n < text.length) onChar();
      }, 22);
      const end = () => {
        clearInterval(timer);
        this.advance = this.skip = null;
        this.dialog.classList.remove('on');
        this.dialog.onclick = null;
      };
      this.advance = () => {
        if (n < text.length) n = text.length - 1;
        else {
          end();
          resolve(false);
        }
      };
      this.skip = () => {
        end();
        resolve(true);
      };
      this.dialog.onclick = () => this.advance?.();
      signal.addEventListener('abort', () => {
        end();
        reject(signal.reason);
      }, { once: true });
    });
  }

  // ---------------------------------------------------------------- layar penuh & menu ketik

  get menuOpen() {
    return this.menu !== null;
  }

  /** Bangun tombol-tombol yang dipilih dengan mengetik katanya (atau klik). */
  choose<T>(cls: string, content: (Node | string)[], items: MenuItem<T>[]): Promise<T> {
    const prev = { menu: this.menu, cls: this.screen.className, kids: [...this.screen.childNodes] };
    return new Promise((resolve) => {
      const done = (v: T) => {
        // Kembalikan layar sebelumnya (mis. jeda di atas dialog).
        this.menu = prev.menu;
        this.screen.className = prev.menu ? prev.cls : 'screen';
        this.screen.replaceChildren(...(prev.menu ? prev.kids : []));
        resolve(v);
      };
      const nav = el('nav');
      const list = items.map((it) => {
        const b = el('button', it.primary ? 'primary' : '');
        b.type = 'button';
        b.disabled = it.disabled ?? false;
        b.append(el('span', 'word', ...[...it.word].map((c) => el('span', c === ' ' ? 'gap' : '', c))));
        if (it.hint) b.append(el('small', '', it.hint));
        b.addEventListener('click', () => done(it.value));
        nav.append(b);
        return { keys: toKeys(it.word), el: b, pick: () => done(it.value), off: it.disabled };
      }).filter((i) => !i.off);
      const primary = items.find((i) => i.primary);
      this.menu = { engine: new Engine(), items: list, enter: primary ? () => done(primary.value) : null };
      this.screen.className = `screen on ${cls}`;
      this.screen.replaceChildren(el('div', 'panel', ...content, nav));
      this.screen.scrollTop = 0;
    });
  }

  askName(current: string): Promise<string> {
    return new Promise((resolve) => {
      const input = el('input');
      input.id = 'player-name';
      input.maxLength = 12;
      input.value = current;
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.setAttribute('aria-describedby', 'name-help');
      const label = el('label', '', 'Siapa namamu, pengetik?');
      label.htmlFor = input.id;
      const help = el('p', 'help', 'Nama ini tampil di papan skor. Huruf dan angka, maksimal 12.');
      help.id = 'name-help';
      const go = el('button', 'primary', 'Simpan nama');
      const form = el('form', 'panel name', label, input, help, go);
      const clean = (s: string) => s.toUpperCase().replace(/[^A-Z0-9 ._-]/g, '');
      input.addEventListener('input', () => {
        input.value = clean(input.value);
      });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const v = clean(input.value).trim();
        if (!v) {
          help.textContent = 'Isi dulu namanya, minimal satu huruf.';
          input.focus();
          return;
        }
        this.screen.className = 'screen';
        this.screen.replaceChildren();
        resolve(v);
      });
      this.screen.className = 'screen on';
      this.screen.replaceChildren(form);
      input.focus();
      input.select();
    });
  }

  /** Mengembalikan true kalau tombol sudah dipakai UI. */
  key(k: string): boolean {
    if (this.menu) {
      const m = this.menu;
      if (k === 'Enter') m.enter?.();
      else if (k === 'Backspace') m.engine.clear();
      else if (/^[A-Z]$/.test(k)) {
        const r = m.engine.press(k, m.items);
        this.onMenuKey(r.type === 'hit');
        if (r.type === 'hit' && r.completed) {
          (r.completed as (typeof m.items)[number]).pick();
          return true;
        }
      }
      for (const it of m.items) {
        const n = m.engine.progressOf(it);
        it.el.querySelectorAll('.word > span:not(.gap)').forEach((s, i) => s.classList.toggle('hit', i < n));
      }
      return true;
    }
    if (this.advance) {
      if (k === 'Escape') this.skip?.();
      else if (k === 'Enter' || k === ' ') this.advance();
      return true;
    }
    return false;
  }
}
