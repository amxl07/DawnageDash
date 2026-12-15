#!/usr/bin/env node
/**
 * After `expo export -p web`: stamp the service worker with this build's id and file list, and check
 * the first-load budget (the JavaScript index.html loads before the first screen).
 *
 *   node scripts/web-postbuild.mjs [dist]          stamp + check (fails over budget)
 *   node scripts/web-postbuild.mjs [dist] --report print sizes only
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

// The first-load budget, about 5% over W1's 3.15 MB raw / 743 KB gzip (before W1: one 7.0 MB file, 1.44 MB gzip).
// Most of it is the stack every screen needs: react-dom, React Native Web, expo-router, Reanimated, gesture handler.
export const BUDGET = { rawBytes: 3_400_000, gzipBytes: 800_000 };

const dist = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'dist';
const reportOnly = process.argv.includes('--report');

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const html = readFileSync(join(dist, 'index.html'), 'utf8');
const initial = [...html.matchAll(/<script[^>]+src="([^"]+\.js)"/g)].map((match) => match[1]);
const sizes = initial.map((src) => {
  const bytes = readFileSync(join(dist, src.replace(/^\//, '')));
  return { src, raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length };
});
const total = sizes.reduce((sum, file) => ({ raw: sum.raw + file.raw, gzip: sum.gzip + file.gzip }), { raw: 0, gzip: 0 });
const allJs = walk(join(dist, '_expo')).filter((file) => file.endsWith('.js'));
const kb = (bytes) => `${(bytes / 1024).toFixed(0)} KB`;

console.log(`First load (${initial.length} scripts): ${kb(total.raw)} raw, ${kb(total.gzip)} gzip. Budget ${kb(BUDGET.rawBytes)} / ${kb(BUDGET.gzipBytes)}.`);
for (const file of sizes) console.log(`  ${file.src}  ${kb(file.raw)}  (${kb(file.gzip)} gzip)`);
console.log(`All JS chunks: ${allJs.length}, ${kb(allJs.reduce((sum, file) => sum + statSync(file).size, 0))} raw.`);

if (!reportOnly) {
  // The design font (Sora) loads only after the JS runs; preloading lets it download alongside the JS.
  const fonts = walk(join(dist, 'assets')).map((file) => `/${relative(dist, file).split('\\').join('/')}`).filter((path) => /\/Sora_[^/]+\.ttf$/.test(path));
  if (fonts.length && !html.includes('rel="preload" as="font"')) {
    const links = fonts.map((href) => `<link rel="preload" as="font" type="font/ttf" crossorigin href="${href}" />`).join('');
    writeFileSync(join(dist, 'index.html'), html.replace('</head>', `${links}</head>`));
    console.log(`Preloading ${fonts.length} font files.`);
  }

  // Precache this build's files so the installed app opens offline: JS, fonts and images, not source maps.
  const precache = walk(dist)
    .map((file) => `/${relative(dist, file).split('\\').join('/')}`)
    .filter((path) => /^\/(_expo\/static|assets|icons)\//.test(path) && !path.endsWith('.map'))
    // Inter is Android's UI font; web uses the system font (src/theme/tokens.ts), so it is never needed here.
    .filter((path) => !/\/Inter_[^/]+\.ttf$/.test(path))
    .sort();
  const build = createHash('sha256').update(html).update(precache.join('\n')).digest('hex').slice(0, 12);
  const swPath = join(dist, 'sw.js');
  const sw = readFileSync(swPath, 'utf8');
  if (!sw.includes('__DAWNAGE_BUILD__')) throw new Error('sw.js was already stamped, or is missing its placeholders.');
  writeFileSync(swPath, sw.replace('__DAWNAGE_BUILD__', build).replace('[/* __DAWNAGE_PRECACHE__ */]', JSON.stringify(precache)));
  console.log(`Service worker: build ${build}, ${precache.length} files precached.`);

  if (total.raw > BUDGET.rawBytes || total.gzip > BUDGET.gzipBytes) {
    console.error('Over the first-load budget.');
    process.exit(1);
  }
}
