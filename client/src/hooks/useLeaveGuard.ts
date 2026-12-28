import { useEffect, useLayoutEffect, useRef } from "react";
import { leavingPath, onThisPage } from "@/lib/leave-guard";

type Go = () => void;

/** The page that wants to be asked first, if there is one. */
let guard: ((go: Go) => void) | null = null;
/** A link is being followed after the coach has answered, so it isn't asked about again. */
let following = false;

/** For anything that leaves the page without a link: search results, alerts, sign out. Asks first when the page wants that. */
export function leavePage(go: Go) {
  if (guard) guard(go); else go();
}

/**
 * While `active`, `onLeave` is called instead of leaving: for a click on a link to another page of the app (menus, tabs, any
 * link), and for leavePage(). Calling the `go` it gets does what the coach clicked, with everything else that click does.
 * New tabs pass through, and so do Back and closing the tab. `views`: links to another view of this page (`?view=…`) are asked about too.
 */
export function useLeaveGuard(active: boolean, onLeave: (go: Go) => void, views = false) {
  const latest = useRef(onLeave);
  useLayoutEffect(() => { latest.current = onLeave; });

  useEffect(() => {
    if (!active) return;
    const stillHere = onThisPage();
    const ask = (go: Go) => { if (stillHere()) latest.current(go); else go(); };   // already left: nothing to ask
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href]");
      if (!stillHere() || following || !link || !leavingPath(e, link, window.location.href, views)) return;
      // Caught on its way down, before the link's own handlers: they run when the click is repeated.
      e.preventDefault();
      e.stopPropagation();
      ask(() => {
        following = true;
        try { link.click(); } finally { following = false; }
      });
    };
    guard = ask;
    document.addEventListener("click", onClick, true);
    return () => {
      if (guard === ask) guard = null;
      document.removeEventListener("click", onClick, true);
    };
  }, [active, views]);
}
