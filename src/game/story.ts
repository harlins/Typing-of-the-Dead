import type { LookName } from './models';

export type Speaker = 'raka' | 'sari' | LookName;
export interface Line {
  who: Speaker;
  text: string;
}

export const NAMES: Partial<Record<Speaker, string>> = {
  raka: 'Raka',
  sari: 'Dr. Sari',
  bosParkir: 'Kang Parkir',
  bosBadut: 'Badut Begadang',
  bosPocong: 'Raja Pocong',
  bosDokter: 'Dokter Overdosis',
  bosBesar: 'Bos Besar',
};

export interface Chapter {
  title: string;
  place: string;
  intro: Line[];
  outro: Line[];
}

export const CHAPTERS: Chapter[] = [
  {
    title: 'Malam Lembur',
    place: 'Jalan Rawa Lembur, 03.07',
    intro: [
      { who: 'raka', text: 'Jam tiga pagi, kerjaan kelar. Tinggal pulang, mandi, terus tidur...' },
      { who: 'sari', text: 'Raka, jangan tidur dulu! Ini Dr. Sari. Minuman LEMBUR-X bikin satu kota tidak bisa tidur. Sekarang mereka jadi zombie!' },
      { who: 'raka', text: 'Zombie? Aku cuma bawa laptop, Dok.' },
      { who: 'sari', text: 'Justru itu senjatanya. Programku di laptopmu mengubah huruf jadi peluru. Ikat di badan, lalu KETIK kata di atas kepala mereka!' },
      { who: 'raka', text: 'Untung ada tali rafia.' },
    ],
    outro: [
      { who: 'raka', text: 'Akhirnya ada yang bisa keluar parkir tanpa bayar.' },
      { who: 'sari', text: 'Bagus! Aku tahu resep penawarnya. Bahan pertama: air mata badut. Cari di pasar malam.' },
    ],
  },
  {
    title: 'Pasar Malam Tanpa Tidur',
    place: 'Lapangan Gembira, 03.41',
    intro: [
      { who: 'raka', text: 'Komidi putarnya masih jalan. Pengunjungnya juga... masih jalan.' },
      { who: 'sari', text: 'Hati-hati, Emak-emak di sana melempar sandal. Ketik hurufnya untuk menangkis!' },
      { who: 'raka', text: 'Sandal Emak lebih seram daripada zombie, Dok.' },
    ],
    outro: [
      { who: 'raka', text: 'Badutnya menangis karena akhirnya bisa pulang. Air matanya sudah kubotolkan.' },
      { who: 'sari', text: 'Satu bahan lagi: melati yang mekar tengah malam. Adanya di Kuburan Bukit Kamboja.' },
    ],
  },
  {
    title: 'Bukit Kamboja',
    place: 'Kuburan Desa, 04.05',
    intro: [
      { who: 'raka', text: 'Kenapa bunganya harus di kuburan? Toko bunga kan ada.' },
      { who: 'sari', text: 'Toko bunga tutup. Yang di sini tidak pernah tutup. Awas, pocong lompatnya jauh.' },
      { who: 'raka', text: 'Permisi, Mbah. Numpang lewat. Numpang ngetik juga.' },
    ],
    outro: [
      { who: 'raka', text: 'Melatinya dapat! Rajanya juga sudah tidur lagi.' },
      { who: 'sari', text: 'Bawa ke RS Harapan Pulih. Laboratoriumku ada di ujung lorong. Aku tunggu di sana.' },
    ],
  },
  {
    title: 'Lorong Harapan Pulih',
    place: 'Rumah Sakit, 04.32',
    intro: [
      { who: 'raka', text: 'Lampunya kedip-kedip. Klise sekali rumah sakit ini.' },
      { who: 'sari', text: 'Aku terkunci di lab. Kepala rumah sakitnya minum dua belas kaleng LEMBUR-X. Dia masih praktik!' },
      { who: 'raka', text: 'Semoga BPJS-ku tidak berlaku di sini.' },
    ],
    outro: [
      { who: 'sari', text: 'Raka! Penawarnya jadi. Sekarang harus dituang ke tangki utama pabrik LEMBUR-X.' },
      { who: 'raka', text: 'Pabrik milik Bos Besar? Itu kantor lamaku. Aku resign gara-gara dia.' },
    ],
  },
  {
    title: 'Pabrik LEMBUR-X',
    place: 'Kawasan Industri, 05.10',
    intro: [
      { who: 'raka', text: 'Mesinnya masih produksi. Tidak ada yang pernah mematikan lampu di sini.' },
      { who: 'sari', text: 'Tangki utama ada di ruang paling dalam. Tuang penawarnya sebelum matahari terbit!' },
      { who: 'raka', text: 'Baterai penuh, tali kencang. Ayo kita selesaikan lembur ini.' },
    ],
    outro: [
      { who: 'bosBesar', text: 'Kamu... tidak... bisa... resign...' },
      { who: 'raka', text: 'Surat pengunduran diri sudah terkirim, Pak. Barusan Bapak kena sendiri.' },
    ],
  },
];

export const ENDING: Line[] = [
  { who: 'sari', text: 'Berhasil! Uap penawarnya menyebar ke seluruh kota. Lihat, mereka semua...' },
  { who: 'raka', text: '...tidur. Akhirnya satu kota ini tidur juga.' },
  { who: 'sari', text: 'Kamu pahlawan, Raka. Jari-jarimu menyelamatkan kita semua.' },
  { who: 'raka', text: 'Sama-sama, Dok. Sekarang giliranku. Tolong jangan ada yang telepon sebelum hari Senin.' },
];

export const BOSS_QUOTES: Record<string, string> = {
  bosParkir: 'PRIIIT! Dua ribu, Bos! Nyawa juga boleh!',
  bosBadut: 'Kenapa tidak ada yang tertawa? KETAWA!',
  bosPocong: 'Siapa yang ngetik malam-malam di rumahku?',
  bosDokter: 'Pasien berikutnya! Suntiknya agak besar, ya.',
  bosBesar: 'Raka! Siapa yang mengizinkan kamu pulang?',
};
