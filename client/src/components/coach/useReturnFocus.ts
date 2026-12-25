/** Where the keyboard goes after a menu, a note or a dialog, also when the client has left the list meanwhile. */
import { useEffect, useLayoutEffect, useRef } from "react";

interface Owner { id: string; opener: HTMLElement; index: number }

export function useReturnFocus(ids: string[], fallback: () => HTMLElement | null) {
  const owner = useRef<Owner | null>(null);
  const last = useRef<Element | null>(null);
  /** What the focus was given back to. */
  const given = useRef<HTMLElement | null>(null);

  // restore() is often an older render's: a dialog keeps the one it had when it closed. The list is read from here, as it is now.
  const list = useRef(ids);
  useLayoutEffect(() => { list.current = ids; });

  const menuOf = (id: string | undefined) => (id ? document.querySelector<HTMLElement>(`[data-menu-for="${id}"]`) : null);
  const neighbour = (was: Owner) => {
    const now = list.current;
    return menuOf(now[Math.min(Math.max(was.index, 0), now.length - 1)]) ?? fallback();
  };

  useEffect(() => {
    const note = (event: FocusEvent) => { last.current = event.target as Element; };
    document.addEventListener("focusin", note);
    return () => document.removeEventListener("focusin", note);
  }, []);

  // The list is read again after the focus was given back. What holds it may then go: the whole row, or just its note
  // icon when the note was emptied.
  useEffect(() => {
    const was = owner.current;
    const held = given.current;
    if (!was || !held || held.isConnected || last.current !== held) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    owner.current = null;
    (menuOf(was.id) ?? neighbour(was))?.focus();
  });

  return {
    remember(id: string, opener: HTMLElement) {
      owner.current = { id, opener, index: ids.indexOf(id) };
      given.current = null;
    },
    restore() {
      const was = owner.current;
      if (!was) return;
      const target = was.opener.isConnected ? was.opener : menuOf(was.id) ?? neighbour(was);
      given.current = target;
      target?.focus();
    },
  };
}
