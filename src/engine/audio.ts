import { pickOne, rand } from './math';

export type Track = 'title' | 'kota' | 'pasar' | 'kuburan' | 'rs' | 'pabrik' | 'boss' | 'fajar';

interface Song {
  bpm: number;
  /** Nada dasar MIDI. */
  root: number;
  bass: (number | null)[];
  lead: (number | null)[];
  kick: string;
  snare: string;
  hat: string;
  wave: OscillatorType;
}
const _ = null;
const SONGS: Record<Track, Song> = {
  title: { bpm: 96, root: 40, bass: [0, _, _, 0, _, _, 3, _, 5, _, _, 5, _, 6, 5, 3], lead: [12, _, 15, _, _, 18, _, 17, _, _, 15, _, 12, _, _, _], kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', wave: 'triangle' },
  kota: { bpm: 112, root: 38, bass: [0, _, 0, _, 3, _, 0, _, 5, _, 5, 6, 5, 3, 0, _], lead: [12, _, _, 15, _, _, 17, _, 18, 17, _, 15, _, _, 12, _], kick: 'x..x..x.x..x..x.', snare: '....x.......x..x', hat: 'x.x.x.x.x.x.x.x.', wave: 'square' },
  pasar: { bpm: 126, root: 43, bass: [0, _, 7, _, 0, _, 7, _, 1, _, 8, _, 1, _, 8, _], lead: [12, 16, 19, 16, 12, 16, 19, _, 13, 17, 20, 17, 13, 17, 20, _], kick: 'x...x...x...x...', snare: '..x...x...x...x.', hat: '..x...x...x...x.', wave: 'triangle' },
  kuburan: { bpm: 92, root: 36, bass: [0, _, _, _, 1, _, _, _, 0, _, _, _, 6, _, 5, _], lead: [24, _, _, 23, _, _, 19, _, _, 18, _, _, 19, _, _, _], kick: 'x.....x...x.....', snare: '........x.......', hat: '....x.......x.x.', wave: 'sine' },
  rs: { bpm: 118, root: 41, bass: [0, 0, _, 0, _, 0, _, _, 3, 3, _, 3, _, 2, _, 1], lead: [_, _, 12, _, _, _, 12, _, _, _, 15, _, 14, _, 13, _], kick: 'x...x...x...x.x.', snare: '....x.......x...', hat: 'x.xxx.x.x.xxx.x.', wave: 'square' },
  pabrik: { bpm: 130, root: 36, bass: [0, _, 0, 0, _, 0, 3, _, 0, _, 0, 0, _, 6, 5, 3], lead: [12, _, _, 12, _, _, 15, _, 12, _, _, 18, 17, _, 15, _], kick: 'x...x...x...x...', snare: '....x..x....x...', hat: 'x.x.x.xxx.x.x.xx', wave: 'sawtooth' },
  boss: { bpm: 144, root: 35, bass: [0, 0, _, 0, 0, _, 3, _, 0, 0, _, 0, 6, _, 5, _], lead: [12, _, 11, _, 12, _, 15, _, 18, _, 17, _, 15, _, 11, _], kick: 'x.x...x.x.x...x.', snare: '....x.......x.xx', hat: 'x.x.x.x.x.x.x.x.', wave: 'sawtooth' },
  fajar: { bpm: 88, root: 45, bass: [0, _, _, _, 7, _, _, _, 5, _, _, _, 7, _, _, _], lead: [12, _, 16, _, 19, _, 16, _, 17, _, 21, _, 19, _, 14, _], kick: 'x.......x.......', snare: '............x...', hat: '....x.......x...', wave: 'triangle' },
};
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Semua suara disintesis; tidak ada file audio. */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private noise!: AudioBuffer;
  private track: Track | null = null;
  private step = 0;
  private nextAt = 0;
  /** Sengaja dihentikan selama jeda; ketukan tidak boleh menyalakannya lagi. */
  private held = false;
  muted = false;

  /** Harus dipanggil dari gestur pengguna (kebijakan autoplay browser). */
  unlock() {
    if (this.ctx) {
      // Selain 'suspended', iOS punya 'interrupted' setelah telepon masuk atau pindah aplikasi.
      if (this.ctx.state !== 'running' && !this.held) this.wake();
      return;
    }
    this.session();
    try {
      this.ctx = new AudioContext();
    } catch {
      return;
    }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 0.6;
    const comp = c.createDynamicsCompressor();
    this.master.connect(comp).connect(c.destination);
    this.musicBus = c.createGain();
    this.musicBus.gain.value = 0.3;
    this.musicBus.connect(this.master);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.nextAt = c.currentTime + 0.1;
    setInterval(() => this.schedule(), 60);
    this.wake();
  }

  /** Safari lama baru membuka suara kalau ada yang diputar di dalam gestur, jadi putar satu sampel hening. */
  private wake() {
    const c = this.ctx!, s = c.createBufferSource();
    s.buffer = c.createBuffer(1, 1, c.sampleRate);
    s.connect(c.destination);
    s.start();
    void c.resume().catch(() => {});
  }

  /** Di iOS, Web Audio ikut bisu oleh mode senyap ponsel kecuali sesinya 'playback'. */
  private session() {
    const s = (navigator as { audioSession?: { type: string } }).audioSession;
    if (s) s.type = this.muted ? 'ambient' : 'playback';
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.session();
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.03);
  }
  suspend(on: boolean) {
    this.held = on;
    if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  music(t: Track | null) {
    if (this.track === t) return;
    this.track = t;
    this.step = 0;
  }

  private schedule() {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    if (this.nextAt < c.currentTime) this.nextAt = c.currentTime + 0.02;
    while (this.nextAt < c.currentTime + 0.16) {
      if (this.track) this.playStep(SONGS[this.track], this.step, this.nextAt);
      const s = this.track ? SONGS[this.track] : SONGS.title;
      this.nextAt += 60 / s.bpm / 4;
      this.step++;
    }
  }

  private playStep(s: Song, step: number, at: number) {
    const i = step % 16, bar = Math.floor(step / 16);
    const b = s.bass[i], l = s.lead[i];
    if (b !== null) this.tone(s.root + b, at, 0.2, s.wave === 'sine' ? 'triangle' : s.wave, 0.5, 500, this.musicBus);
    // Melodi beristirahat dua birama supaya tidak melelahkan.
    if (l !== null && bar % 4 < 2) this.tone(s.root + 12 + l, at, 0.26, 'triangle', 0.28, 2200, this.musicBus);
    if (l !== null && bar % 8 === 7) this.tone(s.root + 24 + l, at, 0.14, 'sine', 0.2, 4000, this.musicBus);
    if (s.kick[i] === 'x') this.sweep('sine', 130, 42, 0.16, 0.9, at, this.musicBus);
    if (s.snare[i] === 'x') this.hiss(0.12, 1800, 0.4, at, this.musicBus);
    if (s.hat[i] === 'x') this.hiss(0.035, 7500, 0.18, at, this.musicBus);
  }

  private tone(midi: number, at: number, dur: number, type: OscillatorType, vol: number, cut: number, out: AudioNode) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = type;
    o.frequency.value = hz(midi);
    f.type = 'lowpass';
    f.frequency.value = cut;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    o.connect(f).connect(g).connect(out);
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  private sweep(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, at = this.ctx!.currentTime, out: AudioNode = this.master) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), at + dur);
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  private hiss(dur: number, freq: number, vol: number, at = this.ctx!.currentTime, out: AudioNode = this.master, type: BiquadFilterType = 'highpass') {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise;
    f.type = type;
    f.frequency.value = freq;
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + dur);
    s.connect(f).connect(g).connect(out);
    s.start(at, Math.random() * 0.5, dur + 0.02);
  }

  /** Suara zombie: gergaji lewat filter vokal yang bergoyang. */
  private voice(f0: number, f1: number, dur: number, vol: number, formant: number) {
    const c = this.ctx!, t = c.currentTime;
    const o = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f1, t + dur);
    lfo.frequency.value = rand(6, 11);
    lg.gain.value = f0 * 0.09;
    lfo.connect(lg).connect(o.frequency);
    f.type = 'bandpass';
    f.Q.value = 5;
    f.frequency.setValueAtTime(formant, t);
    f.frequency.linearRampToValueAtTime(formant * rand(0.6, 1.8), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.2);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(f).connect(g).connect(this.master);
    o.start(t);
    lfo.start(t);
    o.stop(t + dur);
    lfo.stop(t + dur);
  }

  private do(f: () => void) {
    if (this.ctx?.state === 'running') f();
  }

  shoot(combo: number) {
    this.do(() => {
      const k = 1 + Math.min(combo, 40) * 0.008;
      this.hiss(0.03, 3000, 0.35);
      this.sweep('square', 880 * k * rand(0.97, 1.03), 170, 0.09, 0.2);
      this.sweep('sine', 240, 70, 0.08, 0.4);
    });
  }
  miss() {
    this.do(() => this.sweep('square', 130, 90, 0.07, 0.16));
  }
  splat() {
    this.do(() => this.hiss(0.09, 700, 0.35, undefined, undefined, 'bandpass'));
  }
  kill() {
    this.do(() => {
      this.sweep('triangle', 300, 900, 0.1, 0.35);
      this.sweep('sine', 180, 45, 0.25, 0.6);
      this.hiss(0.2, 500, 0.4, undefined, undefined, 'bandpass');
    });
  }
  groan() {
    this.do(() => this.voice(rand(70, 120), rand(60, 90), rand(0.5, 1.1), 0.32, pickOne([500, 700, 900])));
  }
  scare() {
    this.do(() => {
      this.voice(rand(230, 300), rand(380, 460), 0.5, 0.8, 1300);
      this.sweep('sawtooth', 620, 1240, 0.16, 0.16);
      this.hiss(0.18, 2000, 0.22);
    });
  }
  hurt() {
    this.do(() => {
      this.sweep('sawtooth', 210, 50, 0.32, 0.45);
      this.hiss(0.25, 400, 0.6, undefined, undefined, 'lowpass');
    });
  }
  boom(big = 1) {
    this.do(() => {
      this.sweep('sine', 120, 24, 0.7 * big, 1);
      this.hiss(0.6 * big, 900, 0.9, undefined, undefined, 'lowpass');
    });
  }
  thud() {
    this.do(() => this.sweep('sine', 95, 35, 0.16, 0.6));
  }
  pour() {
    this.do(() => {
      for (let i = 0; i < 6; i++) this.sweep('sine', rand(180, 320), rand(380, 620), 0.1, 0.22, this.ctx!.currentTime + i * 0.07);
    });
  }
  chime(notes: number[] = [72, 76, 79, 84], gap = 0.08) {
    this.do(() => notes.forEach((n, i) => this.tone(n, this.ctx!.currentTime + i * gap, 0.35, 'triangle', 0.35, 5000, this.master)));
  }
  whistle() {
    this.do(() => {
      for (let i = 0; i < 3; i++) this.sweep('sine', 2300, 2500, 0.14, 0.25, this.ctx!.currentTime + i * 0.17);
    });
  }
  blip() {
    this.do(() => this.sweep('square', rand(420, 520), 400, 0.03, 0.05));
  }
}
