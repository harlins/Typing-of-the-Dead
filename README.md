# Typing of the Dead

Game arcade 3D di browser untuk belajar mengetik cepat. Raka, programmer yang baru selesai lembur,
mengikat laptop ke badannya dengan tali rafia dan melawan zombie dengan **mengetik kata di atas kepala mereka**.
Lima stage linear dengan cerita, masing-masing punya lingkungan dan bos sendiri.

Ditulis dengan TypeScript dan CSS saja: renderer WebGL2, model, efek, dan musik dibuat dari kode.
Tidak ada library runtime maupun file aset selain dua font. Hasil build adalah satu file HTML.

## Menjalankan

Butuh Node 24 atau lebih baru.

```bash
npm install
npm run dev       # http://localhost:5173
npm test          # tes logika ketik, analitik, dan server skor
npm run build     # hasil: dist/index.html, bisa dibuka langsung
```

## Cara main

| Tombol | Fungsi |
|---|---|
| A–Z | Menembak zombie yang huruf berikutnya cocok |
| Backspace | Melepas target dan pindah ke kata lain |
| Esc | Jeda; di dialog: lewati cerita |
| Enter | Lanjut dialog, atau pilih tombol utama di menu |

Di HP dan tablet muncul keyboard di layar, lengkap dengan Enter; dialog punya tombol Lanjut dan Lewati.

- Kata dengan awalan sama (`APEL`, `APUNG`) kena tembak bersamaan. Huruf pembeda menentukan targetnya,
  dan zombie yang gugur harus diketik lagi dari awal.
- Huruf salah tidak menembak dan tidak menghapus progres.
- Setiap tembakan membuat zombie terhuyung.
- Sandal, pai, suntikan, dan kaleng yang dilempar cukup ditangkis dengan satu huruf.
- **P3K** (label hijau) menambah 35 nyawa. **Tabung gas** (oranye) meledakkan zombie di sekitarnya.
  **Barrel oli** (biru) tumpah dan melambatkan zombie.
- **Bos** besar dan lambat. Satu kata sama dengan satu nyawa bos; ledakan juga mengurangi satu nyawa.
- Tingkat kesulitan (Mudah, Normal, Sulit) terutama mengubah panjang kata, lalu kecepatan zombie.

## Analitik mengetik

Setiap stage tercatat sebagai satu sesi per nama pemain, disimpan di browser. Menu **KEMAJUAN** menampilkan:

- **Indeks Ketik 0–100**: 60 poin kecepatan (penuh di 100 WPM), 25 poin akurasi di atas 80%, 15 poin ritme.
- Grafik indeks, WPM, dan akurasi per sesi, dibandingkan dengan sesi-sesi pertama.
- Peta huruf lemah. Kata yang memuat huruf lemah lebih sering muncul di game.

WPM dihitung hanya saat sebuah kata sedang diketik; waktu mencari target dilaporkan terpisah sebagai reaksi.

## Papan skor online (opsional)

Tanpa server, game tetap lengkap dan papan skor hanya berisi skor di browser itu. Untuk papan skor bersama:

```bash
ALLOWED_ORIGINS=https://NAMA.github.io npm run server   # http://127.0.0.1:8787/api
VITE_SCORE_API=https://skor.contoh.com/api npm run build
```

| Variabel | Dipakai oleh | Default |
|---|---|---|
| `VITE_SCORE_API` | build game | kosong (papan skor lokal) |
| `PORT`, `HOST` | server | `8787`, `127.0.0.1` |
| `DB_PATH` | server | `server/data/scores.db` |
| `ALLOWED_ORIGINS` | server | `http://localhost:5173,http://localhost:4173` |

`ALLOWED_ORIGINS` berisi origin saja, tanpa path. API: `GET /api/scores?limit=10`, `POST /api/scores`, `GET /api/health`.
Skor yang gagal terkirim disimpan di browser dan dicoba lagi saat game dibuka berikutnya.
Contoh nginx dan systemd ada di `deploy/`.

Skor dihitung di browser, jadi server hanya bisa menolak nilai yang tidak wajar dan membatasi kiriman per IP.
Pemain yang paham teknis tetap bisa mengirim skor palsu.

## Hosting

- **GitHub Pages**: gratis untuk repo public; repo private butuh paket berbayar. Workflow `.github/workflows/pages.yml`
  sudah siap: pilih *Settings → Pages → Source: GitHub Actions*, dan isi variabel repo `SCORE_API` kalau memakai server skor.
- **Vercel**: paket Hobby bisa memakai repo private untuk proyek nonkomersial. Vite terdeteksi otomatis;
  isi `VITE_SCORE_API` di Environment Variables.

## Struktur

```
src/engine   renderer WebGL2, mesh, partikel, audio sintetis
src/game     aturan ketik, kata, zombie, stage, cerita, analitik
src/ui       HUD, menu, dan halaman kemajuan
server       server skor (Node + SQLite bawaan)
tests        tes otomatis
```

Menambah kata: `src/game/words.ts`. Mengatur gelombang zombie dan bos: `src/game/stages.ts`. Mengubah cerita: `src/game/story.ts`.

## Rencana

- **Mode hitungan**: menembak dengan mengetik hasil penjumlahan, pengurangan, perkalian, dan pembagian.
  `TypingEngine` sudah memisahkan teks yang tampil (`label`) dari tombol yang diketik (`keys`), jadi soal `3 × 4`
  cukup memakai `keys: "12"`. Yang perlu ditambah: tombol angka di `Game.onKey`, `toKeys` yang menerima angka,
  dan pembuat soal pengganti `WordPicker`.
