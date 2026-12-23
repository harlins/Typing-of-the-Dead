import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import { type Plugin, defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * Tulis service worker sebagai berkas terpisah dan isi nomor build di halaman dan service worker.
 * Nomornya sidik jari seluruh isi dist: build yang isinya sama tidak memicu update di perangkat pemain.
 */
const serviceWorker = (): Plugin => ({
  name: 'service-worker',
  apply: 'build',
  writeBundle({ dir }) {
    const out = dir!, sw = join(out, 'sw.js'), page = join(out, 'index.html');
    writeFileSync(sw, stripTypeScriptTypes(readFileSync('src/sw.ts', 'utf8')));
    const hash = createHash('sha256');
    for (const f of readdirSync(out, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name)).sort()) hash.update(readFileSync(f));
    const build = hash.digest('hex').slice(0, 12);
    for (const f of [sw, page]) {
      const text = readFileSync(f, 'utf8');
      if (!text.includes('__TOTD_BUILD__')) throw new Error(`penanda build hilang dari ${f}`);
      writeFileSync(f, text.replaceAll('__TOTD_BUILD__', build));
    }
  },
});

// Game-nya satu file HTML mandiri: bisa dibuka langsung tanpa server.
// Berkas lain di dist (sw.js, manifest, ikon) hanya untuk pemasangan sebagai aplikasi.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile(), serviceWorker()],
  build: { target: 'es2022', assetsInlineLimit: 1e8 },
});
