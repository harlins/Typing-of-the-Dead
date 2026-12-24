import { AudioEngine } from '../engine/audio';
import { type Vec3, clamp, damp, dampAngle, lerp, mix3, rand, rgb, scale } from '../engine/math';
import type { Camera, PointLight, Post, Renderer } from '../engine/renderer';
import { CELL, Particles, letterCell } from '../engine/sprites';
import { Hud, type MenuItem, el } from '../ui/hud';
import { applyUpdate, canInstall, checkUpdate, install, isInstalledApp, updateReady } from '../pwa';
import { DIFFICULTY, boardView, resultView, statsView, topView } from '../ui/stats-view';
import { type Arena, type Debris, Medkit, Missile, Prop, Puddle, type Target, TRAITS, Zombie } from './entities';
import { LOOKS, type LookName, drawHuman, drawLaptopFP, drawZombie, restPose } from './models';
import { type Board, type ScoreEntry, flushScores, loadBoard, submitScore } from './scores';
import { type Encounter, LEVEL, type PropSpawn, STAGES, type Spawn, bossPhrases, wordLength } from './stages';
import { TypingRecorder, stageBonus, weakLetters } from './stats';
import { type Checkpoint, type Typed, endResume, keepCheckpoint, keepResume, newId, pendingResume, persist, profile, recordSession, save, takeCheckpoint } from './storage';
import { BOSS_QUOTES, CHAPTERS, ENDING, type Line, NAMES, type Speaker } from './story';
import { flushEvents, track } from './telemetry';
import { TypingEngine } from './typing';
import { GAS_WORDS, KIT_WORDS, OIL_WORDS, WordPicker } from './words';
import { type World, buildWorld } from './world';

const EYE = 1.62;
const FOV = 0.88;

class Aborted extends Error {}

interface Bullet {
  letter: number;
  from: Vec3;
  target: Target;
  t: number;
  land: () => void;
}

type View = 'title' | 'cutscene' | 'play' | 'ending';

export class Game implements Arena {
  readonly fx = new Particles();
  readonly audio = new AudioEngine();
  readonly hud: Hud;
  zombies: Zombie[] = [];
  yaw = 0;
  half = 6;
  ceiling = 8;
  speed = 1;

  private world!: World;
  private view: View = 'title';
  private stage = 0;
  private time = 0;
  private origin: Vec3 = [0, 0, 0];
  private rail = 0;
  private railSpeed = 0;
  private targets: Target[] = [];
  private scenery: Prop[] = [];
  private puddles: Puddle[] = [];
  private debris: Debris[] = [];
  private bullets: Bullet[] = [];
  private flashes: { light: PointLight; life: number; max: number; c: Vec3 }[] = [];
  private typing = new TypingEngine<Target>();
  private words = new WordPicker(Math.random, save.recentWords);
  private rec = new TypingRecorder();
  private weak = '';
  /** Angka ketikan tiap stage di permainan ini, untuk rata-rata di papan skor. */
  private typed: Typed[] = [];
  /** Leaderboard terakhir per tingkat, supaya menu tidak berkedip saat dibuka lagi. */
  private boards = new Map<number, Board>();
  private attacker: Zombie | null = null;
  private attackRest = 0;

  private hp = 100;
  private score = 0;
  private combo = 0;
  private kills = 0;
  private credits = 0;
  /** ID permainan ini di statistik server. */
  private runId = '';
  private revives = 0;
  /** Waktu mulai stage yang sedang dimainkan; null kalau hasilnya sudah dilaporkan. */
  private stageStart: number | null = null;
  private down = false;
  private fighting = false;
  private paused = false;

  private shakeAmt = 0;
  private post: Post = { hurt: 0, white: 0, fade: 1, saturation: 1 };
  private fadeTo = 0;
  private look = 0;
  private pitch = 0;
  private press = { l: 0, r: 0, kick: 0 };
  private laptop = document.createElement('canvas');
  private laptopTex: WebGLTexture;
  private laptopKey = '';
  private portraits: Partial<Record<Speaker, string>> = {};
  private talk: Speaker | null = null;
  private scene = { t: 0, walk: 0, sari: false, drink: 0 };

  private waits: { ok: () => boolean; res: () => void }[] = [];
  private run = new AbortController();

