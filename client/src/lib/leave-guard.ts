/** Which clicks leave the page. Pure, so it can be unit-tested without the app. */

/**
 * Says later whether the app is still on the page it is on now. While the next page's code is loading, React keeps the page that was
 * left alive but out of sight, so a component can't tell by itself that the coach has gone.
 */
export function onThisPage(): () => boolean {
  const here = window.location.pathname;
  return () => window.location.pathname === here;
}

type Click = Pick<MouseEvent, 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>;
type LinkTo = Pick<HTMLAnchorElement, 'href' | 'target' | 'download'>;

/**
 * The page of this app that a click on a link goes to, or null when this page stays: a new tab or window, a download, the page
 * already open, or another site (which is like closing the tab).
 */
export function leavingPath(click: Click, link: LinkTo, here: string): string | null {
  if (click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return null;
  if ((link.target && link.target !== '_self') || link.download) return null;
  const [to, from] = [new URL(link.href, here), new URL(here)];
  if (to.origin !== from.origin || to.pathname === from.pathname) return null;
  return to.pathname + to.search + to.hash;
}
