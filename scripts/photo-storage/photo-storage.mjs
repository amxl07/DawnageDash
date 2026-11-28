// Progress-photo storage maintenance: local backup, orphan sweep, in-place re-encode.
// Run from the repo root (reads .env: VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY).
// First time: npm install --prefix scripts/photo-storage
//   node scripts/photo-storage/photo-storage.mjs selftest
//   node scripts/photo-storage/photo-storage.mjs backup   <dir>                    # download every object + manifest
//   node scripts/photo-storage/photo-storage.mjs orphans  <dir> [--delete]         # unreferenced objects (dry run by default)
//   node scripts/photo-storage/photo-storage.mjs reencode <dir> [--write] [--limit N] [--min-bytes N]
//   node scripts/photo-storage/photo-storage.mjs verify   <dir>                    # rewritten objects == reencode(backup)
// Destructive commands only touch an object whose bytes in <dir> match the manifest and the live size.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const BUCKET = 'progress_photos';
const MAX_EDGE = 1600;
const [cmd, dir, ...flags] = process.argv.slice(2);
const has = (f) => flags.includes(f);
const num = (f, d) => (flags.includes(f) ? Number(flags[flags.indexOf(f) + 1]) : d);
const sha = (b) => createHash('sha256').update(b).digest('hex');
const mb = (n) => `${(n / 1e6).toFixed(1)} MB`;
const objectUrl = (name) => `/storage/v1/object/${BUCKET}/${name.split('/').map(encodeURIComponent).join('/')}`;
// The CDN caches plain object GETs; read-after-write checks must bypass it.
const freshUrl = (name) => `/storage/v1/object/authenticated/${BUCKET}/${name.split('/').map(encodeURIComponent).join('/')}?v=${Date.now()}`;

let conn;
function connection() {
  if (conn) return conn;
  try { process.loadEnvFile(path.resolve(import.meta.dirname, '../../.env')); } catch {}
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Need VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env');
  return (conn = { url, auth: { apikey: key, Authorization: `Bearer ${key}` } });
}

async function api(method, route, { json, body, headers = {}, binary = false } = {}) {
  const { url, auth } = connection();
  const wait = (attempt) => new Promise((r) => setTimeout(r, 2000 * attempt));
  for (let attempt = 1; ; attempt++) {
    let res;
    try {
      res = await fetch(url + route, {
        method,
        headers: { ...auth, ...(json ? { 'content-type': 'application/json' } : {}), ...headers },
        body: json ? JSON.stringify(json) : body,
        signal: AbortSignal.timeout(60_000), // a hung socket becomes a retry
      });
    } catch (error) { // network drop/timeout; every call here is safe to repeat
      if (attempt < 5) { await wait(attempt); continue; }
      throw error;
    }
    if (res.ok) return binary ? Buffer.from(await res.arrayBuffer()) : res.json();
    if (attempt < 5 && (res.status >= 500 || res.status === 429)) { await wait(attempt); continue; }
    throw new Error(`${method} ${route.split('?')[0]} -> ${res.status} ${(await res.text()).slice(0, 200)}`);
  }
}

async function listObjects(prefix = '') {
  const out = [];
  for (let offset = 0; ; offset += 1000) {
    const items = await api('POST', `/storage/v1/object/list/${BUCKET}`, { json: { prefix, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } } });
    for (const it of items) {
      const name = prefix ? `${prefix}/${it.name}` : it.name;
      if (it.id === null) out.push(...(await listObjects(name)));
      else out.push({ name, size: it.metadata?.size, mimetype: it.metadata?.mimetype, created_at: it.created_at });
    }
    if (items.length < 1000) return out;
  }
}

async function rows(table, select) {
  const out = [];
  for (let offset = 0; ; offset += 1000) {
    const page = await api('GET', `/rest/v1/${table}?select=${select}&limit=1000&offset=${offset}`);
    out.push(...page);
    if (page.length < 1000) return out;
  }
}

// Lenient on purpose: anything that looks like a reference protects its object from deletion.
async function references() {
  const refs = new Set();
  const add = (v) => {
    if (typeof v !== 'string' || !v) return;
    let s = v.split('?')[0];
    try { s = decodeURIComponent(s); } catch {}
    const i = s.indexOf(`/${BUCKET}/`);
    refs.add(i >= 0 ? s.slice(i + BUCKET.length + 2) : s);
  };
  for (const r of await rows('weekly_progress_photos', 'front_url,back_url,side_left_url,side_right_url')) Object.values(r).forEach(add);
  for (const r of await rows('progress_photos', 'photo_url')) add(r.photo_url);
  for (const r of await rows('dedupe_backup_2026_11_22', 'row_data')) Object.values(r.row_data ?? {}).forEach(add);
  return refs;
}

async function readManifest() {
  const list = JSON.parse(await fs.readFile(path.join(dir, 'manifest.json'), 'utf8'));
  return new Map(list.map((o) => [o.name, o]));
}

async function backedUpCopy(manifest, o) {
  const saved = manifest.get(o.name);
  if (!saved || saved.size !== o.size) throw new Error(`No matching backup for ${o.name}; run backup first`);
  const buf = await fs.readFile(path.join(dir, o.name));
  if (sha(buf) !== saved.sha256) throw new Error(`Backup copy of ${o.name} is corrupt`);
  return buf;
}

async function pool(items, size, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => { while (next < items.length) await fn(items[next++]); }));
}

export function reencode(buf) {
  return sharp(buf, { failOn: 'none' })
    .rotate() // apply EXIF orientation; output carries no EXIF (GPS, camera data) by default
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
    .keepIccProfile() // keep Display-P3 colours correct
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();
}

