import { lazy, type ComponentType } from "react";
import { messageWaiting } from "@/hooks/use-toast";
import { onThisPage } from "@/lib/leave-guard";
import { queryClient } from "@/lib/queryClient";
import { withinTime } from "@/lib/time-limit";
import { workGoing } from "@/lib/work-going";

const RELOADED_AT = "dawnage-reloaded-at";
/** After one reload, the next may come this much later. A file that stays away never makes a loop. */
const QUIET_MS = 5 * 60_000;

/** The code of a page couldn't be loaded, and reloading by itself wasn't right. `offline`: the server doesn't answer at all. */
export class PageCodeMissing extends Error {
  constructor(readonly offline: boolean) { super("Couldn't load the code of this page"); this.name = "PageCodeMissing"; }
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
      const answers = await withinTime(5000, (signal) => fetch("/", { method: "HEAD", cache: "no-store", signal })).then((r) => r.ok, () => false);
      if (!answers) throw new PageCodeMissing(true);
      if (!stillHere() || somethingToLose() || !firstReload()) throw new PageCodeMissing(false);
      window.location.reload();
      return new Promise<never>(() => {});   // the loading sign stays until the page goes
    }
  });
}
