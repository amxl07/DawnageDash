import { useLayoutEffect, useRef, type RefObject } from "react";
import { Button } from "@/components/ui/button";

/** "Plan scaled to target. [Undo]", shown for 10 seconds after a change that touches many foods. */
export function UndoBar({ message, onUndo, returnTo }: { message: string; onUndo: () => void; /** Takes the focus back when the bar goes. */ returnTo?: RefObject<HTMLElement> }) {
  const button = useRef<HTMLButtonElement>(null);
  // The control that made the change has gone, so the focus comes here, and goes back when the bar does.
  useLayoutEffect(() => {
    const el = button.current;
    el?.focus();
    return () => { if (el && document.activeElement === el) returnTo?.current?.focus(); };
  }, [returnTo]);
  return (
    <div role="status" className="flex items-center justify-between gap-2 rounded-md bg-secondary py-2 pl-3.5 pr-2 text-sm">
      <span>{message}</span>
      <Button ref={button} size="sm" variant="outline" onClick={onUndo}>Undo</Button>
    </div>
  );
}
