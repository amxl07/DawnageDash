/** Where the keyboard goes after a menu, a note or a dialog, also when the client has left the list meanwhile. */
import { useEffect, useRef } from "react";

interface Owner { id: string; opener: HTMLElement; index: number }

export function useReturnFocus(ids: string[], fallback: () => HTMLElement | null) {
  const owner = useRef<Owner | null>(null);
  const last = useRef<Element | null>(null);

  const menuOf = (id: string | undefined) => (id ? document.querySelector<HTMLElement>(`[data-menu-for="${id}"]`) : null);
  const neighbour = (was: Owner) => menuOf(ids[Math.min(Math.max(was.index, 0), ids.length - 1)]) ?? fallback();

  useEffect(() => {
    const note = (event: FocusEvent) => { last.current = event.target as Element; };
    document.addEventListener("focusin", note);
    return () => document.removeEventListener("focusin", note);
  }, []);

  // The list is read again after the focus was given back: the row that holds it may then leave.
  useEffect(() => {
    const was = owner.current;
    if (!was || ids.includes(was.id) || last.current?.isConnected !== false) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    owner.current = null;
    neighbour(was)?.focus();
  });

  return {
    remember(id: string, opener: HTMLElement) {
      owner.current = { id, opener, index: ids.indexOf(id) };
    },
    restore() {
      const was = owner.current;
      if (!was) return;
      const target = was.opener.isConnected ? was.opener : menuOf(was.id) ?? neighbour(was);
      target?.focus();
    },
  };
}
