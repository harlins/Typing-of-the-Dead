# Changelog

Format mengikuti [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Game lengkap: lima stage dengan cerita, lima bos, sepuluh jenis zombie, dan tiga tingkat kesulitan.
- Aturan ketik dengan awalan bersama, penguncian target, dan Backspace untuk pindah target.
- Life bar, kotak P3K, tabung gas yang meledak, dan barrel oli yang melambatkan zombie.
- Analitik mengetik: Indeks Ketik, WPM, akurasi, ritme, peta huruf lemah, dan latihan adaptif.
- Papan skor lokal dan server skor opsional (Node + SQLite).
- Dashboard statistik di `/totd`: jumlah permainan, leaderboard, analisis per level, perangkat, dan pemasangan PWA.
- PWA: tombol PASANG di menu awal, main offline, dan update otomatis di antara level tanpa kehilangan permainan.
- Workflow deploy ke GitHub Pages serta contoh konfigurasi nginx dan systemd.
- Kata dan frasa bos diacak setiap permainan, tanpa mengulang kata yang baru muncul.
- Tingkat kesulitan lebih terasa: kata lebih panjang di Normal dan Sulit, zombie lebih cepat di Sulit dan lebih lambat di Mudah.
- Rentang 24 jam terakhir di dashboard, dengan grafik per jam.
- Leaderboard di layar menu, dan papan skor terpisah untuk Mudah, Normal, dan Sulit.
- `Dockerfile` dan `compose.yaml` untuk menjalankan server skor sebagai container.
- Tombol LANJUTKAN: permainan yang terputus bisa diteruskan dari stage terakhir tanpa kehilangan skor.

### Changed
- `GET /totd/api/stats`: `leaderboard` diganti `leaderboards`, satu daftar per tingkat kesulitan.
- Benda lemparan bisa ditangkis di tengah mengetik kata, tanpa kehilangan progres kata itu. Hurufnya langka dan tampil sebagai tombol keyboard.
- Bonus kecepatan per stage naik menjadi WPM × akurasi × 50. Server menghitung ulang skor lama secara otomatis kalau hasil per stage-nya tersimpan.
- WPM, akurasi, dan indeks di papan skor kini rata-rata semua stage, bukan stage terakhir.
