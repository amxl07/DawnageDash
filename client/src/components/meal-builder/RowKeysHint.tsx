import { useState, type FocusEvent } from "react";

/** The one explanation of the row keys. Every amount and unit is described by it, and marked with `data-row-keys`. */
export const ROW_KEYS_ID = "meal-builder-row-keys";

/** Room the hint needs at the bottom of the screen: two lines of text, its padding and the page's own margin. */
const HINT_SPACE = 110;

/**
 * Says how to use a row from the keyboard while its amount or unit has the focus. It floats and takes no space, so nothing
 * moves as the focus goes from row to row. It sits at the bottom of the screen, or at the top when the field is down there.
 */
export function useRowKeysHint() {
  const [atTop, setAtTop] = useState(false);
  return {
    /** For the column of meals, which also needs the class `group/meals`. */
    onFocusCapture: (e: FocusEvent) => {
      const field = e.target as HTMLElement;
      if (field.hasAttribute("data-row-keys")) setAtTop(field.getBoundingClientRect().bottom > window.innerHeight - HINT_SPACE);
    },
    top: atTop ? <Hint place="top" /> : null,
    bottom: atTop ? null : <Hint place="bottom" />,
  };
}

function Hint({ place }: { place: "top" | "bottom" }) {
  return (
    <div className={`pointer-events-none sticky z-20 h-0 ${place === "top" ? "top-0 -mb-4" : "bottom-0 -mt-4"}`}>
      <p
        id={ROW_KEYS_ID}
        className={`absolute left-1/2 hidden w-max max-w-full -translate-x-1/2 rounded-md border border-border bg-popover px-4 py-2 text-center text-xs text-muted-foreground shadow-float group-has-[[data-row-keys]:focus]/meals:block [@media(hover:none)]:!hidden ${place === "top" ? "top-0" : "bottom-0"}`}
      >
        Up and down arrows change the amount. From the unit, the right arrow goes to lock, more options and remove.
      </p>
    </div>
  );
}
