/**
 * Alamat API server, diatur saat build lewat VITE_SCORE_API (lihat .env.production).
 * Kosong berarti game berjalan tanpa server: papan skor lokal, tanpa statistik.
 */
export const API = (import.meta.env.VITE_SCORE_API ?? '').replace(/\/$/, '');

export async function call(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(API + path, { ...init, signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  return res;
}

/**
 * Kirim JSON. true = urusan selesai (diterima, atau isinya memang ditolak server);
 * false = coba lagi nanti: offline, terlalu sering, atau server belum dipasang (404/502).
 */
export async function post(path: string, body: unknown): Promise<boolean> {
  try {
    // keepalive: kiriman terakhir tetap jalan walau halamannya sedang ditutup.
    await call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true });
    return true;
  } catch (err) {
    return [400, 413, 422].includes((err as { status?: number }).status ?? 0);
  }
}
