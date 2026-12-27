import { lazy, type ComponentType } from "react";
import { messageWaiting } from "@/hooks/use-toast";
import { onThisPage } from "@/lib/leave-guard";
import { noticeProblem } from "@/lib/problems";
import { queryClient } from "@/lib/queryClient";
import { withinTime } from "@/lib/time-limit";
import { workGoing } from "@/lib/work-going";

const RELOADED_AT = "dawnage-reloaded-at";
/** After one reload, the next may come this much later. A file that stays away never makes a loop. */
const QUIET_MS = 5 * 60_000;

/** How the site is doing: no answer at all, an answer that isn't the app, or fine. */
type Site = "offline" | "trouble" | "fine";
const askSite = (): Promise<Site> =>
  withinTime(5000, (signal) => fetch("/", { method: "HEAD", cache: "no-store", signal })).then((r) => (r.ok ? "fine" : "trouble"), () => "offline");

/** The code of a page couldn't be loaded, and reloading by itself wasn't right. When the site is fine, there is a new version of it. */
export class PageCodeMissing extends Error {
  constructor(readonly site: Site) { super("Couldn't load the code of this page"); this.name = "PageCodeMissing"; }
}

/** What a reload would take away: work on its way, a message that waits to be read, or changes that only this tab holds. */
function somethingToLose(): boolean {
  if (workGoing() || queryClient.isMutating() > 0 || messageWaiting()) return true;
  // Whoever warns the coach before the tab closes would do so now.
  const closing = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(closing);
  return closing.defaultPrevented;
}

/** True once per QUIET_MS. Never when the browser can't remember it. */
function firstReload(): boolean {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT) ?? 0) < QUIET_MS) return false;
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
    return true;
  } catch { return false; }
}

/**
 * A page of the app, whose code loads when it is first opened. A release renames those files, so a tab that was open before it can't
 * load them any more. Then the app reloads by itself, once, and the page the coach asked for opens (T12-20). Where that could lose
 * something, or doesn't help, PageBoundary shows a message with a Reload button instead.
 */
export function lazyPage<P>(load: () => Promise<{ default: ComponentType<P> }>) {
  return lazy(async () => {
    const stillHere = onThisPage();
    try { return await load(); } catch (error) {
      console.error(error);
      noticeProblem("page", error);   // code that came and doesn't run; not a file that a release or the connection took away
      const site = await askSite();
      if (site !== "fine" || !stillHere() || somethingToLose() || !firstReload()) throw new PageCodeMissing(site);
      window.location.reload();
      return new Promise<never>(() => {});   // the loading sign stays until the page goes
    }
  });
}

/**
 * For a page that couldn't open without a connection: calls back once there is one again, unless the app could reload by itself,
 * which opens the page. That needs a connection that comes back each time, so it can't go round in circles.
 */
export function whenBackOnline(onBack: () => void): () => void {
  let waiting = true;
  const online = async () => {
    if ((await askSite()) !== "fine" || !waiting) return;
    if (somethingToLose()) onBack(); else window.location.reload();
  };
  window.addEventListener("online", online);
  return () => { waiting = false; window.removeEventListener("online", online); };
}
