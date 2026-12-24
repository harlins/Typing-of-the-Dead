import type { LookName } from './models';

export type Entrance = 'walk' | 'rise' | 'drop' | 'side';

export interface Spawn {
  kind: LookName;
  how: Entrance;
  x: number;
  z: number;
  /** Detik sejak gelombang mulai. */
  at: number;
  /** Katanya berawalan sama dengan kata zombie lain yang bertanda ini. */
  twin?: boolean;
}

/** Benda lingkungan yang bisa ditembak. */
export interface PropSpawn {
  /** gas = meledak di sekitarnya, oil = tumpah dan melambatkan. */
  type: 'gas' | 'oil';
  x: number;
  z: number;
}

export interface Encounter {
  /** Jarak di sepanjang rel. */
  s: number;
  spawns: Spawn[];
  /** Kotak P3K muncul di tengah gelombang. */
  kit?: boolean;
  props?: PropSpawn[];
  /** Petunjuk singkat yang muncul saat gelombang mulai. */
  tip?: string;
}

export interface BossDef {
  kind: LookName;
  s: number;
  /** Jumlah nyawa, sama dengan jumlah frasa yang harus diketik. */
  lives: number;
  /** Kumpulan frasa; sebagian dipilih acak tiap pertarungan lewat bossPhrases(). */
  phrases: string[];
  /** Frasa penutup yang selalu muncul terakhir. */
  finale?: string;
  minions: LookName[];
  props: PropSpawn[];
  /** Jeda antar lemparan, detik; 0 = tidak melempar. */
  throwEvery: number;
}

export interface StageDef {
  env: 'kota' | 'pasar' | 'kuburan' | 'rs' | 'pabrik';
  points: [number, number][];
  half: number;
  /** Panjang kata normal di stage ini. */
  letters: [number, number];
  speed: number;
  encounters: Encounter[];
  boss: BossDef;
}

const gas = (x: number, z: number): PropSpawn => ({ type: 'gas', x, z });
const oil = (x: number, z: number): PropSpawn => ({ type: 'oil', x, z });
const z = (kind: LookName, how: Entrance, x: number, dist: number, at: number, twin?: boolean): Spawn => ({ kind, how, x, z: dist, at, twin });

/** Pengaruh tingkat kesulitan: Mudah, Normal, Sulit. */
export const LEVEL = [
  { speed: 0.7, letters: 0, damage: 0.55, active: 3, credits: 4 },
  { speed: 1, letters: 1, damage: 1, active: 5, credits: 3 },
  { speed: 1.6, letters: 3, damage: 1.25, active: 7, credits: 2 },
];

/** Panjang kata [min, max] untuk sebuah stage, tingkat kesulitan, dan tambahan dari jenis zombienya. */
export function wordLength(stage: number, difficulty: number, extra: readonly [number, number] = [0, 0]): { min: number; max: number } {
  const [a, b] = STAGES[stage].letters, more = LEVEL[difficulty].letters;
  const min = Math.max(3, a + more + extra[0]);
  return { min, max: Math.max(min + 1, b + more + extra[1]) };
}

/** Frasa bos untuk satu pertarungan: acak, dari yang pendek di Mudah sampai yang panjang di Sulit, diurutkan makin panjang. */
export function bossPhrases(b: BossDef, difficulty: number, rnd: () => number = Math.random): string[] {
  const size = (s: string) => s.replaceAll(' ', '').length;
  const sorted = [...b.phrases].sort((p, q) => size(p) - size(q));
  const n = b.lives - (b.finale ? 1 : 0), span = Math.min(sorted.length, n + 3);
  const from = Math.round(((sorted.length - span) * difficulty) / (LEVEL.length - 1));
  const pool = sorted.slice(from, from + span);
  while (pool.length > n) pool.splice(Math.floor(rnd() * pool.length), 1);
  return b.finale ? [...pool, b.finale] : pool;
}

