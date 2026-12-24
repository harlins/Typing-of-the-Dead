# Typing of the Dead

Game arcade 3D di browser untuk belajar mengetik cepat. Raka, programmer yang baru selesai lembur,
mengikat laptop ke badannya dengan tali rafia dan melawan zombie dengan **mengetik kata di atas kepala mereka**.
Lima stage linear dengan cerita, masing-masing punya lingkungan dan bos sendiri.

Ditulis dengan TypeScript dan CSS saja: renderer WebGL2, model, efek, dan musik dibuat dari kode.
Tidak ada library runtime maupun file aset selain dua font dan ikon aplikasi. Game-nya satu file HTML;
berkas lain di `dist/` hanya untuk pemasangan sebagai aplikasi (PWA).

**Main di sini: https://harlins.github.io/Typing-of-the-Dead/**

## Menjalankan

Butuh Node 24 atau lebih baru.

```bash
npm install
npm run dev       # http://localhost:5173
npm test          # tes logika ketik, analitik, dan server skor
npm run build     # hasil: dist/, siap di-hosting; dist/index.html juga bisa dibuka langsung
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
- Sandal, pai, suntikan, dan kaleng yang dilempar cukup ditangkis dengan satu huruf langka (Q, X, Z, V, F, Y, W), kapan saja. Kata yang sedang
  diketik bisa langsung dilanjutkan; Backspace tetap bisa dipakai untuk pindah target.
- **P3K** (label hijau) menambah 35 nyawa. **Tabung gas** (oranye) meledakkan zombie di sekitarnya.
  **Barrel oli** (biru) tumpah dan melambatkan zombie.
- **Bos** besar dan lambat. Satu kata sama dengan satu nyawa bos; ledakan juga mengurangi satu nyawa.
- Kata zombie, benda, dan frasa bos diacak setiap permainan. Kata yang baru muncul disisihkan dulu, juga setelah halaman
  dimuat ulang.
- Di layar sentuh, papan ketik game muncul sendiri. Ponsel dimainkan tegak; tablet bisa tegak atau mendatar.
- Skor: tiap huruf dan zombie memberi poin, dikalikan combo (sampai ×5). Di akhir stage ada bonus akurasi × 1000 dan
  WPM × akurasi × 50. WPM di papan skor adalah rata-rata semua stage di permainan itu.
- Setiap stage tamat, permainan disimpan di browser. Tombol **LANJUTKAN** di menu meneruskan dengan skor, nyawa, combo, dan
  kredit yang sama, juga setelah tab ditutup. Simpanannya satu per browser dan dihapus saat game over atau tamat.
- Leaderboard dipisah per tingkat kesulitan. Layar menu menampilkan lima besar untuk tingkat yang sedang dipilih.
- Tingkat kesulitan mengubah panjang kata dan frasa bos, kecepatan zombie, jumlah zombie sekaligus, kerusakan, dan kredit:

  | | Mudah | Normal | Sulit |
  |---|---|---|---|
  | Huruf per kata, stage 1 → 5 | 3–4 → 6–10 | 4–5 → 7–11 | 6–7 → 9–13 |
  | Kecepatan zombie | 0,7× | 1× | 1,6× |

## Analitik mengetik

Setiap stage tercatat sebagai satu sesi per nama pemain, disimpan di browser. Menu **KEMAJUAN** menampilkan:

- **Indeks Ketik 0–100**: 60 poin kecepatan (penuh di 100 WPM), 25 poin akurasi di atas 80%, 15 poin ritme.
- Grafik indeks, WPM, dan akurasi per sesi, dibandingkan dengan sesi-sesi pertama.
- Peta huruf lemah. Kata yang memuat huruf lemah lebih sering muncul di game.

WPM dihitung hanya saat sebuah kata sedang diketik; waktu mencari target dilaporkan terpisah sebagai reaksi.

## Aplikasi (PWA) dan update otomatis

Menu awal punya tombol **PASANG**. Di Chrome dan Edge tombol ini membuka dialog pasang bawaan browser; di browser lain
tampil petunjuk manual (iOS: Safari → Bagikan → Tambah ke Layar Utama). Tombolnya hilang setelah terpasang.
Setelah dibuka sekali, game bisa dimainkan tanpa internet.

Di iPhone dan iPad (iOS 17 ke atas) suara game tetap keluar walau ponsel dalam mode senyap; matikan lewat menu **SENYAP**.
Musik dari aplikasi lain bisa ikut berhenti saat game bersuara.

Cara kerja update, tanpa perlu tindakan pemain:

1. Setiap build punya nomor sendiri (sidik jari isi `dist/`), tertulis di `index.html` dan `sw.js`.
2. Game mengecek versi baru saat dibuka, di awal dan akhir tiap level, dan saat kembali ke tab. Paling sering sekali per menit.
3. Versi baru diunduh di latar belakang selagi pemain bermain.
4. Pemasangan hanya terjadi **sebelum level dimulai** atau setelah permainan berakhir: halaman dimuat ulang, lalu permainan
   berlanjut di level berikutnya dengan skor, nyawa, dan kredit yang sama. Pertarungan tidak pernah terputus.

Service worker hanya aktif di hasil build, tidak di `npm run dev`. Kodenya di `src/sw.ts` dan `src/pwa.ts`.

## Server: papan skor, statistik, dan dashboard

Tanpa server, game tetap lengkap dan papan skor hanya berisi skor di browser itu. Alamat server ditetapkan di
`.env.production`, saat ini `https://demo.devoutsys.com/totd/api`.

