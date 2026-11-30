// Screenshot diff: prototype capture vs app capture.
//   node scripts/design-diff/diff.mjs <expected.png> <actual.png> [--out diff.png] [--max 2]
//   node scripts/design-diff/diff.mjs --selftest
import assert from 'node:assert/strict';
import { compare } from './compare.mjs';

if (process.argv[2] === '--selftest') {
  const { PNG } = await import('pngjs');
  const blank = () => { const png = new PNG({ width: 40, height: 40 }); png.data.fill(255); return png; };
  const same = compare(blank(), blank());
  assert.equal(same.percent, 0, 'identical images differ');
  const changed = blank();
  for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) changed.data.set([0, 0, 0, 255], (y * 40 + x) * 4);
  const diff = compare(blank(), changed);
  assert.ok(diff.percent > 0, 'a changed 10x10 block was not detected');
  console.log(`selftest ok: identical 0%, changed block ${diff.percent.toFixed(2)}%`);
  process.exit(0);
}

const [expectedPath, actualPath] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !all[i - 1]?.startsWith('--'));
if (!expectedPath || !actualPath) {
  console.error('usage: diff.mjs <expected.png> <actual.png> [--out diff.png] [--max 2] | --selftest');
  process.exit(2);
}
const flag = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const fs = await import('node:fs');
const { PNG } = await import('pngjs');
const result = compare(PNG.sync.read(fs.readFileSync(expectedPath)), PNG.sync.read(fs.readFileSync(actualPath)));
const out = flag('--out');
if (out) fs.writeFileSync(out, PNG.sync.write(result.output));
const max = Number(flag('--max', '2'));
console.log(`${result.percent.toFixed(2)}% of pixels differ (${result.mismatched}); limit ${max}%`);
process.exit(result.percent > max ? 1 : 0);
