import { useLayoutEffect, useRef, useState } from "react";

const SETTLE_MS = 700;

/**
 * False for a moment after a question appears or changes (T11-25). Buttons that publish or throw work away stay off that long, so a
 * press meant for what was there before can't hit them. `change` is anything that is different after such a change. `asked`: it is
 * there because the coach opened it, so only a change counts.
 */
export function useSettled(open: boolean, change: unknown, asked = false): boolean {
  const [settled, setSettled] = useState(asked);
  const fresh = useRef(asked);
  // Before the change is drawn, so there is no moment in which the new buttons can already be pressed.
  useLayoutEffect(() => {
    if (fresh.current) { fresh.current = false; return; }
    setSettled(false);
    if (!open) return;
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [open, change]);
  return settled;
}
