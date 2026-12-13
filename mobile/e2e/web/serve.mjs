/** Serves a web export the way mobile/vercel.json does: real files, then index.html for app routes. */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { createGzip } from 'node:zlib';

const root = resolve(process.argv[2] ?? 'dist-web');
const port = Number(process.argv[3] ?? 4173);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.map': 'application/json' };

createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url ?? '/', 'http://local').pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = join(root, path);
  const isFile = existsSync(file) && statSync(file).isFile();
  if (!isFile) {
    // Like the Vercel rewrite: build files that are missing are real 404s; everything else is the app.
    if (/^\/(_expo|assets|icons)\//.test(path)) { response.writeHead(404).end(); return; }
    file = join(root, 'index.html');
  }
  // Compressed like Vercel (which sends Brotli, a little smaller), so first-load timings are realistic.
  const compress = /\.(js|html|json|webmanifest|map)$/.test(file) && /\bgzip\b/.test(request.headers['accept-encoding'] ?? '');
  response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', ...(compress ? { 'content-encoding': 'gzip' } : {}) });
  (compress ? createReadStream(file).pipe(createGzip()) : createReadStream(file)).pipe(response);
}).listen(port, '127.0.0.1', () => console.log(`Serving ${root} on http://127.0.0.1:${port}`));