export const STAGES: StageDef[] = [
  {
    env: 'kota',
    points: [[0, 0], [0, -66], [52, -66], [52, -128]],
    half: 6,
    letters: [3, 4],
    speed: 0.95,
    encounters: [
      { s: 10, tip: 'Awalan sama? Dua-duanya kena tembak!', spawns: [z('kantor', 'walk', -1.7, 13, 0, true), z('kantor2', 'walk', 1.7, 14, 0, true)] },
      { s: 32, tip: 'Tabung gas bisa diledakkan. Salah target? Tekan Backspace.', props: [gas(2.6, 9)], spawns: [z('kantor', 'side', -2, 12, 0), z('ojol', 'walk', 1.5, 16, 1), z('pelari', 'walk', 3, 20, 4), z('kantor2', 'rise', -0.5, 11, 6)] },
      { s: 70, kit: true, tip: 'Ketik kata di kotak P3K untuk menambah darah!', props: [oil(-2.6, 8)], spawns: [z('kantor2', 'drop', 0, 10, 0), z('ojol', 'side', -3, 13, 1.5), z('kantor', 'side', 3, 13, 3), z('pelari', 'walk', 0, 20, 5), z('ojol', 'walk', 2, 17, 7)] },
      { s: 92, props: [gas(-2.6, 8.5), oil(2.6, 7)], spawns: [z('bakso', 'walk', 0, 16, 0), z('pelari', 'side', -3, 14, 2), z('pelari', 'side', 3, 14, 3.5), z('kantor', 'rise', 1, 9, 6), z('kantor2', 'rise', -1.5, 10, 7)] },
    ],
    boss: { kind: 'bosParkir', s: 123, lives: 5, phrases: ['PARKIR', 'MUNDUR', 'PELUIT', 'KARCIS', 'KIRI KIRI', 'BALAS KIRI', 'AWAS NABRAK', 'TERUS TERUS', 'DUA RIBU AJA', 'JANGAN KABUR', 'KUNCI STANG BANG', 'KEMBALIAN HABIS', 'HELM JANGAN HILANG'], minions: ['ojol', 'pelari'], props: [gas(-2.8, 8)], throwEvery: 0 },
  },
  {
    env: 'pasar',
    points: [[0, 0], [0, -60], [-50, -60], [-50, -122]],
    half: 5.6,
    letters: [4, 5],
    speed: 1.08,
    encounters: [
      { s: 10, spawns: [z('badut', 'side', -2.5, 12, 0), z('kantor', 'walk', 2, 15, 1), z('badut', 'side', 2.5, 12, 4)] },
      { s: 30, tip: 'Benda terbang cukup satu huruf, kapan saja!', props: [oil(2.8, 8)], spawns: [z('emak', 'walk', 0, 15, 0), z('pelari', 'walk', -2.5, 19, 2), z('kantor2', 'rise', 2, 11, 5), z('badut', 'drop', -1, 9, 7)] },
      { s: 64, kit: true, props: [gas(-2.8, 9)], spawns: [z('emak', 'walk', -2.4, 14, 0), z('emak', 'walk', 2.4, 15, 1), z('bakso', 'walk', 0, 17, 3), z('pelari', 'side', 3, 13, 6), z('badut', 'side', -3, 13, 8)] },
      { s: 86, props: [gas(2.8, 9), oil(-2.6, 7)], spawns: [z('badut', 'drop', -1.5, 11, 0), z('badut', 'drop', 1.5, 12, 0.6), z('emak', 'walk', 0, 16, 2), z('bakso', 'side', -3, 14, 5), z('pelari', 'walk', 2, 20, 7), z('pelari', 'walk', -2, 20, 8)] },
    ],
    boss: { kind: 'bosBadut', s: 115, lives: 6, phrases: ['BADUT', 'KETAWA', 'TOPENG', 'KUE TAR', 'TERTAWALAH', 'SEPATU BESAR', 'HIDUNG MERAH', 'SIRKUS MALAM', 'BALON MELETUS', 'TIKET HANGUS', 'RAMBUT KERITING', 'PENONTON KABUR', 'TEPUK TANGAN DONG', 'PERTUNJUKAN SELESAI'], minions: ['badut', 'pelari'], props: [gas(2.8, 8)], throwEvery: 6 },
  },
  {
    env: 'kuburan',
    points: [[0, 0], [0, -56], [46, -56], [46, -120]],
    half: 5,
    letters: [4, 6],
    speed: 1.25,
    encounters: [
      { s: 9, tip: 'Pocong mendekat dengan lompatan jauh.', props: [gas(-2.6, 9)], spawns: [z('pocong', 'rise', 0, 13, 0), z('kantor', 'rise', -2.6, 11, 2.5), z('pocong', 'side', 3, 14, 5)] },
      { s: 28, props: [oil(2.5, 7.5)], spawns: [z('kantor2', 'rise', -2, 9, 0), z('kantor', 'rise', 2, 10, 0.8), z('pocong', 'walk', 0, 17, 3), z('emak', 'walk', -2.5, 16, 6), z('pocong', 'side', 3, 12, 8)] },
      { s: 60, kit: true, props: [gas(2.6, 8.5)], spawns: [z('pocong', 'drop', 0, 10, 0), z('pocong', 'drop', -2.5, 12, 1), z('pelari', 'walk', 2, 20, 3), z('bakso', 'rise', 1.5, 12, 5), z('pocong', 'side', -3, 13, 8), z('kantor', 'rise', 0, 8, 10)] },
      { s: 80, props: [gas(-2.6, 9), oil(2.4, 7)], spawns: [z('kantor', 'rise', -3, 12, 0), z('kantor2', 'rise', 3, 12, 0.4), z('kantor', 'rise', -1, 14, 0.8), z('pocong', 'walk', 1, 18, 3), z('emak', 'side', -3, 15, 6), z('pocong', 'side', 3, 12, 8), z('pelari', 'walk', 0, 20, 10)] },
    ],
    boss: { kind: 'bosPocong', s: 108, lives: 6, phrases: ['LOMPAT', 'BATU NISAN', 'KAIN KAFAN', 'BAU MELATI', 'MALAM JUMAT', 'POHON KAMBOJA', 'BULAN PURNAMA', 'JANGAN BERISIK', 'LEPASKAN TALIKU', 'PENGHUNI KUBURAN', 'KEMBALI KE LIANG', 'LOMPAT SAMPAI PAGI', 'JURU KUNCI KETIDURAN'], minions: ['pocong', 'kantor'], props: [oil(-2.6, 8), gas(2.6, 8)], throwEvery: 0 },
  },
  {
    env: 'rs',
    points: [[0, 0], [0, -54], [-44, -54], [-44, -112]],
    half: 3.6,
    letters: [5, 8],
    speed: 1.08,
    encounters: [
      { s: 8, props: [gas(2.2, 8)], spawns: [z('dokter', 'side', -1.6, 11, 0), z('kantor', 'walk', 1.2, 14, 1.5), z('dokter', 'drop', 0, 9, 5)] },
      { s: 26, props: [oil(-2.1, 7)], spawns: [z('dokter', 'side', 1.8, 9, 0), z('dokter', 'side', -1.8, 12, 1.5), z('emak', 'walk', 0, 16, 3), z('pelari', 'walk', -1, 20, 6), z('pocong', 'drop', 1, 10, 8)] },
      { s: 57, kit: true, props: [gas(-2.2, 9)], spawns: [z('bakso', 'walk', 0, 15, 0), z('dokter', 'side', -1.8, 11, 2), z('dokter', 'side', 1.8, 11, 3.5), z('pelari', 'walk', 0.5, 20, 6), z('dokter', 'drop', -1, 8, 9), z('emak', 'walk', 1.5, 16, 10)] },
      { s: 76, props: [gas(2.2, 9), oil(-2.1, 6.5)], spawns: [z('dokter', 'drop', -1.2, 10, 0), z('dokter', 'drop', 1.2, 11, 0.5), z('pocong', 'walk', 0, 17, 2), z('ojol', 'side', 1.8, 13, 5), z('kantor2', 'side', -1.8, 13, 6), z('pelari', 'walk', 0, 20, 9), z('bakso', 'walk', -0.8, 18, 11)] },
    ],
    boss: { kind: 'bosDokter', s: 104, lives: 6, phrases: ['BUKA MULUT', 'ANTIBIOTIK', 'RAWAT INAP', 'TARIK NAPAS', 'JARUM SUNTIK', 'RUANG OPERASI', 'KAMAR JENAZAH', 'MINUM OBATNYA', 'SUNTIK DI BOKONG', 'RESEP TAK TERBACA', 'PASIEN BERIKUTNYA', 'ANTREAN MASIH PANJANG', 'SEMOGA LEKAS SEMBUH'], minions: ['dokter', 'pelari'], props: [gas(-2.2, 7.5)], throwEvery: 5.5 },
  },
  {
    env: 'pabrik',
    points: [[0, 0], [0, -60], [50, -60], [50, -130]],
    half: 6,
    letters: [6, 10],
    speed: 1.1,
    encounters: [
      { s: 10, props: [oil(2.8, 8)], spawns: [z('buruh', 'walk', -2, 14, 0), z('buruh', 'walk', 2, 15, 0.8), z('pelari', 'side', 3, 13, 4), z('buruh', 'drop', 0, 10, 7)] },
      { s: 30, props: [gas(-2.8, 9)], spawns: [z('buruh', 'side', -3, 12, 0), z('ojol', 'side', 3, 13, 1), z('dokter', 'walk', 0, 16, 3), z('emak', 'walk', 2, 17, 5), z('pelari', 'walk', -2, 20, 8), z('buruh', 'drop', 0, 9, 10)] },
      { s: 64, kit: true, props: [gas(2.8, 9), oil(-2.6, 7)], spawns: [z('bakso', 'walk', -1.5, 15, 0), z('bakso', 'walk', 1.5, 16, 1), z('pocong', 'drop', 0, 11, 4), z('buruh', 'side', -3, 13, 6), z('buruh', 'side', 3, 13, 7), z('badut', 'drop', 0, 9, 11), z('pelari', 'walk', 2, 20, 12)] },
      { s: 88, kit: true, props: [gas(-2.8, 9), gas(2.8, 8), oil(-1.2, 6)], spawns: [z('buruh', 'drop', -2, 12, 0), z('buruh', 'drop', 2, 12, 0.4), z('kantor', 'drop', 0, 10, 2), z('emak', 'walk', -2.5, 17, 4), z('pocong', 'walk', 1, 18, 6), z('dokter', 'side', 3, 13, 9), z('bakso', 'walk', 0, 18, 11), z('pelari', 'side', -3, 14, 13)] },
    ],
    boss: { kind: 'bosBesar', s: 122, lives: 7, phrases: ['LEMBUR LAGI', 'POTONG GAJI', 'CUTI DITOLAK', 'KEJAR TARGET', 'TARGET BULANAN', 'BONUS DIBATALKAN', 'RAPAT HARI MINGGU', 'REVISI SEKALI LAGI', 'GAJI DITUNDA DULU', 'KITA INI KELUARGA', 'PULANG TENGAH MALAM', 'LAPORAN BELUM SELESAI', 'BESOK MASUK LEBIH PAGI'], finale: 'SAYA MENGUNDURKAN DIRI', minions: ['buruh', 'kantor', 'pelari'], props: [gas(-2.8, 8), gas(2.8, 8)], throwEvery: 5 },
  },
];
