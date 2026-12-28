// What went wrong in the dashboard, told to the database so that an admin finds out (the page "Problems"). A report never gets in the
// way: nothing waits for it, and one that fails is silent. It is told only for a coach or an admin.
import { answered } from "@/lib/refusal";

/** page: it couldn't be shown. script: an error nobody handled. refused: the database said no. */
export type ProblemKind = "page" | "script" | "refused";
export interface Problem {
  kind: ProblemKind;
  /** Without anybody's id: /clients/:id/nutrition */
  page: string;
  /** The address as it was. */
  path: string;
  message: string;
  detail: string | null;
  version: string | null;
}
/** Answers false when the database can't take reports yet. */
type Send = (problem: Problem) => Promise<boolean>;

const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;
const inName = (quoted: string) => /^(?:[\w.$-]*|\[object \w+\]|.)$/.test(quoted);   // a name in the code or in the database, or one sign: not what somebody typed
/** Takes out what could say who somebody is: ids, email addresses, long numbers, and quoted values. */
export function withoutPersonal(text: string): string {
  return text.slice(0, 5000)
    .replace(UUID, "[id]")
    .replace(/[\w.+%-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]")
    .replace(/“[^”]*”/g, "“…”")
    .replace(/"([^\n]*)"(?=(?:\.\.\.)? is not valid JSON)/g, (whole, quoted) => (/^(?:undefined|null|NaN|\[object \w+\])$/.test(quoted) ? whole : '"…"'))
    .replace(/: "(?!(?:undefined|null|NaN)?")[^"]*"/g, ': "…"')
    .replace(/(policy )?"([^"]*)"/g, (whole, policy, quoted) => (policy || inName(quoted) ? whole : '"…"'))
    .replace(/(^|\W)'([^'\n]*)'(?!\w)/g, (whole, before, quoted) => (inName(quoted) ? whole : `${before}'…'`))
    .replace(/\)=\([^)]*\)/g, ")=(…)")
    // A place in a file (:41:1234567) isn't anybody's number.
    .replace(/(\.js:\d+:\d+)|\+?\b\d(?:[ ().-]{0,2}\d){5,}\b/g, (_, place) => place ?? "[number]");
}

/** The page of an address. Every page has plain words for its address, so anything else in it is somebody's or something's id. */
export function pageOf(path: string): string {
  const parts = path.split("/").filter(Boolean);
  return `/${parts.map((part, i) => (/^[a-z][a-z-]*$/.test(part) && !(i === 1 && parts[0] === "clients") ? part : ":id")).join("/")}`;
}

/** The connection, a release that took the old files away, and what browsers say about nothing in particular. */
const NOISE = /^(?:Abort|Timeout)Error: |failed to fetch|networkerror|^(?:\w+: )?load failed|network connection was lost|connection appears to be offline|importing a module script failed|error loading dynamically imported module|is not a valid javascript mime type|unable to preload css|resizeobserver loop|^(?:\w+: )?script error\.?$/i;
const EXTENSION = /\b(?:chrome|moz|safari|safari-web)-extension:|webkit-masked-url/;
/** The app handles these itself, or they aren't about it. */
const HANDLED = new Set(["AbortError", "TimeoutError", "TimedOut", "PageCodeMissing"]);
/** The database lost its own connection, is starting or stopping, or the request was given up (20). A page can throw on what it was told. */
const NO_CONNECTION = /^(?:08|57P|PGRST0|20$)/;
/** The pages expect these and say what to do: it is already there, exactly one row, a save function's own words, and a running plan that changed. */
const EXPECTED = new Set(["23505", "22023", "55000", "PGRST116"]);

interface Thrown { name?: unknown; message?: unknown; stack?: unknown; code?: unknown; __isAuthError?: unknown }
/** `from`: the file it came from, if the browser said so. */
export function isFault(error: unknown, from = ""): boolean {
  if (error === null || error === undefined) return false;
  const thrown = (typeof error === "object" ? error : { message: String(error) }) as Thrown;
  if (thrown.__isAuthError || HANDLED.has(String(thrown.name)) || NO_CONNECTION.test(String(thrown.code ?? "")) || NOISE.test(String(thrown.message ?? "")) || EXTENSION.test(`${from} ${String(thrown.stack ?? "")}`)) return false;
  // What the database client hands on without a code came from a server on the way: the site is down.
  if (typeof error === "object" && !(error instanceof Error) && thrown.message && !thrown.code) return false;
  return !answered(error) || EXPECTED.has(String(thrown.code));   // any other refusal was noticed when its answer came in
}

