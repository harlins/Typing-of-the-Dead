import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-900.css';
import './style.css';
import { Renderer } from './engine/renderer';
import { Game } from './game/game';
import { initPwa } from './pwa';

const canvas = document.querySelector<HTMLCanvasElement>('#gl')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

function fail(text: string) {
  const p = document.createElement('p');
  p.className = 'fatal';
  p.textContent = text;
  ui.replaceChildren(p);
}

async function boot() {
  // Huruf peluru dan papan nama dilukis dengan font ini, jadi harus siap dulu.
  await Promise.all([document.fonts.load('48px "Lilita One"'), document.fonts.load('700 16px "Nunito"')]).catch(() => {});
  let r: Renderer;
  try {
    r = new Renderer(canvas);
  } catch (e) {
    console.error(e);
    return fail('Game ini butuh WebGL2. Coba perbarui browser atau nyalakan akselerasi grafis.');
  }
  canvas.addEventListener('webglcontextlost', () => fail('Kartu grafis terputus. Muat ulang halaman untuk main lagi; kemajuanmu tersimpan.'));

  const game = new Game(r, ui);
  if (import.meta.env.DEV) {
    // Untuk tes otomatis: ?manual mematikan loop, frame dimajukan lewat step().
    const step = (seconds: number, draw = true) => {
      r.resize(canvas.clientWidth, canvas.clientHeight);
      for (let t = 0; t < seconds; t += 1 / 60) game.update(1 / 60);
      if (draw) game.render();
    };
    Object.assign(window, { game, step, renderer: r });
    if (new URLSearchParams(location.search).has('manual')) return void game.main();
  }

  let last = performance.now(), slow = 0, frames = 0;
  const frame = (now: number) => {
    const raw = (now - last) / 1000;
    const dt = Math.min(0.05, raw);
    last = now;
    // Turunkan resolusi bertahap kalau rata-rata di bawah ~40 fps.
    if (raw < 0.5) {
      slow += raw;
      if (++frames === 90) {
        if (slow / frames > 0.025 && r.quality > 0.5) r.quality = Math.max(0.5, r.quality - 0.15);
        slow = frames = 0;
      }
    }
    r.resize(canvas.clientWidth, canvas.clientHeight);
    game.update(dt);
    game.render();
    requestAnimationFrame(frame);
  };
  const run = game.main();
  requestAnimationFrame(frame);
  await run;
}

initPwa();
void boot();
