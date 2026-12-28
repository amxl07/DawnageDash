/** Which clicks leave the page. Pure, so it can be unit-tested without the app. */

let leaves = 0;
let leaving = false;
/**
 * The coach has chosen to go. The question closes first, so the page is still there for a moment, but whatever happens now is no
 * longer theirs to see. Returns what ends that moment, once the app is on its way.
 */
export function leavingNow(): () => void {
  const mine = ++leaves;
  leaving = true;
  return () => { if (mine === leaves) leaving = false; };
}

/**
 * Says later whether the app is still on the page it is on now. While the next page's code is loading, React keeps the page that was
 * left alive but out of sight, so a component can't tell by itself that the coach has gone.
 */
export function onThisPage(): () => boolean {
  const here = window.location.pathname;
  const before = leaves;
  return () => window.location.pathname === here && !(leaving && leaves > before);
}

const beforeBack = new Set<() => void>();
// Listens from the start of the app: the browser tells its listeners in the order they came, so this one hears of it before the router.
if (typeof window !== 'undefined') window.addEventListener('popstate', () => beforeBack.forEach((run) => run()));
/** Runs when Back or Forward is pressed, while the page is still on screen. */
export function onBack(run: () => void): () => void {
  beforeBack.add(run);
  return () => { beforeBack.delete(run); };
}

type Click = Pick<MouseEvent, 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>;
type LinkTo = Pick<HTMLAnchorElement, 'href' | 'target' | 'download'>;

/**
 * The page of this app that a click on a link goes to, or null when this page stays: a new tab or window, a download, the page
 * already open, or another site (which is like closing the tab). With `views`, another view of this page (`?view=…`) is left too.
 */
export function leavingPath(click: Click, link: LinkTo, here: string, views = false): string | null {
  if (click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return null;
  if ((link.target && link.target !== '_self') || link.download) return null;
  const [to, from] = [new URL(link.href, here), new URL(here)];
  if (to.origin !== from.origin || (to.pathname === from.pathname && !(views && to.search !== from.search))) return null;
  return to.pathname + to.search + to.hash;
}
