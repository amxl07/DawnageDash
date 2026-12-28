import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

/**
 * What the dashboard's page may load and where it may send data (its Content-Security-Policy). A script that gets into the page some
 * other way doesn't run, and data can go to this site and to the project's own Supabase address only.
 *
 * The build writes it into the page, not vercel.json: only the build knows VITE_SUPABASE_URL, the address the app itself uses.
 * vercel.json holds what a page can't say about itself, such as that no other site may show it in a frame.
 *
 * Something new from another address (a font, a video, an error service) needs its address here, or the browser refuses it.
 */
export function pagePolicy(supabaseUrl: string | undefined, inlineScripts: string[]): string {
  const data = supabaseUrl ? new URL(supabaseUrl).origin : '';
  return [
    "default-src 'self'",
    ["script-src 'self'", ...inlineScripts.map((code) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`)].join(' '),
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",   // menus and dialogs add a <style> while they are open
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",   // a client's picture is at whatever address their sign-up gave
    ["connect-src 'self'", ...(data ? [data, data.replace(/^http/, 'ws')] : [])].join(' '),
    'frame-src https://www.youtube.com',
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ');
}

/** The page with its policy directly after the charset, before everything the policy covers. */
export function withPolicy(html: string, supabaseUrl: string | undefined): string {
  const charset = /<meta charset="[^"]+"\s*\/?>/i;
  if (!charset.test(html)) throw new Error('index.html has no <meta charset>, after which its Content-Security-Policy goes');
  const inline = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), ([, code]) => code);
  return html.replace(charset, (tag) => `${tag}\n    <meta http-equiv="Content-Security-Policy" content="${pagePolicy(supabaseUrl, inline)}">`);
}

/**
 * The page says which commit it was built from, for the reports of problems (client/src/lib/problems.ts). It isn't in the code, because
 * then every release would rename every file. Without a commit, as on somebody's own computer, the page stays as it is.
 */
export const withVersion = (html: string, commit: string | undefined): string =>
  (/^[0-9a-f]{7,40}$/.test(commit ?? '') ? html.replace('</head>', () => `  <meta name="app-version" content="${commit!.slice(0, 7)}">\n  </head>`) : html);

/** Only for a build: the development server adds inline scripts of its own. */
export function pagePolicyPlugin(): Plugin {
  let supabaseUrl: string | undefined;
  return {
    name: 'page-policy',
    apply: 'build',
    configResolved(config) { supabaseUrl = config.env.VITE_SUPABASE_URL; },
    transformIndexHtml: { order: 'post', handler: (html) => withVersion(withPolicy(html, supabaseUrl), process.env.VERCEL_GIT_COMMIT_SHA) },
  };
}
