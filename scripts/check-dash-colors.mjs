#!/usr/bin/env node
// Colour guard: client/src/**/*.tsx may only use theme tokens, not raw Tailwind palette classes or hex values.
// Files in scripts/dash-colors-allowlist.json are still to be migrated. Run with --write-allowlist to regenerate.
import { readdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'client/src');
const allowlistPath = join(root, 'scripts/dash-colors-allowlist.json');

const PALETTE = /\b(bg|text|border|from|to|via|ring|fill|stroke)-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|white|black)(-\d{2,3})?\b/;
const HEX = /#[0-9a-fA-F]{3,8}\b/;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : full.endsWith('.tsx') ? [full] : [];
  });
}

const offences = new Map();
for (const file of walk(srcDir)) {
  const rel = relative(root, file).split('\\').join('/');
  readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    const m = line.match(PALETTE) ?? line.match(HEX);
    if (m) {
      if (!offences.has(rel)) offences.set(rel, []);
      offences.get(rel).push(`${rel}:${i + 1} ${m[0]}`);
    }
  });
}

if (process.argv.includes('--write-allowlist')) {
  writeFileSync(allowlistPath, JSON.stringify([...offences.keys()].sort(), null, 2) + '\n');
  console.log(`Wrote ${offences.size} files to ${relative(root, allowlistPath)}`);
  process.exit(0);
}

const allowed = new Set(JSON.parse(readFileSync(allowlistPath, 'utf8')));
for (const file of allowed) if (!existsSync(join(root, file))) console.warn(`warning: allowlisted file no longer exists: ${file}`);

const failures = [...offences].filter(([file]) => !allowed.has(file)).flatMap(([, lines]) => lines);
if (failures.length) {
  console.error(failures.join('\n'));
  console.error(`\nFAIL: ${failures.length} raw colour(s) outside the allowlist. Use theme tokens (bg-card, text-brand, text-danger…), not palette classes or hex.`);
  process.exit(1);
}
console.log(`PASS: no raw colours outside the allowlist (${allowed.size} files still allowed).`);
