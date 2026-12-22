import { useRef } from "react";

/**
 * For menu items that open a dialog or a panel: runs the action once the menu has gone, so the menu can't take the focus
 * back from what was opened. Use `later(action)` in onSelect and pass `onCloseAutoFocus` to the menu content.
 */
export function useAfterMenu() {
  const action = useRef<(() => void) | null>(null);
  return {
    later: (run: () => void) => { action.current = run; },
    onCloseAutoFocus: (event: Event) => {
      const run = action.current;
      if (!run) return;   // the menu button takes the focus back, as usual
      event.preventDefault();
      action.current = null;
      run();
    },
  };
}
