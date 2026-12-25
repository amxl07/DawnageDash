import { useRef, type MouseEvent } from "react";

/** For a dialog opened from one of many cards: closing it puts the focus back on that card's button, or on the page's heading once the card has left. */
export function useCardFocus() {
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  return {
    heading,
    opened: (event: MouseEvent<HTMLElement>) => { opener.current = event.currentTarget; },
    /** The card leaves the list as soon as it is read again. */
    left: () => { opener.current = null; },
    onCloseAutoFocus: (event: Event) => { event.preventDefault(); (opener.current?.isConnected ? opener.current : heading.current)?.focus(); },
  };
}
