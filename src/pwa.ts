/** Pemasangan sebagai aplikasi (PWA), main offline, dan update otomatis. */
import { platformOf, track } from './game/telemetry';
import { persist, save } from './game/storage';

/** Hanya ada di browser berbasis Chromium. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let offer: InstallPromptEvent | null = null;
let accepted = false;

export const isInstalledApp = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

function markInstalled() {
  offer = null;
  if (save.installed) return;
  save.installed = true;
  persist();
  track({ type: 'install' });
}

export function initPwa() {
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // tawarkan lewat tombol di menu, bukan bilah bawaan browser
    offer = e as InstallPromptEvent;
  });
  addEventListener('appinstalled', markInstalled);
  // iOS tidak memberi tahu saat dipasang; pertama kali dibuka sebagai aplikasi dihitung sebagai pemasangan.
  if (isInstalledApp()) markInstalled();
  if (import.meta.env.PROD && location.protocol.startsWith('http')) void startWorker();
}

// ---------------------------------------------------------------- update otomatis

/** Nomor build halaman ini, diisi vite.config.ts. */
const BUILD = '__TOTD_BUILD__';
const CHECK_EVERY = 60_000;

let registration: ServiceWorkerRegistration | null = null;
/** Versi baru yang sudah terunduh lengkap dan tinggal dipakai. */
let next: ServiceWorker | null = null;
let checkedAt = 0;

const buildOf = (w: ServiceWorker) =>
  new Promise<string>((res) => {
    const c = new MessageChannel();
    c.port1.onmessage = (e) => res(String(e.data));
    w.postMessage('build', [c.port2]);
  });

async function downloaded(w: ServiceWorker) {
  // Halaman ini sendiri bisa sudah versi baru (diambil langsung dari jaringan): tidak perlu dimuat ulang.
  if ((await buildOf(w)) === BUILD) w.postMessage('activate');
  else next = w;
}

async function startWorker() {
  try {
    const r = await navigator.serviceWorker.register('./sw.js');
    registration = r;
    checkedAt = Date.now();
    const watch = (w: ServiceWorker | null) =>
      w?.addEventListener('statechange', () => {
        // Tanpa controller berarti ini pemasangan pertama, bukan update.
        if (w.state === 'installed' && navigator.serviceWorker.controller) void downloaded(w);
      });
    if (r.waiting) void downloaded(r.waiting);
    watch(r.installing);
    r.addEventListener('updatefound', () => watch(r.installing));
  } catch {
    // Service worker diblokir (mis. mode privat): game tetap jalan, hanya tidak bisa offline.
  }
}

/** Cek versi baru; kalau ada, browser mengunduhnya di latar belakang. */
export function checkUpdate() {
  if (!registration || Date.now() - checkedAt < CHECK_EVERY) return;
  checkedAt = Date.now();
  registration.update().catch(() => {}); // offline: coba lagi di level berikutnya
}

export const updateReady = () => next !== null;

/** Aktifkan versi baru lalu muat ulang halaman. Panggil hanya saat tidak ada yang bisa hilang. */
export async function applyUpdate(): Promise<never> {
  const w = next!;
  if (w.state === 'installed') {
    const active = new Promise((res) => w.addEventListener('statechange', res));
    w.postMessage('activate');
    await Promise.race([active, new Promise((res) => setTimeout(res, 3000))]);
  }
  location.reload();
  return new Promise<never>(() => {});
}

/** Tombol pasang tampil kecuali sudah terpasang, atau halamannya memang tidak bisa dipasang. */
export function canInstall(): boolean {
  const possible = window.top === window && isSecureContext && location.protocol.startsWith('http') && document.querySelector('link[rel="manifest"]') !== null;
  if (!possible || accepted || isInstalledApp()) return false;
  return offer !== null || !save.installed;
}

/** Buka dialog pasang bawaan browser. Kalau browsernya tidak punya, kembalikan petunjuk manual. */
export async function install(): Promise<string | null> {
  if (offer) {
    const e = offer;
    offer = null; // hanya bisa dipakai sekali
    await e.prompt();
    accepted = (await e.userChoice).outcome === 'accepted';
    return null;
  }
  return {
    ios: 'Buka game ini di Safari, ketuk tombol Bagikan (kotak dengan panah ke atas), lalu pilih Tambah ke Layar Utama.',
    android: 'Buka menu browser (tiga titik), lalu pilih Instal aplikasi atau Tambahkan ke layar utama.',
    web: 'Di Chrome atau Edge, klik ikon pasang di ujung kanan kolom alamat. Di Safari, buka menu File lalu pilih Tambahkan ke Dock.',
  }[platformOf(navigator.userAgent, navigator.maxTouchPoints)];
}
