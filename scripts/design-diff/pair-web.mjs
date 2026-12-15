#!/usr/bin/env node
/**
 * Pairs web captures (e2e/web/figma-capture.spec.ts) with the Figma prototype frames, Figma left and ours
 * right, and scores the header strip, the tab-bar strip and the whole screen with pixelmatch.
 *   node scripts/design-diff/pair-web.mjs <captures dir> <output dir>
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { compare } from './compare.mjs';

const [captures, out] = process.argv.slice(2);
const FIGMA = 'mobile/docs/research/2026-11-27-backend-architecture/research_notes/Figma design replication plan/screens';
const PAIRS = { 'auth-signin': 'auth-signin', home: 'home', checkin: 'checkin-history', 'training-plan': 'training-plan', nutrition: 'nutrition', you: 'you' };
// At 2×: the logo header is the top 104 px of CSS (status bar area + header row); the floating tab bar sits in the bottom 120 px.
const HEADER = 104 * 2;
const TABBAR = 120 * 2;

function crop(png, top, height) {
  const part = new PNG({ width: png.width, height });
  PNG.bitblt(png, part, 0, top, png.width, height, 0, 0);
  return part;
}

mkdirSync(out, { recursive: true });
const rows = [];
for (const scheme of ['light', 'dark']) {
  for (const [ours, figma] of Object.entries(PAIRS)) {
    const oursPath = join(captures, `${ours}-${scheme}.png`);
    const figmaPath = join(FIGMA, `${figma}-${scheme}.png`);
    if (!existsSync(oursPath) || !existsSync(figmaPath)) { rows.push({ screen: ours, scheme, missing: true }); continue; }
    const a = PNG.sync.read(readFileSync(figmaPath));
    const b = PNG.sync.read(readFileSync(oursPath));
    const whole = compare(a, b);
    const header = compare(crop(a, 0, HEADER), crop(b, 0, HEADER));
    const tabbar = ours === 'auth-signin' ? null : compare(crop(a, a.height - TABBAR, TABBAR), crop(b, b.height - TABBAR, TABBAR));
    const pair = new PNG({ width: a.width * 2 + 24, height: a.height });
    pair.data.fill(255);
    PNG.bitblt(a, pair, 0, 0, a.width, a.height, 0, 0);
    PNG.bitblt(b, pair, 0, 0, b.width, b.height, a.width + 24, 0);
    writeFileSync(join(out, `${ours}-${scheme}.png`), PNG.sync.write(pair));
    rows.push({ screen: ours, figma, scheme, whole: whole.percent, header: header.percent, tabbar: tabbar?.percent ?? null });
  }
}
const pct = (value) => (value === null || value === undefined ? '—' : `${value.toFixed(1)}%`);
const table = ['| Screen | Figma frame | Theme | Header | Tab bar | Whole screen |', '|---|---|---|---|---|---|',
  ...rows.map((row) => row.missing ? `| ${row.screen} | — | ${row.scheme} | missing | | |` : `| ${row.screen} | ${row.figma} | ${row.scheme} | ${pct(row.header)} | ${pct(row.tabbar)} | ${pct(row.whole)} |`)].join('\n');
writeFileSync(join(out, 'scores.md'), `Pixel mismatch (pixelmatch, threshold 0.1, anti-aliasing ignored). Lower is closer; data differs between the prototype and the fixtures, so whole-screen numbers include content.\n\n${table}\n`);
console.log(table);