const here = (): string => globalThis.location?.pathname ?? "/";
const version = (): string | null => globalThis.document?.querySelector('meta[name="app-version"]')?.getAttribute("content") ?? null;

function wordsOf(error: unknown): { message: string; detail: string | null } {
  if (error instanceof Error) {
    const stack = error.stack?.split(globalThis.location?.origin ?? "\0").join("");
    return { message: withoutPersonal(`${error.name}: ${error.message}`), detail: stack ? withoutPersonal(stack) : null };
  }
  if (typeof error !== "object" || error === null) return { message: withoutPersonal(String(error)), detail: null };
  const { code, message } = error as Thrown;
  // Only the names of what is in it: the values could be a client's.
  return { message: message ? `${code ? `${String(code)} ` : ""}${withoutPersonal(String(message))}` : withoutPersonal(`An object with: ${Object.keys(error).slice(0, 10).join(", ")}`), detail: null };
}

const MINUTE = 60_000, AN_HOUR = 60 * MINUTE;
const MOST_AN_HOUR = 20, MOST_WAITING = 10;
/** undefined: it isn't known yet who is signed in. null: nobody to report for. */
let send: Send | null | undefined;
let waiting: Problem[] = [];
const lastSent = new Map<string, number>();
let sentAt: number[] = [];

function notice(problem: Problem): void {
  if (send === null) return;
  if (send === undefined) {
    if (waiting.length < MOST_WAITING) waiting.push(problem);
    return;
  }
  const now = Date.now();
  const same = [problem.kind, problem.page, problem.message.replace(/\d+/g, "0")].join("\n");
  sentAt = sentAt.filter((at) => now - at < AN_HOUR);
  if (sentAt.length >= MOST_AN_HOUR || now - (lastSent.get(same) ?? -Infinity) < MINUTE) return;
  lastSent.set(same, now);
  sentAt.push(now);
  const to = send;
  to(problem).then((taken) => { if (!taken && send === to) send = null; }, () => {});
}

/** Whom to report through: a sender for a coach or an admin, null for anybody else, undefined while that isn't known. */
export function sendProblems(to: Send | null | undefined): void {
  send = to;
  if (to === undefined) return;
  const told = waiting;
  waiting = [];
  told.forEach(notice);
}

export function noticeProblem(kind: "page" | "script", error: unknown): void {
  try {
    if (isFault(error)) notice({ kind, page: pageOf(here()), path: here(), ...wordsOf(error), version: version() });
  } catch { /* what can't be told isn't worth a second problem */ }
}

/**
 * For errors that a list or a save hands to its page, which then only says that it didn't work. A programming error among them is a
 * fault; the app's own words, and what the database refused, are not.
 */
export function noticeHidden(error: unknown): void {
  if ([TypeError, ReferenceError, RangeError, SyntaxError].some((type) => error instanceof type)) noticeProblem("script", error);
}

async function noticeRefused(reply: Response, input: RequestInfo | URL, init: RequestInit | undefined, path: string): Promise<void> {
  const { pathname } = new URL(input instanceof Request ? input.url : String(input));
  if (reply.status === 401 || !pathname.startsWith("/rest/v1/") || pathname.endsWith("/rpc/report_problem")) return;
  const error = await reply.clone().json() as { code?: string; message?: string };
  if (!answered(error) || EXPECTED.has(error.code!)) return;
  const method = init?.method ?? (input instanceof Request ? input.method : "GET");
  notice({ kind: "refused", page: pageOf(path), path, message: `${error.code} ${withoutPersonal(error.message ?? "")}`, detail: `${method} ${pathname} (${reply.status})`, version: version() });
}

/** The database client's own fetch: notices what the database refuses, whichever page asked. The one who asked gets the answer as it is. */
export function watchedFetch(ask: typeof fetch): typeof fetch {
  return async (input, init) => {
    const path = here();
    const reply = await ask(input, init);
    if (!reply.ok) noticeRefused(reply, input, init, path).catch(() => {});   // an answer that isn't the database's
    return reply;
  };
}

/** Errors and rejected promises that nobody handled. */
export function watchForErrors(target: Window): void {
  target.addEventListener("error", ({ error, message, filename }) => { if (isFault(error ?? message, filename)) noticeProblem("script", error ?? message); });
  target.addEventListener("unhandledrejection", ({ reason }) => noticeProblem("script", reason));
}