async function selftest() {
  const input = await sharp({ create: { width: 3000, height: 2000, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 30 } } })
    .jpeg({ quality: 95 }).withMetadata({ orientation: 6 }).toBuffer();
  const out = await reencode(input);
  const m = await sharp(out).metadata();
  assert(m.format === 'jpeg', 'jpeg out');
  assert(m.width === 1067 && m.height === 1600, `rotated + bounded, got ${m.width}x${m.height}`);
  assert(!m.exif && !m.orientation, 'exif stripped');
  assert(out.length < input.length, 'smaller');
  console.log(`selftest ok: ${input.length} -> ${out.length} bytes, ${m.width}x${m.height}`);
}

async function backup() {
  const objects = await listObjects();
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const manifest = [];
  let fetched = 0;
  await pool(objects, 4, async (o) => {
    const file = path.join(dir, o.name);
    let buf = await fs.readFile(file).catch(() => null);
    if (!buf || buf.length !== o.size) {
      buf = await api('GET', objectUrl(o.name), { binary: true });
      await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
      await fs.writeFile(file, buf, { mode: 0o600 });
      fetched++;
    }
    if (buf.length !== o.size) throw new Error(`Size mismatch for ${o.name}`);
    manifest.push({ ...o, sha256: sha(buf) });
  });
  manifest.sort((a, b) => a.name.localeCompare(b.name));
  await fs.writeFile(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 1), { mode: 0o600 });
  console.log(`backup ok: ${manifest.length} objects, ${mb(manifest.reduce((s, o) => s + o.size, 0))} (${fetched} downloaded now)`);
}

async function orphans() {
  const [objects, refs, manifest] = await Promise.all([listObjects(), references(), readManifest()]);
  const weekAgo = Date.now() - 7 * 864e5;
  const found = objects.filter((o) => !refs.has(o.name) && !o.name.endsWith('.emptyFolderPlaceholder') && Date.parse(o.created_at) < weekAgo);
  console.log(`${objects.length} objects, ${refs.size} references, ${found.length} orphans older than 7 days (${mb(found.reduce((s, o) => s + o.size, 0))})`);
  if (!has('--delete')) return console.log('dry run; add --delete to remove them');
  for (const o of found) await backedUpCopy(manifest, o);
  for (let i = 0; i < found.length; i += 100) {
    await api('DELETE', `/storage/v1/object/${BUCKET}`, { json: { prefixes: found.slice(i, i + 100).map((o) => o.name) } });
  }
  const left = new Set((await listObjects()).map((o) => o.name));
  const stuck = found.filter((o) => left.has(o.name)).length;
  if (stuck) throw new Error(`${stuck} orphans still present after delete`);
  console.log(`deleted ${found.length} orphans`);
}

async function reencodeAll() {
  const [objects, refs, manifest] = await Promise.all([listObjects(), references(), readManifest()]);
  const minBytes = num('--min-bytes', 500_000);
  const todo = objects.filter((o) => refs.has(o.name) && o.size >= minBytes && /\.jpe?g$/i.test(o.name)).slice(0, num('--limit', Infinity));
  const skippedOther = objects.filter((o) => refs.has(o.name) && o.size >= minBytes && !/\.jpe?g$/i.test(o.name)).length;
  const log = path.join(dir, 'reencode-log.jsonl');
  let before = 0, after = 0, done = 0, skipped = 0;
  await pool(todo, 3, async (o) => {
    const orig = await backedUpCopy(manifest, o);
    const out = await reencode(orig);
    const m = await sharp(out).metadata();
    if (Math.max(m.width, m.height) > MAX_EDGE || m.exif) throw new Error(`Bad output for ${o.name}`);
    if (out.length > orig.length * 0.7) { skipped++; return; }
    before += orig.length; after += out.length; done++;
    if (!has('--write')) return;
    await api('PUT', objectUrl(o.name), { body: out, headers: { 'content-type': 'image/jpeg', 'x-upsert': 'true' } });
    const back = await api('GET', freshUrl(o.name), { binary: true });
    if (sha(back) !== sha(out)) throw new Error(`Verify failed for ${o.name}; restore it from ${dir}`);
    await fs.appendFile(log, JSON.stringify({ name: o.name, from: orig.length, to: out.length, at: new Date().toISOString() }) + '\n', { mode: 0o600 });
  });
  console.log(`${has('--write') ? 'rewrote' : 'would rewrite'} ${done} photos: ${mb(before)} -> ${mb(after)} (saves ${mb(before - after)}); ${skipped} not worth it; ${skippedOther} non-JPEG left for manual review`);
}

// Every live object that differs from its backup must hold exactly reencode(backup).
async function verify() {
  const [objects, manifest] = await Promise.all([listObjects(), readManifest()]);
  const changed = objects.filter((o) => manifest.has(o.name) && manifest.get(o.name).size !== o.size);
  let ok = 0;
  await pool(changed, 3, async (o) => {
    const expected = await reencode(await fs.readFile(path.join(dir, o.name)));
    const live = await api('GET', freshUrl(o.name), { binary: true });
    if (sha(live) !== sha(expected)) throw new Error(`Unexpected content in ${o.name}; restore it from ${dir}`);
    ok++;
  });
  const live = objects.reduce((s, o) => s + o.size, 0);
  console.log(`verify ok: ${ok} rewritten objects match; bucket now ${objects.length} objects, ${mb(live)}`);
}

const commands = { selftest, backup, orphans, reencode: reencodeAll, verify };
if (!commands[cmd] || (cmd !== 'selftest' && !dir)) {
  console.error('usage: photo-storage.mjs selftest | backup <dir> | orphans <dir> [--delete] | reencode <dir> [--write] [--limit N] [--min-bytes N] | verify <dir>');
  process.exit(2);
}
await commands[cmd]();