```bash
ALLOWED_ORIGINS=https://harlins.github.io npm run server   # http://127.0.0.1:8787/totd
VITE_SCORE_API= npm run build                           # build tanpa server
```

| Path | Isi |
|---|---|
| `GET /totd` | Dashboard: jumlah permainan, leaderboard, analisis per level, perangkat, pemasangan PWA |
| `GET /totd/api/scores?limit=10&difficulty=1` (0 Mudah, 1 Normal, 2 Sulit; kosong = semua), `POST /totd/api/scores` | Papan skor |
| `POST /totd/api/events` | Statistik dari game |
| `GET /totd/api/stats?days=30` | Angka dashboard dalam JSON (`days`: 1 untuk 24 jam terakhir, 7, 30, 90, atau 0 untuk semua) |
| `GET /totd/api/health` | Cek server hidup |

| Variabel | Dipakai oleh | Default |
|---|---|---|
| `VITE_SCORE_API` | build game | isi `.env.production` |
| `PORT`, `HOST` | server | `8787`, `127.0.0.1` |
| `BASE_PATH` | server | `/totd` |
| `DB_PATH` | server | `server/data/scores.db` |
| `ALLOWED_ORIGINS` | server | `http://localhost:5173,http://localhost:4173` |
| `GAME_URL` | server | kosong; kalau diisi, dashboard punya tombol Mainkan |

`ALLOWED_ORIGINS` berisi origin situs game saja, tanpa path. Tanpa itu browser memblokir kiriman dari game.
Server tidak butuh `npm install`; cukup Node 24 dan folder `server/`. Contoh nginx dan systemd ada di `deploy/`.

### Menjalankan server dengan Docker

Buat `.env` di folder repo (tidak ikut ke git), lalu nyalakan:

```bash
cat > .env <<'EOF'
BIND_IP=127.0.0.1                            # IP LAN mesin ini kalau nginx ada di mesin lain
ALLOWED_ORIGINS=https://harlins.github.io
GAME_URL=https://harlins.github.io/Typing-of-the-Dead/
EOF
mkdir -p server/data                         # pemiliknya harus UID 1000, atau isi DATA_UID dan DATA_GID
docker compose up -d --build                 # ulangi perintah ini setiap kode server/ berubah
docker compose logs -f                       # lihat log
```

Database tetap di `server/data/` di luar container. Container menyala lagi sendiri setelah crash atau mesin di-restart.

Yang dikirim game: awal permainan, hasil tiap level (tamat, gugur, atau keluar, dengan WPM, akurasi, dan lama main), jenis
perangkat, dan pemasangan. Perangkat dikenali dari ID acak; nama pemain hanya ikut di papan skor. Skor dan statistik yang
gagal terkirim disimpan di browser dan dicoba lagi saat kembali online.

Yang perlu diingat saat membaca dashboard:

- **Dashboard terbuka untuk umum**, termasuk nama di leaderboard. Tambahkan `auth_basic` di nginx pada `location = /totd` kalau perlu ditutup.
- Satu perangkat berarti satu browser atau aplikasi. iOS tidak melaporkan pemasangan, jadi dihitung saat aplikasinya pertama dibuka.
- Data dihitung di browser, jadi server hanya bisa menolak nilai yang tidak wajar dan membatasi kiriman per IP.
  Orang yang paham teknis tetap bisa mengirim data palsu.

## Hosting

- **GitHub Pages**: gratis untuk repo public; repo private butuh paket berbayar. Workflow `.github/workflows/pages.yml`
  sudah siap: pilih *Settings → Pages → Source: GitHub Actions*.
- **Vercel**: paket Hobby bisa memakai repo private untuk proyek nonkomersial. Vite terdeteksi otomatis.

## Struktur

```
src/engine   renderer WebGL2, mesh, partikel, audio sintetis
src/game     aturan ketik, kata, zombie, stage, cerita, analitik
src/ui       HUD, menu, dan halaman kemajuan
server       skor, statistik, dan dashboard (Node + SQLite bawaan)
public       manifest dan ikon PWA
tests        tes otomatis
```

Menambah kata: `src/game/words.ts`. Mengatur gelombang zombie dan bos: `src/game/stages.ts`. Mengubah cerita: `src/game/story.ts`.

## Rencana

- **Mode hitungan**: menembak dengan mengetik hasil penjumlahan, pengurangan, perkalian, dan pembagian.
  `TypingEngine` sudah memisahkan teks yang tampil (`label`) dari tombol yang diketik (`keys`), jadi soal `3 × 4`
  cukup memakai `keys: "12"`. Yang perlu ditambah: tombol angka di `Game.onKey`, `toKeys` yang menerima angka,
  dan pembuat soal pengganti `WordPicker`.
