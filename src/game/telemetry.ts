/**
 * Statistik permainan untuk dashboard server. Tanpa nama pemain: perangkat dikenali
 * dari ID acak di penyimpanan browser. Event mengantre selama offline.
 */
import { API, post } from './api';
import { newId, persist, save } from './storage';

export type Platform = 'android' | 'ios' | 'web';

export type GameEvent = { at: number } & (
  | { type: 'install' }
  | { type: 'play'; run: string; stage: number; difficulty: number; pwa: boolean }
  | {
      type: 'stage'; run: string; stage: number; difficulty: number; outcome: 'clear' | 'dead' | 'quit';
      seconds: number; keys: number; wpm: number; accuracy: number; kills: number; revives: number;
    }
);
type Unsent<T> = T extends unknown ? Omit<T, 'at'> : never;

const BATCH = 50;
const MAX_QUEUE = 300;

/** iPadOS mengaku sebagai Mac; yang membedakan adalah layar sentuhnya. */
export function platformOf(ua: string, touchPoints: number): Platform {
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && touchPoints > 1)) return 'ios';
  return 'web';
}

let sending = false;

export async function flushEvents(): Promise<void> {
  if (!API || sending) return;
  sending = true;
  try {
    while (save.events.length > 0) {
      const batch = save.events.slice(0, BATCH);
      if (!(await post('/events', { client: save.client, platform: platformOf(navigator.userAgent, navigator.maxTouchPoints), events: batch }))) return;
      save.events = save.events.filter((e) => !batch.includes(e));
      persist();
    }
  } finally {
    sending = false;
  }
}

export function track(e: Unsent<GameEvent>) {
  if (!API) return;
  save.client ||= newId();
  save.events = [...save.events, { ...e, at: Date.now() } as GameEvent].slice(-MAX_QUEUE);
  persist();
  void flushEvents();
}
