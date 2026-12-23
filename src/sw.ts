/**
 * Service worker: game bisa dibuka tanpa internet, dan versi baru diunduh di latar belakang.
 * Ditulis ke dist/sw.js oleh vite.config.ts, yang juga mengisi nomor build.
 * Versi baru menunggu sampai game memintanya aktif (lihat src/pwa.ts), jadi permainan tidak terputus.
 */
const sw = self as unknown as ServiceWorkerGlobalScope;
const BUILD = '__TOTD_BUILD__';
const PREFIX = 'typing-of-the-dead-';
const CACHE = PREFIX + BUILD;
const PAGE = './';
const FILES = ['./manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/apple-touch-icon.png'];
const PATIENCE = 4000;

const pathOf = (file: string) => new URL(file, sw.registration.scope).pathname;

async function download() {
  // 'reload' melewati cache HTTP; GitHub Pages menyuruh browser menyimpan halaman 10 menit.
  const page = await fetch(PAGE, { cache: 'reload' });
  // CDN bisa sebentar menyajikan sw.js baru dengan halaman lama. Gagalkan saja; pengecekan berikutnya mencoba lagi.
  if (!page.ok || !(await page.clone().text()).includes(BUILD)) throw new Error('halaman belum sama versinya');
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
  await cache.put(PAGE, page);
}

sw.addEventListener('install', (e) => e.waitUntil(download()));

sw.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))).then(() => sw.clients.claim()));
});

sw.addEventListener('message', (e) => {
  if (e.data === 'build') e.ports[0].postMessage(BUILD);
  else if (e.data === 'activate') void sw.skipWaiting();
});

/** Versi terbaru dari jaringan; versi tersimpan kalau offline atau jaringannya terlalu lambat. */
async function page(e: FetchEvent): Promise<Response> {
  const saved = await caches.match(PAGE, { cacheName: CACHE });
  const fresh = fetch(e.request, { cache: 'no-cache' });
  if (!saved) return fresh;
  const late = new Promise<Response>((res) => setTimeout(() => res(saved), PATIENCE));
  return Promise.race([fresh.then((r) => (r.status >= 500 ? saved : r)).catch(() => saved), late]);
}

sw.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== sw.location.origin) return;
  // Hanya berkas game sendiri. API dan halaman lain di domain yang sama tidak disentuh.
  if (url.pathname === pathOf(PAGE) || url.pathname === pathOf('./index.html')) e.respondWith(page(e));
  else if (FILES.some((f) => pathOf(f) === url.pathname)) e.respondWith(caches.match(e.request, { cacheName: CACHE }).then((r) => r ?? fetch(e.request)));
});