  constructor(private r: Renderer, ui: HTMLElement) {
    this.hud = new Hud(ui);
    this.hud.onLetter = (c) => this.letter(c);
    this.hud.onBackspace = () => this.backspace();
    this.hud.onPause = () => void this.pause();
    this.hud.onMenuKey = (ok) => (ok ? this.audio.blip() : this.audio.miss());
    this.audio.muted = save.muted;
    this.laptop.width = 512;
    this.laptop.height = 300;
    this.laptopTex = r.gl.createTexture()!;
    this.paintPortraits();
    addEventListener('keydown', (e) => this.onKey(e));
    // Untuk sentuhan, browser baru mengizinkan suara saat jari diangkat; pointerdown saja tidak cukup.
    for (const e of ['pointerdown', 'pointerup', 'touchend', 'click']) addEventListener(e, () => this.audio.unlock(), { capture: true, passive: true });
    addEventListener('blur', () => void this.pause());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return checkUpdate();
      // Bisa jadi tabnya ditutup. Kalau ternyata diteruskan, hasil akhirnya menimpa laporan ini.
      this.reportStage(this.down ? 'dead' : 'quit', false);
      void this.pause();
    });
  }

  // ================================================================ alur utama

  async main() {
    const flush = () => {
      void flushScores();
      void flushEvents();
    };
    addEventListener('online', flush);
    flush();
    this.enterTitle();
    if (!save.player) await this.rename();
    // Ada titik lanjut kalau halaman baru saja dimuat ulang oleh update di antara dua stage.
    let back = takeCheckpoint();
    for (;;) {
      const updated = back !== null;
      const start = back ?? (await this.titleMenu());
      try {
        if (typeof start === 'number') await this.campaign(start, null);
        else await this.campaign(start.stage, start, updated ? 'Game sudah diperbarui ke versi terbaru.' : `Lanjut dari stage ${start.stage + 1}.`);
      } catch (e) {
        if (!(e instanceof Aborted)) throw e;
      }
      back = null;
      if (updateReady()) await this.updateNow();
      this.enterTitle();
    }
  }

  private async rename() {
    save.player = await this.hud.askName(save.player);
    persist();
  }

  private load(stage: number, env?: 'fajar') {
    this.world?.dispose();
    this.stage = stage;
    this.world = buildWorld(this.r, STAGES[stage], env);
    this.half = this.world.path.half;
    this.ceiling = this.world.ceiling;
    this.fx.clear();
    this.clearArena();
    this.scenery = [];
    this.rail = 0;
    this.railSpeed = 0;
    this.look = this.pitch = 0;
    this.placeArena(0, true);
  }

  private enterTitle() {
    this.run = new AbortController();
    this.waits = [];
    this.view = 'title';
    this.fighting = this.down = false;
    this.hud.show(false);
    this.hud.hideTitle();
    this.load(0);
    this.post = { hurt: 0, white: 0, fade: 1, saturation: 1 };
    this.fadeTo = 0;
    this.audio.music('title');
  }

  /** Stage untuk permainan baru, atau permainan lama yang dilanjutkan. */
  private async titleMenu(): Promise<number | Checkpoint> {
    for (;;) {
      const logo = el('h1', 'logo');
      logo.setAttribute('aria-label', 'Typing of the Dead');
      const caps = el('span', 'caps', ...[...'TYPING'].map((c, i) => {
        const k = el('span', '', c);
        k.style.setProperty('--i', String(i));
        return k;
      }));
      logo.append(caps, el('span', 'of', 'of the'), el('span', 'dead', 'DEAD'));
      const saved = pendingResume(STAGES.length);
      const items: MenuItem<string>[] = [
        ...(saved ? [{ word: 'LANJUTKAN', value: 'resume', hint: `Stage ${saved.stage + 1} · ${DIFFICULTY[saved.difficulty]} · ${Math.round(saved.score).toLocaleString('id-ID')}`, primary: true }] : []),
        { word: 'MULAI', value: 'start', hint: `Stage 1 · ${DIFFICULTY[save.difficulty]}`, primary: !saved },
        ...(save.unlocked > 0 ? [{ word: 'PILIH STAGE', value: 'stage', hint: `Terbuka sampai stage ${save.unlocked + 1}` }] : []),
        ...(canInstall() ? [{ word: 'PASANG', value: 'install', hint: 'Jadikan aplikasi' }] : []),
        { word: 'TINGKAT', value: 'level', hint: DIFFICULTY[save.difficulty] },
        { word: 'KEMAJUAN', value: 'stats', hint: 'Indeks Ketik' },
        { word: 'RANKING', value: 'board', hint: 'Papan skor' },
        { word: 'GANTI NAMA', value: 'name', hint: save.player },
        { word: save.muted ? 'BUNYIKAN' : 'SENYAP', value: 'mute', hint: save.muted ? 'Suara mati' : 'Suara nyala' },
      ];
      const pick = await this.hud.choose('home', [logo, el('p', 'lead', 'Ketik kata di menu untuk memilih. Begitu juga cara melawan zombie.'), this.topBoard()], items);
      this.audio.unlock();
      this.audio.chime([76, 83]);
      if (pick === 'resume' && saved) {
        save.difficulty = saved.difficulty;
        persist();
        return saved;
      }
      if (pick === 'start') return 0;
      if (pick === 'stage') {
        const s = await this.hud.choose('', [el('h2', '', 'Mulai dari mana?'), el('p', 'help', 'Skor dihitung dari nol di stage yang dipilih.')], [
          ...CHAPTERS.slice(0, save.unlocked + 1).map((c, i) => ({ word: ['KOTA', 'PASAR', 'KUBURAN', 'RUMAH SAKIT', 'PABRIK'][i], value: i, hint: `Stage ${i + 1} · ${c.title}` })),
          { word: 'BALIK', value: -1, primary: true },
        ]);
        if (s >= 0) return s;
      } else if (pick === 'level') {
        save.difficulty = await this.hud.choose('', [el('h2', '', 'Tingkat kesulitan'), el('p', 'help', 'Makin sulit, makin panjang katanya dan makin cepat zombienya.')], [
          { word: 'MUDAH', value: 0, hint: 'Kata pendek, zombie santai', primary: save.difficulty === 0 },
          { word: 'NORMAL', value: 1, hint: 'Pengalaman yang disarankan', primary: save.difficulty === 1 },
          { word: 'SULIT', value: 2, hint: 'Kata panjang, zombie buru-buru', primary: save.difficulty === 2 },
        ]);
        persist();
      } else if (pick === 'install') {
        const manual = await install();
        if (manual) await this.hud.choose('', [el('h2', '', 'Pasang sebagai aplikasi'), el('p', '', manual), el('p', 'help', 'Setelah terpasang, game terbuka dari ikonnya dan tetap bisa dimainkan tanpa internet.')], [{ word: 'BALIK', value: 0, primary: true }]);
      } else if (pick === 'stats') {
        const p = profile();
        await this.hud.choose('wide', statsView(save.player, p.sessions, p.letters), [{ word: 'BALIK', value: 0, primary: true }]);
      } else if (pick === 'board') await this.showBoard();
      else if (pick === 'name') await this.rename();
      else {
        save.muted = !save.muted;
        this.audio.setMuted(save.muted);
        persist();
      }
    }
  }

  private async showBoard(mine?: string) {
    let level = save.difficulty;
    for (;;) {
      const b = await loadBoard(level);
      const next = await this.hud.choose('wide', boardView(b, level, mine), [
        ...DIFFICULTY.map((name, value) => ({ word: name.toUpperCase(), value, hint: 'Lihat papan skornya' })).filter((d) => d.value !== level),
        { word: 'BALIK', value: -1, primary: true },
      ]);
      if (next < 0) return;
      level = next;
    }
  }

  /** Leaderboard di layar menu, untuk tingkat yang sedang dipilih. Menu tidak menunggu server. */
  private topBoard(): HTMLElement {
    const level = save.difficulty, box = el('aside', 'topscore');
    const show = (b: Board) => box.replaceChildren(...topView(b, level, (e) => save.scores.some((s) => s.id === e.id)));
    const known = this.boards.get(level);
    if (known) show(known);
    void loadBoard(level).then((b) => {
      this.boards.set(level, b);
      show(b);
    });
    return box;
  }

  /** Keadaan sekarang sebagai titik mulai sebuah stage. */
  private checkpoint(stage: number, hp = this.hp): Checkpoint {
    return { stage, run: this.runId, score: this.score, hp, combo: this.combo, credits: this.credits, typed: this.typed.map(({ wpm, accuracy, index }) => ({ wpm, accuracy, index })) };
  }

  private async campaign(from: number, back: Checkpoint | null, notice = '') {
    const lv = LEVEL[save.difficulty];
    this.score = this.combo = 0;
    this.hp = 100;
    this.credits = lv.credits;
    this.typed = [...(back?.typed ?? [])];
    this.runId = newId();
    if (back) {
      this.runId = back.run;
      this.score = back.score;
      this.hp = back.hp;
      this.combo = back.combo;
      this.credits = back.credits;
      this.hud.toast(notice);
    } else track({ type: 'play', run: this.runId, stage: from + 1, difficulty: save.difficulty, pwa: isInstalledApp() });
    for (let i = from; i < STAGES.length; i++) {
      // Yang baru saja dimuat ulang tidak dimuat ulang lagi, supaya tidak pernah berputar-putar.
      const resumed = back !== null && i === from;
      if (updateReady() && !resumed && keepCheckpoint(this.checkpoint(i))) await this.updateNow();
      checkUpdate();
      await this.playStage(i);
      if (i + 1 < STAGES.length) {
        this.hp = this.healed();
      }
    }
    await this.ending();
    await this.finishRun(6);
  }

  /** Nyawa di awal stage berikutnya. */
  private healed() {
    return Math.min(100, this.hp + 40);
  }

  private updateNow() {
    this.hud.title('Memperbarui game', 'Sebentar, lanjut otomatis');
    return applyUpdate();
  }

  private async playStage(i: number) {
    const def = STAGES[i], ch = CHAPTERS[i];
    await this.fade(1);
    this.load(i);
    this.speed = def.speed * LEVEL[save.difficulty].speed;
    this.rec = new TypingRecorder();
    this.kills = 0;
    this.weak = weakLetters(profile().letters).map((w) => w.letter).join('');
    const scoreAt = this.score;

    this.audio.music(def.env);
    this.hud.show(false);
    this.view = 'cutscene';
    this.scene = { t: 0, walk: 0, sari: false, drink: 0 };
    this.fadeTo = 0;
    this.hud.title(ch.title, `Stage ${i + 1} · ${ch.place}`);
    await this.wait(2.4);
    this.hud.hideTitle();
    await this.talkThrough(ch.intro);
    await this.fade(1);

    this.view = 'play';
    this.stageStart = this.time;
    this.revives = 0;
    this.rail = 0;
    this.placeArena(0, true);
    this.hud.show(true);
    this.fadeTo = 0;
    for (const e of def.encounters) {
      await this.travel(e.s);
      await this.fight(e);
    }
    await this.travel(def.boss.s);
    await this.bossFight();
    this.reportStage('clear');
    checkUpdate(); // terunduh selagi pemain membaca hasil

    await this.wait(1);
    this.hud.show(false);
    this.view = 'cutscene';
    this.scene = { t: 0, walk: 0, sari: i === 3, drink: 0 };
    await this.talkThrough(ch.outro);
    await this.results(i, scoreAt);
  }

  /** Catat hasil stage ke statistik server. */
  private reportStage(outcome: 'clear' | 'dead' | 'quit', final = true) {
    if (this.stageStart === null) return;
    const m = this.rec.metrics();
    track({
      type: 'stage', run: this.runId, stage: this.stage + 1, difficulty: save.difficulty, outcome, seconds: Math.round(this.time - this.stageStart),
      keys: m.keys, wpm: Math.min(300, m.wpm), accuracy: m.accuracy, kills: this.kills, revives: this.revives,
    });
    if (final) this.stageStart = null;
  }

  private async results(i: number, scoreAt: number) {
    const p = profile(), prev = p.sessions.at(-1) ?? null;
    const m = this.rec.metrics();
    const bonus = stageBonus(m);
    this.score += bonus;
    const session = recordSession(this.rec, i, save.difficulty, this.score - scoreAt);
    if (session) this.typed.push(session);
    // Disimpan sebelum layar hasil, jadi aman walau tab ditutup di sini.
    if (i + 1 < STAGES.length) keepResume(this.checkpoint(i + 1, this.healed()));
    const g = m.accuracy * 60 + Math.min(40, m.wpm * 0.7);
    const rank = g >= 92 ? 'S' : g >= 82 ? 'A' : g >= 70 ? 'B' : g >= 58 ? 'C' : 'D';
    this.audio.chime();
    await this.ask('', resultView(`Stage ${i + 1} selesai · bonus ketik +${bonus.toLocaleString('id-ID')}`, { score: this.score, kills: this.kills, session, prev, letters: profile().letters, rank }), [
      { word: 'LANJUT', value: 0, primary: true, hint: i + 1 < STAGES.length ? `Berikutnya: ${CHAPTERS[i + 1].title}` : 'Lihat akhir cerita' },
    ]);
  }

  private async ending() {
    await this.fade(1);
    this.load(0, 'fajar');
    this.audio.music('fajar');
    this.view = 'ending';
    this.scene = { t: 0, walk: 0, sari: true, drink: 0 };
    this.fadeTo = 0;
    this.hud.title('Pagi Pertama', 'Jalan Rawa Lembur, 05.58');
    await this.wait(2.8);
    this.hud.hideTitle();
    await this.talkThrough(ENDING);
    this.hud.title('Tamat', 'Terima kasih sudah mengetik');
    await this.wait(3);
    this.hud.hideTitle();
  }

  /** Kirim skor lalu tampilkan papan skor. */
  private async finishRun(stage: number) {
    endResume(this.runId);
    const mean = (k: keyof Typed) => this.typed.reduce((s, t) => s + t[k], 0) / Math.max(1, this.typed.length);
    const e: ScoreEntry = {
      id: newId(), name: save.player, score: Math.round(this.score), stage, difficulty: save.difficulty,
      wpm: Math.min(300, Math.round(mean('wpm') * 10) / 10), accuracy: mean('accuracy'), index: Math.round(mean('index')), at: Date.now(), v: 2,
    };
    await submitScore(e);
    await this.showBoard(e.id);
  }

  // ---------------------------------------------------------------- alat alur

  /** Tunggu sejumlah detik permainan, atau sampai syarat terpenuhi. Batal kalau pemain keluar. */
  private wait(until: number | (() => boolean)): Promise<void> {
    const signal = this.run.signal;
    if (signal.aborted) return Promise.reject(signal.reason);
    const end = typeof until === 'number' ? this.time + until : 0;
    const ok = typeof until === 'number' ? () => this.time >= end : until;
    return new Promise((res, rej) => {
      this.waits.push({ ok, res });
      signal.addEventListener('abort', () => rej(signal.reason), { once: true });
    });
  }

  private fade(to: number) {
    this.fadeTo = to;
    return this.wait(() => Math.abs(this.post.fade - to) < 0.02);
  }

  private async ask<T>(cls: string, content: (Node | string)[], items: MenuItem<T>[]): Promise<T> {
    const v = await this.hud.choose(cls, content, items);
    if (this.run.signal.aborted) throw this.run.signal.reason;
    return v;
  }

  private async talkThrough(lines: Line[]) {
    for (const l of lines) {
      this.talk = l.who;
      const skip = await this.hud.say(NAMES[l.who] ?? '', this.portraits[l.who] ?? '', l.text, this.run.signal, () => this.audio.blip()).finally(() => (this.talk = null));
      if (skip) break;
    }
  }

  private async pause() {
    if (this.paused || this.view !== 'play' || this.hud.menuOpen) return;
    this.paused = true;
    this.rec.idle();
    this.audio.suspend(true);
    const v = await this.hud.choose('', [el('h2', '', 'Dijeda'), el('p', 'help', 'Backspace melepas target yang terkunci.')], [
      { word: 'TERUSKAN', value: 'go', primary: true },
      { word: 'KELUAR', value: 'quit', hint: save.resume?.run === this.runId ? 'Bisa dilanjutkan dari awal stage ini' : 'Skor sesi ini tidak dikirim' },
    ]);
    this.paused = false;
    this.audio.suspend(false);
    if (v === 'quit') {
      this.reportStage('quit');
      this.run.abort(new Aborted());
    }
  }

  // ================================================================ pertempuran

  private placeArena(s: number, snap = false) {
    const a = this.world.path.smoothAt(s), ahead = this.world.path.at(s + 0.5);
    this.origin = [a.x, 0, a.z];
    const yaw = Math.atan2(ahead.dx, ahead.dz);
    if (snap) this.yaw = yaw;
    return yaw;
  }

  toWorld(lx: number, y: number, d: number): Vec3 {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return [this.origin[0] + s * d - c * lx, y, this.origin[2] + c * d + s * lx];
  }

  private async travel(s: number) {
    this.hud.clearLabels();
    const target = Math.min(s, this.world.path.length);
    await this.wait(() => {
      const left = target - this.rail;
      this.railSpeed = damp(this.railSpeed, clamp(left * 1.6, 0, 7), 4, 1 / 60);
      return left < 0.08;
    });
    this.rail = target;
    this.railSpeed = 0;
    this.yaw = this.placeArena(this.rail);
  }

  private clearArena() {
    this.targets = [];
    this.zombies = [];
    this.puddles = [];
    this.debris = [];
    this.bullets = [];
    this.typing.clear();
    this.attacker = null;
    this.hud.clearLabels();
  }

  private activeKeys() {
    return this.targets.filter((t) => t.typeable).map((t) => t.keys);
  }

  private add(t: Target) {
    this.targets.push(t);
    if (t instanceof Zombie) this.zombies.push(t);
  }

  private newWord(kind: LookName, twin = false): string {
    return this.words.pick({ ...wordLength(this.stage, save.difficulty, TRAITS[kind].letters), stage: this.stage, active: this.activeKeys(), shareChance: 0.35, twin, avoidFirst: this.typing.buffer[0], weak: this.weak });
  }

  private spawn(s: Spawn) {
    const z = new Zombie(s.kind, s.how, s.x, s.z, this);
    z.setWord(this.newWord(s.kind, s.twin));
    this.add(z);
  }

  private placeProps(list: PropSpawn[]) {
    this.scenery = [];
    for (const p of list) {
      const prop = new Prop(p, this.words.from(p.type === 'gas' ? GAS_WORDS : OIL_WORDS, this.activeKeys()), this);
      this.add(prop);
      this.scenery.push(prop);
    }
  }

  private dropKit() {
    const word = this.words.from(KIT_WORDS[this.stage], this.activeKeys(), this.typing.buffer[0]);
    this.add(new Medkit(rand(-1.8, 1.8), 6.5, word, (at) => {
      this.hp = Math.min(100, this.hp + 35);
      this.audio.chime([67, 72, 76, 79]);
      this.hud.pop('+35 nyawa', this.r.project(at), 'heal');
    }));
    this.audio.chime([79, 84], 0.12);
  }

  private async fight(e: Encounter) {
    this.placeProps(e.props ?? []);
    if (e.tip) this.hud.toast(e.tip);
    this.fighting = true;
    const queue = [...e.spawns].sort((a, b) => a.at - b.at);
    const max = LEVEL[save.difficulty].active;
    let clock = 0, last = this.time, since = 0, kit = e.kit ? 5 : Infinity;
    await this.wait(() => {
      clock += this.time - last;
      since += this.time - last;
      last = this.time;
      if (clock > kit) {
        kit = Infinity;
        this.dropKit();
      }
      for (;;) {
        const alive = this.zombies.filter((z) => !z.dead).length;
        // Pemain cepat tidak dibiarkan menunggu: arena sepi = zombie berikutnya masuk.
        const early = alive === 0 || (alive === 1 && since > 1.1);
        if (queue.length === 0 || alive >= max || (queue[0].at > clock && !early)) break;
        since = 0;
        clock = Math.max(clock, queue[0].at);
        this.spawn(queue.shift()!);
      }
      return queue.length === 0 && this.zombies.length === 0 && !this.down;
    });
    await this.endFight();
  }

  private async bossFight() {
    const b = STAGES[this.stage].boss;
    this.audio.music('boss');
    this.placeProps(b.props);
    this.hud.title(NAMES[b.kind]!, BOSS_QUOTES[b.kind], 'bossname');
    if (b.kind === 'bosParkir') this.audio.whistle();
    this.shake(0.2);
    const boss = new Zombie(b.kind, 'drop', 0, 15, this, bossPhrases(b, save.difficulty), b.throwEvery);
    this.add(boss);
    this.fighting = true;
    await this.wait(2.6);
    this.hud.hideTitle();
    let next = this.time + 4, kit = false;
    await this.wait(() => {
      this.hud.boss(boss.dead ? null : { name: NAMES[b.kind]!, hp: boss.hp, max: boss.maxHp });
      const minions = this.zombies.filter((z) => z !== boss && !z.dead).length;
      if (!boss.dead && this.time > next && minions < 2) {
        next = this.time + rand(6, 9) / this.speed;
        const x = rand(-1, 1) > 0 ? 3 : -3;
        this.spawn({ kind: b.minions[Math.floor(rand(b.minions.length))], how: 'side', x: this.half < 5 ? x * 0.6 : x, z: rand(9, 13), at: 0 });
      }
      if (!kit && boss.hp <= boss.maxHp / 2) {
        kit = true;
        this.dropKit();
      }
      if (boss.dead) for (const z of this.zombies) if (!z.dead) this.defeat(z, true);
      return boss.gone && this.zombies.length === 0 && !this.down;
    });
    this.score += 2500;
    this.audio.music(STAGES[this.stage].env);
    this.audio.chime();
    await this.endFight();
  }

  private async endFight() {
    this.fighting = false;
    persist(); // termasuk kata yang baru muncul
    this.rec.idle();
    this.clearArena();
    await this.wait(0.5);
  }

  /** Lumpuhkan zombie tanpa mengetik (ledakan, minion bos, lanjut main). */
  private defeat(z: Zombie, blast: boolean) {
    if (z.dead || z.boss && !z.typeable) return;
    this.typing.remove(z);
    z.loseLife(this, blast);
    if (z.dead) this.reward(z);
  }

  private get mult() {
    return Math.min(5, 1 + Math.floor(this.combo / 25));
  }

  private reward(z: Zombie) {
    this.kills++;
    const pts = z.trait.points * this.mult;
    this.score += pts;
    this.hud.pop(`+${pts}`, this.r.project(z.labelAt(this)));
  }

  // ---------------------------------------------------------------- layanan untuk entitas (Arena)

  slowAt(lx: number, d: number) {
    return this.puddles.some((p) => p.covers(lx, d)) ? 0.32 : 1;
  }
  shake(n: number) {
    this.shakeAmt = Math.min(1.2, this.shakeAmt + n);
  }
  claimAttack(z: Zombie) {
    if (this.attacker || this.attackRest > 0 || this.down) return false;
    this.attacker = z;
    return true;
  }
  releaseAttack(z: Zombie) {
    if (this.attacker !== z) return;
    this.attacker = null;
    this.attackRest = 0.9;
  }
  addDebris(d: Debris) {
    this.debris.push(d);
  }
  launch(from: Vec3, item: Missile['item']) {
    if (this.targets.filter((t) => t instanceof Missile && t.typeable).length >= 3) return;
    const eye: Vec3 = this.toWorld(rand(-0.25, 0.25), EYE - 0.1, 0.5);
    this.add(new Missile(item, from, eye, 4.2 / Math.sqrt(this.speed), this.words.letter([...this.activeKeys(), this.typing.buffer])));
  }
  hurt(amount: number) {
    if (this.down) return;
    this.hp = Math.max(0, this.hp - amount * LEVEL[save.difficulty].damage);
    this.combo = 0;
    this.post.hurt = 1;
    this.shake(0.8);
    this.audio.hurt();
    if (this.hp <= 0) void this.knockout();
  }
  spill(lx: number, d: number) {
    const at = this.toWorld(lx * 0.45, 0, d);
    this.puddles.push(new Puddle(lx * 0.45, d, at));
    this.fx.emit(at[0], 0.4, at[2], { n: 22, cell: CELL.splat, color: [rgb(0x2a2030), rgb(0x4a3a70)], size: [0.12, 0.3], speed: [1.5, 5], gravity: 9, life: [0.5, 0.9], floor: true });
    this.audio.pour();
    this.hud.pop('Licin!', this.r.project([at[0], 1, at[2]]), 'oil');
    this.score += 100 * this.mult;
  }
  explode(lx: number, d: number) {
    const [x, y, z] = this.toWorld(lx, 0.7, d);
    this.fx.emit(x, y, z, { n: 26, cell: CELL.smoke, color: [rgb(0xff8a2a), rgb(0xffd23a), rgb(0xff4a1f)], size: [0.7, 1.7], grow: 1.5, speed: [2, 8], drag: 4, life: [0.3, 0.7], add: 0.6, spin: 2 });
    this.fx.emit(x, y + 0.4, z, { n: 14, cell: CELL.smoke, color: rgb(0x4a4252), size: [0.8, 1.5], grow: 2, speed: [1, 3.5], drag: 2, life: [0.8, 1.6], alpha: 0.7 });
    this.fx.emit(x, y, z, { cell: CELL.ring, color: rgb(0xfff0b0), size: [1.4, 1.4], grow: 7, life: [0.35, 0.35], add: 1 });
    this.fx.emit(x, y, z, { n: 24, cell: CELL.flare, color: rgb(0xffc04a), size: [0.2, 0.5], speed: [5, 12], gravity: 9, life: [0.4, 0.9], add: 1, floor: true });
    this.flashLight([x, 1.6, z], [60, 28, 8], 0.55, 17);
    this.post.white = 0.35;
    this.shake(1);
    this.audio.boom(1.2);
    let n = 0;
    for (const q of this.zombies)
      if (!q.dead && Math.hypot(q.lx - lx, q.d - d) < 5) {
        this.defeat(q, true);
        n++;
      }
    this.hud.pop(n > 1 ? `Duar! ${n} sekaligus` : 'Duar!', this.r.project([x, 1.8, z]), 'boom');
    this.score += n > 1 ? n * 100 : 0;
  }

  private flashLight(pos: Vec3, c: Vec3, life: number, radius: number) {
    this.flashes.push({ light: { pos, color: c, radius }, life, max: life, c });
  }

  /** Nyawa habis: tawarkan lanjut selama kredit masih ada. */
  private async knockout() {
    this.down = true;
    this.typing.clear();
    this.rec.idle();
    try {
      await this.wait(1.1);
      const deadline = performance.now() + 15_000;
      const count = el('b', 'count', '15');
      const again = this.credits > 0
        ? this.hud.choose('gameover', [el('h2', '', 'Kamu kena gigit!'), el('p', 'help', `Sisa kredit: ${this.credits}`), count], [
            { word: 'BANGKIT', value: true, primary: true, hint: 'Lanjut dari sini' },
            { word: 'MENYERAH', value: false },
          ])
        : this.hud.choose('gameover', [el('h2', '', 'Game over'), el('p', 'help', 'Kredit habis. Latih jarimu, lalu coba lagi.')], [{ word: 'SELESAI', value: false, primary: true }]);
      const timer = this.credits > 0
        ? setInterval(() => {
            const left = Math.ceil((deadline - performance.now()) / 1000);
            count.textContent = String(Math.max(0, left));
            if (left <= 0) [...document.querySelectorAll<HTMLButtonElement>('.gameover nav button')].at(-1)?.click();
          }, 200)
        : undefined;
      const go = await again;
      clearInterval(timer);
      if (go) {
        this.credits--;
        this.revives++;
        this.hp = 100;
        this.down = false;
        this.shake(0.8);
        this.post.white = 0.5;
        this.audio.boom(1);
        for (const z of this.zombies) if (!z.boss) this.defeat(z, true);
        return;
      }
      this.reportStage('dead');
      const i = this.stage;
      const session = recordSession(this.rec, i, save.difficulty, Math.round(this.score));
      if (session) this.typed.push(session);
      this.hud.show(false);
      await this.finishRun(i + 1);
      this.run.abort(new Aborted());
    } catch (e) {
      if (!(e instanceof Aborted)) throw e;
    }
  }

  // ================================================================ masukan

  private onKey(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    this.audio.unlock();
    if (e.target instanceof HTMLInputElement) return;
    const k = e.key.length === 1 ? e.key.toUpperCase() : e.key;
    // Enter/Spasi pada tombol yang difokus lewat Tab: biarkan browser yang mengklik.
    if (e.target instanceof HTMLButtonElement && (k === 'Enter' || k === ' ')) return;
    if (k === 'Backspace' || k === ' ' || k === "'" || k === '/') e.preventDefault();
    if (e.repeat && k !== 'Backspace') return;
    if (/^[A-Z]$/.test(k)) this.letter(k);
    else if (k === 'Backspace') this.backspace();
    else if (!this.hud.key(k) && k === 'Escape') void this.pause();
  }

  private backspace() {
    if (this.hud.menuOpen) return void this.hud.key('Backspace');
    if (this.typing.clear().length > 0) {
      this.audio.blip();
      this.rec.completed(performance.now());
    }
  }

  private letter(c: string) {
    if (this.hud.key(c)) return;
    if (!this.fighting || this.down || this.paused) return;
    const right = 'YUIOPHJKLNM'.includes(c);
    this.press[right ? 'r' : 'l'] = 1;

    const active = this.targets.filter((t) => t.typeable);
    const first = this.typing.buffer === '';
    const expected = new Set(this.typing.candidates.map((t) => t.keys[this.typing.buffer.length]));
    const r = this.typing.press(c, active);
    const now = performance.now();
    if (r.type === 'miss') {
      this.audio.miss();
      if (active.length === 0) return;
      this.rec.miss(expected.size === 1 ? [...expected][0] : null);
      this.combo = 0;
      return;
    }
    this.rec.hit(c, now, first);
    this.combo++;
    this.score += 10 * this.mult;
    this.press.kick = 1;
    this.audio.shoot(this.combo);
    const from = this.muzzle();
    this.fx.emit(...from, { cell: CELL.flare, color: rgb(0xc8ff8a), size: [0.16, 0.24], life: [0.05, 0.08], add: 1 });
    this.flashLight(from, [3, 5, 2], 0.1, 7);
    for (const t of r.hits) {
      const done = t === r.completed || r.blocked.includes(t);
      if (done) t.done = true;
      this.bullets.push({ letter: letterCell(c), from, target: t, t: 0, land: () => this.land(t, done) });
    }
    // Tangkisan di tengah kata tidak menghentikan hitungan waktu kata itu.
    if (this.typing.buffer === '') this.rec.completed(now);
  }

  private land(t: Target, done: boolean) {
    if (t.gone) return;
    if (!done) return t.hit(this);
    if (t instanceof Zombie) {
      t.finish(this);
      if (t.dead) this.reward(t);
      else {
        this.score += 500 * this.mult;
        this.hud.pop('Kena telak!', this.r.project(t.labelAt(this)), 'boom');
      }
      return;
    }
    if (t instanceof Missile) this.score += 30 * this.mult;
    t.finish(this);
  }

  // ================================================================ per frame

  update(dt: number) {
    if (this.paused) return;
    this.time += dt;
    this.scene.t += dt;

    for (const w of [...this.waits])
      if (w.ok()) {
        this.waits = this.waits.filter((q) => q !== w);
        w.res();
      }

    if (this.view === 'play') {
      if (this.railSpeed > 0) {
        this.rail = Math.min(this.world.path.length, this.rail + this.railSpeed * dt);
        this.scene.walk += this.railSpeed * dt * 1.9;
      }
      const yaw = this.placeArena(this.rail);
      if (!this.fighting) this.yaw = dampAngle(this.yaw, yaw, 3.2, dt);
    }

    // Saat jatuh, dunia melambat supaya momennya terasa.
    const gdt = this.down ? dt * 0.12 : dt;
    this.attackRest -= gdt;
    // Prop tetap berjalan setelah arena dibersihkan, supaya ledakan atau barrel yang sedang jatuh tuntas.
    for (const t of new Set<Target>([...this.targets, ...this.scenery])) t.update(gdt, this);
    for (const t of this.targets) if (t.gone) this.typing.remove(t);
    this.targets = this.targets.filter((t) => !t.gone);
    this.zombies = this.zombies.filter((z) => !z.gone);
    this.scenery = this.scenery.filter((p) => !p.gone);
    for (const p of this.puddles) p.update(gdt);
    for (const d of this.debris) d.update(gdt, this.fx);
    this.debris = this.debris.filter((d) => d.life > 0);
    for (const b of this.bullets) {
      b.t += dt / 0.075;
      if (b.t >= 1) b.land();
    }
    this.bullets = this.bullets.filter((b) => b.t < 1);
    this.fx.update(gdt);
    const eye = this.camera().eye;
    this.world.ambience(this.fx, eye, dt, this.time);
    for (const f of this.flashes) f.life -= dt;
    this.flashes = this.flashes.filter((f) => f.life > 0);

    if (this.fighting && !this.down && this.typing.buffer === '' && this.targets.some((t) => t.typeable)) this.rec.ready(performance.now());

    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.4);
    this.press.l = Math.max(0, this.press.l - dt * 9);
    this.press.r = Math.max(0, this.press.r - dt * 9);
    this.press.kick = Math.max(0, this.press.kick - dt * 10);
    const low = this.view === 'play' && this.hp < 26 ? 0.16 + Math.sin(this.time * 5) * 0.08 : 0;
    this.post.hurt = Math.max(low, this.post.hurt - dt * 1.7);
    this.post.white = Math.max(0, this.post.white - dt * 2.2);
    this.post.fade = this.fadeTo > this.post.fade ? Math.min(this.fadeTo, this.post.fade + dt * 2.6) : Math.max(this.fadeTo, this.post.fade - dt * 1.8);
    this.post.saturation = damp(this.post.saturation, this.down ? 0.15 : 1.08, 5, dt);

    // Pandangan condong ke target yang terkunci atau yang paling mendesak.
    const focus = this.typing.locked ?? this.zombies.filter((z) => !z.dead).sort((a, b) => b.threat() - a.threat())[0];
    const aim = focus && this.fighting ? Math.atan2(focus.lx, Math.max(3, focus.d)) * 0.3 : 0;
    this.look = damp(this.look, aim, 3.5, dt);
    this.pitch = damp(this.pitch, focus instanceof Zombie && focus.boss && this.fighting ? 0.075 : 0, 3, dt);

    if (this.view === 'play') this.hud.update({ player: save.player, hp: this.hp, score: this.score, combo: this.combo, mult: this.mult, stage: `Stage ${this.stage + 1} · ${CHAPTERS[this.stage].title}` });
  }

  private camera(): Camera {
    const t = this.time;
    if (this.view === 'play') {
      const walking = clamp(this.railSpeed / 5), w = this.scene.walk;
      const sh = this.shakeAmt * this.shakeAmt;
      const bob = Math.abs(Math.sin(w)) * 0.07 * walking;
      const eye = this.toWorld(Math.sin(w) * 0.05 * walking + Math.sin(t * 0.9) * 0.02 + rand(-1, 1) * sh * 0.09, EYE + bob + Math.sin(t * 1.7) * 0.012 + rand(-1, 1) * sh * 0.09, 0);
      const a = this.look + Math.sin(t * 0.6) * 0.006 + rand(-1, 1) * sh * 0.02;
      const drop = this.down ? 0.35 : 0;
      const f = this.toWorld(Math.sin(a) * 10, EYE - 0.55 + this.pitch * 10 + drop * 6, Math.cos(a) * 10);
      return { eye: [eye[0], eye[1] - drop * 1.6, eye[2]], target: f, roll: Math.sin(w) * 0.008 * walking + (this.down ? 0.3 : 0) + rand(-1, 1) * sh * 0.02, fov: FOV };
    }
    // Kamera cerita: di depan pahlawan, bergerak perlahan.
    const wide = this.r.width / this.r.height > 1.1;
    const title = this.view === 'title';
    const s = this.scene.t;
    const dist = (title ? 3.1 : 3.4) - Math.min(s * 0.03, 0.5), side = title ? (wide ? 0.6 : 0) : Math.sin(s * 0.12) * 0.7 + 0.9;
    const at = this.stand();
    const c = Math.cos(at.yaw), n = Math.sin(at.yaw);
    const local = (x: number, y: number, z: number): Vec3 => [at.pos[0] + c * x + n * z, y, at.pos[2] - n * x + c * z];
    const pan = title ? (wide ? -0.62 : 0) : wide ? (this.scene.sari ? 0.45 : -0.35) : 0.1;
    return { eye: local(side, 1.42 + Math.sin(t * 0.4) * 0.04, dist), target: local(pan, title ? (wide ? 1.02 : 0.6) : 0.95, 0), roll: 0, fov: wide ? 0.85 : 1.1 };
  }

  /** Tempat berdiri Raka pada adegan cerita; menghadap balik ke arah kamera. */
  private stand(): { pos: Vec3; yaw: number } {
    const a = this.world.path.smoothAt(this.view === 'cutscene' && this.rail > 5 ? this.rail - 6 : this.view === 'ending' ? 22 : 13);
    const yaw = Math.atan2(a.dx, a.dz) + Math.PI;
    return { pos: [a.x, 0, a.z], yaw };
  }

  private muzzle(): Vec3 {
    const inv = this.r.view;
    // Titik pemancar laptop pada ruang kamera → dunia (rotasi view transpos).
    const p: Vec3 = [0, -0.21, -1], e = this.camera().eye;
    return [0, 1, 2].map((i) => e[i] + inv[i * 4] * p[0] + inv[i * 4 + 1] * p[1] + inv[i * 4 + 2] * p[2]) as Vec3;
  }

  render() {
    const r = this.r, t = this.time;
    const cam = this.camera();
    r.beginFrame();
    const pen = r.pen;
    this.world.draw(pen, t);

    if (this.view === 'play') {
      for (const p of this.puddles) p.draw(r.penFx);
      for (const q of this.targets) if (!(q instanceof Prop)) q.draw(pen, this);
      for (const p of this.scenery) p.draw(pen);
      for (const d of this.debris) d.draw(pen);
      this.drawLaptop(cam);
    } else this.drawScene();

    for (const b of this.bullets) {
      const to = b.target.aimAt(this), u = clamp(b.t), p = mix3(b.from, to, u);
      const size = lerp(0.16, 0.5, u);
      r.sprite(p[0], p[1], p[2], size * 2.2, rgb(0x9dff5a), 0.7, 0, CELL.glow, 1);
      r.sprite(p[0], p[1], p[2], size, scale(rgb(0xf4ffd8), 2.4), 1, 0, b.letter, 0.4);
      const q = mix3(b.from, to, Math.max(0, u - 0.18));
      r.sprite(q[0], q[1], q[2], size * 1.4, rgb(0x6fe04a), 0.5, 0, CELL.glow, 1);
    }
    this.fx.draw(r);

    const lights = [...this.flashes.map((f) => ({ ...f.light, color: scale(f.c, f.life / f.max) })), ...this.world.lights];
    // Lampu isi supaya wajah terbaca di adegan cerita.
    if (this.view !== 'play') lights.unshift({ pos: [cam.eye[0], cam.eye[1] + 0.9, cam.eye[2]], color: [3.2, 2.7, 2.3], radius: 9 });
    // Cahaya layar laptop menerangi zombie di depan pemain.
    else for (const [d, k] of [[2.5, 1.1], [9.5, 2.2]]) lights.unshift({ pos: this.toWorld(0, 3, d), color: [k, k, k * 1.05], radius: 10 });
    r.render(cam, this.world.atmos, lights, this.post, t);
    if (this.view === 'play' && this.fighting && !this.down) this.hud.labels(this.targets, this.typing, r, (q) => q.labelAt(this));
    else this.hud.clearLabels();
  }

  private drawLaptop(cam: Camera) {
    const r = this.r;
    r.setCamera(cam);
    const v = r.view;
    // Matriks kamera → dunia, supaya laptop menempel di badan pemain.
    const world = new Float32Array([v[0], v[4], v[8], 0, v[1], v[5], v[9], 0, v[2], v[6], v[10], 0, cam.eye[0], cam.eye[1], cam.eye[2], 1]);
    const p = r.penFx.reset(world);
    const walk = clamp(this.railSpeed / 5), w = this.scene.walk;
    p.move(Math.sin(w) * 0.008 * walk, -0.418 + Math.abs(Math.sin(w)) * 0.012 * walk + Math.sin(this.time * 1.7) * 0.003 - this.press.kick * 0.004, -0.77 + this.press.kick * 0.006);
    p.rx(0.7);
    drawLaptopFP(p, { t: this.time, left: this.press.l, right: this.press.r, kick: this.press.kick, battery: this.hp });

    const m = this.rec.metrics(), live = m.keys >= 8 ? Math.round(m.wpm) : 0;
    const key = `${this.typing.buffer}|${this.typing.locked?.label ?? ''}|${live}|${Math.floor(this.time * 2) % 2}|${this.hp < 26}`;
    if (key !== this.laptopKey) {
      this.laptopKey = key;
      this.paintLaptop(live);
      r.texture(this.laptop, this.laptopTex);
    }
    p.move(0, 0.012, -0.17).rx(-0.62 + this.press.kick * 0.05).move(0, 0.107, 0.013);
    const q = new Float32Array(p.m);
    for (let i = 0; i < 3; i++) {
      q[i] *= 0.355;
      q[4 + i] *= 0.187;
    }
    r.quads.push({ m: q, tex: this.laptopTex, rect: [0, 0, 1, 1], glow: 1.15 });
  }

  private paintLaptop(wpm: number) {
    const g = this.laptop.getContext('2d')!;
    const low = this.hp < 26;
    g.fillStyle = low ? '#3a0a16' : '#0c1a14';
    g.fillRect(0, 0, 512, 300);
    g.fillStyle = low ? '#ff5a6a' : '#1f8a4a';
    g.fillRect(0, 0, 512, 44);
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillStyle = '#f4ffe8';
    g.font = '26px "Lilita One", sans-serif';
    g.fillText('KOMPILATOR', 16, 24);
    g.textAlign = 'right';
    g.fillText(wpm > 0 ? `${wpm} WPM` : '', 496, 24);
    const buf = this.typing.buffer, lock = this.typing.locked;
    g.textAlign = 'center';
    if (!buf) {
      g.fillStyle = '#4fae74';
      g.font = '34px "Lilita One", sans-serif';
      g.fillText('ketik untuk menembak', 256, 170);
      return;
    }
    let size = 104;
    const caret = Math.floor(this.time * 2) % 2 ? '_' : ' ';
    const text = buf + (lock ? '' : caret);
    do g.font = `${(size -= 6)}px "Lilita One", sans-serif`;
    while (g.measureText(text).width > 470 && size > 30);
    g.fillStyle = '#c8ff5a';
    g.fillText(text, 256, 150);
    g.font = '30px "Lilita One", sans-serif';
    g.fillStyle = lock ? '#ffb45a' : '#7ad8a0';
    g.fillText(lock ? `target: ${lock.label}` : `${this.typing.candidates.length} target kena`, 256, 250);
  }

  // ---------------------------------------------------------------- adegan cerita

  private drawScene() {
    const pen = this.r.pen, t = this.time;
    const { pos, yaw } = this.stand();
    const at = (x: number, z: number, turn = 0) => pen.reset().move(...pos).ry(yaw).move(x, 0, z).ry(turn);
    const typing = this.view === 'title' ? 1 : this.talk === 'raka' ? 0.3 : 0;
    at(0, 0, this.view === 'title' ? 0.12 : 0.25);
    drawHuman(pen, 'raka', { t, typing, talk: this.talk === 'raka' ? 1 : 0, walk: 0, stride: 0 });
    if (this.scene.sari) {
      at(0.95, -0.15, 0.05);
      drawHuman(pen, 'sari', { t: t + 3, typing: 0, talk: this.talk === 'sari' ? 1 : 0, walk: 0, stride: 0 });
    }
    if (this.view === 'title') {
      const crowd: [LookName, number, number][] = [['kantor', -2.1, -2.6], ['pocong', 1.5, -2.9], ['ojol', -0.9, -4.2], ['emak', 2.9, -4.4], ['bakso', 0.6, -5.8], ['badut', -3.3, -5], ['dokter', 3.9, -6.6], ['buruh', -1.8, -7.2]];
      crowd.forEach(([k, x, z], i) => {
        const p = restPose();
        p.t = t + i * 7;
        p.walk = t * 3 + i;
        p.stride = 0.7;
        p.arms = 0.75 + Math.sin(t + i) * 0.2;
        p.jaw = 0.4 + Math.sin(t * 2 + i) * 0.3;
        if (k === 'pocong') p.squash = Math.max(0, Math.sin(t * 5));
        at(x + Math.sin(t * 0.5 + i) * 0.15, z);
        if (k === 'pocong') pen.move(0, Math.max(0, -Math.sin(t * 5)) * 0.35, 0);
        drawZombie(pen, LOOKS[k], p);
      });
    } else if (this.view === 'ending') {
      const nap: [LookName, number, number, number][] = [['kantor', -1.6, -2.2, 0.8], ['emak', 1.9, -2, -0.9], ['ojol', 0.3, -3.4, 1.6], ['pelari', -2.7, -4.2, -0.4], ['bakso', 2.6, -4.6, 2.2], ['pocong', -0.7, -5.4, 0.3], ['bosBesar', 0.9, -8, 1.2]];
      nap.forEach(([k, x, z, a], i) => {
        const p = restPose();
        p.t = 0.4;
        p.fall = 1;
        p.arms = 0.1;
        p.lean = 0;
        p.jaw = 0.3 + Math.sin(t * 1.6 + i) * 0.25;
        at(x, z, a).move(0, 0.2 * LOOKS[k].girth, 0);
        drawZombie(pen, LOOKS[k], p);
        const m = pen.reset().move(...pos).ry(yaw).move(x, 0, z).m;
        for (let q = 0; q < 3; q++) {
          const u = (t * 0.35 + i * 0.37 + q / 3) % 1;
          this.r.sprite(m[12] + Math.sin(u * 6 + i) * 0.15, 0.7 + u * 1.3, m[14], 0.16 + u * 0.24, rgb(0xffffff), Math.sin(u * Math.PI), 0, letterCell('Z'), 0);
        }
      });
    }
  }

  /** Potret dialog dirender sekali dari model 3D yang sama. */
  private paintPortraits() {
    const r = this.r;
    const q = r.quality;
    r.quality = 1 / Math.min(devicePixelRatio || 1, 1.5);
    r.resize(240, 240);
    const atmos = {
      sunDir: [0.5, 0.8, 0.9] as Vec3, sun: [0.62, 0.6, 0.55] as Vec3, ambSky: [0.42, 0.42, 0.7] as Vec3, ambGround: [0.4, 0.22, 0.3] as Vec3, rim: [0.2, 0.2, 0.35] as Vec3,
      fog: rgb(0x5a2f7a), fogParams: [0.0001, 1, 0] as Vec3, skyTop: rgb(0x3a1f6a), skyHorizon: rgb(0x8a3f8a), moonDir: [0, -1, 0] as Vec3, moonSize: 0.01, moon: [0, 0, 0] as Vec3, stars: 0, clouds: 0, exposure: 1,
    };
    const who: Speaker[] = ['raka', 'sari', 'bosBesar'];
    for (const w of who) {
      r.beginFrame();
      let h = 1.5;
      if (w === 'raka' || w === 'sari') drawHuman(r.pen, w, { t: 2.4, typing: 0, talk: 0.3, walk: 0, stride: 0 });
      else {
        const p = restPose();
        p.t = 0.4;
        p.lean = 0.1;
        p.jaw = 0.7;
        drawZombie(r.pen, LOOKS[w], p);
        h = 1.55 * LOOKS[w].height;
      }
      const k = h / 1.5;
      r.render({ eye: [0.5 * k, h + 0.12 * k, 1.75 * k], target: [0, h - 0.06 * k, 0], roll: 0.04, fov: 0.62 }, atmos, [], { hurt: 0, white: 0, fade: 0, saturation: 1.05 }, 0);
      this.portraits[w] = (r.gl.canvas as HTMLCanvasElement).toDataURL('image/png');
    }
    r.quality = q;
  }

}
