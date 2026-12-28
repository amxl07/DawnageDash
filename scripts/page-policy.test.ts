import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { pagePolicy, withPolicy, withVersion } from './page-policy';

const URL_OF_DATA = 'https://project-ref.supabase.co';
const rule = (policy: string, name: string) => policy.split('; ').find((part) => part.split(' ')[0] === name)?.split(' ').slice(1);
const hash = (code: string) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`;

test('data goes to the project’s own address only, over https and the live socket', () => {
  assert.deepEqual(rule(pagePolicy(URL_OF_DATA, []), 'connect-src'), ["'self'", URL_OF_DATA, 'wss://project-ref.supabase.co']);
  // A path, a slash at the end or a port is not part of the host.
  assert.deepEqual(rule(pagePolicy(`${URL_OF_DATA}/`, []), 'connect-src'), ["'self'", URL_OF_DATA, 'wss://project-ref.supabase.co']);
  assert.deepEqual(rule(pagePolicy('http://localhost:54321', []), 'connect-src'), ["'self'", 'http://localhost:54321', 'ws://localhost:54321']);
});

test('without an address nothing but the site itself is allowed', () => {
  assert.deepEqual(rule(pagePolicy(undefined, []), 'connect-src'), ["'self'"]);
  assert.deepEqual(rule(pagePolicy('', []), 'connect-src'), ["'self'"]);
});

test('scripts: the site’s own files and the ones named by their contents, never any inline script or eval', () => {
  const scripts = rule(pagePolicy(URL_OF_DATA, ['one()', 'two()']), 'script-src');
  assert.deepEqual(scripts, ["'self'", hash('one()'), hash('two()')]);
  assert.doesNotMatch(pagePolicy(URL_OF_DATA, []), /unsafe-eval|\*/);
});

test('what is not named is refused: plugins, a changed base address, forms sent elsewhere', () => {
  const policy = pagePolicy(URL_OF_DATA, []);
  assert.deepEqual(rule(policy, 'default-src'), ["'self'"]);
  assert.deepEqual(rule(policy, 'object-src'), ["'none'"]);
  assert.deepEqual(rule(policy, 'base-uri'), ["'none'"]);
  assert.deepEqual(rule(policy, 'form-action'), ["'self'"]);
});

test('the page carries the policy before anything it covers, and its inline script keeps running', () => {
  const page = readFileSync('client/index.html', 'utf8');
  const inline = /<script>([\s\S]*?)<\/script>/.exec(page)![1];
  const html = withPolicy(page, URL_OF_DATA);
  assert.equal(html.match(/http-equiv="Content-Security-Policy"/g)?.length, 1);
  assert.ok(html.includes(hash(inline)));
  const at = html.indexOf('Content-Security-Policy');
  for (const covered of ['<script', '<link', '<title']) assert.ok(at < html.indexOf(covered), covered);
  assert.equal(html.replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/, ''), page);   // nothing else changed
});

test('a page without the place for the policy stops the build', () => {
  assert.throws(() => withPolicy('<html><head></head></html>', URL_OF_DATA), /charset/);
});

test('the headers only a server can send', () => {
  const { headers } = JSON.parse(readFileSync('vercel.json', 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
  const all = Object.fromEntries(headers.filter((h) => h.source === '/(.*)').flatMap((h) => h.headers).map((h) => [h.key, h.value]));
  assert.equal(all['X-Frame-Options'], 'DENY');
  assert.equal(all['Content-Security-Policy'], "frame-ancestors 'none'");   // the rest is in the page: only the build knows the data address
  assert.equal(all['X-Content-Type-Options'], 'nosniff');
  assert.equal(all['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.equal(all['Permissions-Policy'], 'camera=(), microphone=(), geolocation=()');
});

test('the page says which version it is, in the page and not in the code, or every release would rename every file', () => {
  const page = readFileSync('client/index.html', 'utf8');
  const html = withVersion(page, '0a1b2c3d4e5f60718293a4b5c6d7e8f901234567');
  assert.match(html, /<meta name="app-version" content="0a1b2c3">\s*<\/head>/);
  assert.equal(html.replace(/\s*<meta name="app-version" content="0a1b2c3">/, '').replace(/\s/g, ''), page.replace(/\s/g, ''));
  // Built somewhere without a commit, or with something else in its place: the page is as it was.
  for (const none of [undefined, '', 'main', '"><script>']) assert.equal(withVersion(page, none), page);
});
