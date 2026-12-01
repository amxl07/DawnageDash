// Capture the Figma Make prototype at iPhone size (390x844 @2x) for screenshot diffs.
//   node scripts/design-diff/capture-prototype.mjs --out <dir> [--source <DawnageAPP>] [--theme light|dark] [--only <name>]
// Works on a scratch COPY (never the original): patches URL params for theme/entry/preview state,
// builds with Vite, serves dist locally and drives the installed Chrome with puppeteer-core.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const source = path.resolve(arg('--source', '/Users/manojthomas/Documents/DAWNAGE/DawnageAPP'));
const out = path.resolve(arg('--out', 'design-captures'));
const work = path.resolve(arg('--work', path.join(os.tmpdir(), 'dawnage-design-capture')));
const themes = arg('--theme') ? [arg('--theme')] : ['light', 'dark'];
const only = arg('--only');
const chrome = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const { states } = JSON.parse(fs.readFileSync(new URL('./states.json', import.meta.url), 'utf8'));

// 1. Scratch copy with URL-param initialisers (the prototype has no UI for preview states).
const app = path.join(work, 'app');
fs.rmSync(app, { recursive: true, force: true });
fs.cpSync(source, app, { recursive: true, filter: (p) => !/[/\\](node_modules|\.git)([/\\]|$)/.test(p) && !p.endsWith('pnpm-lock.yaml') });
const appFile = path.join(app, 'src/App.tsx');
let code = fs.readFileSync(appFile, 'utf8');
const param = (name) => `new URLSearchParams(location.search).get('${name}')`;
for (const [from, to] of [
  ["useState<'light'|'dark'>('light')", `useState<'light'|'dark'>(()=>${param('theme')}==='dark'?'dark':'light')`],
  ["useState<'auth'|'setup'|'app'>('auth')", `useState<'auth'|'setup'|'app'>(()=>(${param('entry')} as 'auth'|'setup'|'app')||'auth')`],
  ["useState<PreviewState>('normal')", `useState<PreviewState>(()=>(${param('state')} as PreviewState)||'normal')`],
]) {
  if (!code.includes(from)) throw new Error(`prototype changed; patch point not found: ${from}`);
  code = code.replace(from, to);
}
fs.writeFileSync(appFile, code);

// 2. Build once (npm install reuses the scratch node_modules between runs).
fs.mkdirSync(work, { recursive: true });
execFileSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: app, stdio: 'inherit' });
execFileSync('npx', ['vite', 'build'], { cwd: app, stdio: 'inherit' });

// 3. Static server for dist.
const dist = path.join(app, 'dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const file = path.join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  const target = fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(dist, 'index.html');
  res.writeHead(200, { 'content-type': types[path.extname(target)] ?? 'application/octet-stream' });
  fs.createReadStream(target).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/`;

// 4. Capture.
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  for (const state of states.filter((s) => !only || s.name === only)) {
    for (const theme of themes) {
      await page.goto(`${base}?${new URLSearchParams({ ...state.params, theme })}`, { waitUntil: 'networkidle0' });
      await page.evaluate(() => document.fonts.ready);
      for (const step of state.steps) {
        if (step.click) await page.click(step.click);
        if (step.wait) await new Promise((r) => setTimeout(r, step.wait));
      }
      await new Promise((r) => setTimeout(r, 550)); // let sheet-up / question-in finish
      const file = path.join(out, `${state.name}-${theme}.png`);
      await page.screenshot({ path: file });
      console.log(`captured ${path.relative(process.cwd(), file)}`);
    }
  }
} finally {
  await browser.close();
  server.close();
}
