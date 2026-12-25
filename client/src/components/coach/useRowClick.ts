import type { MouseEvent } from "react";
import { useLocation } from "wouter";
import { clientPath } from "@/lib/client-routes";

/**
 * Whether a click on a row or card means "open it": not one on a control. React also bubbles clicks here from what a
 * row has put elsewhere in the document (its menu), so only what is really inside the row counts.
 */
export function isRowClick(event: MouseEvent<HTMLElement>): boolean {
  const target = event.target as Element;
  if (!event.currentTarget.contains(target) || target.closest("a, button, input, textarea, select, label, [data-radix-popper-content-wrapper]")) return false;
  // Text being selected, or a click meant for a new tab (the name is the link for that), is left alone.
  return !(window.getSelection()?.toString() || event.metaKey || event.ctrlKey || event.shiftKey);
}

/** A click anywhere in a client's row or card opens their page. */
export function useRowClick() {
  const [, setLocation] = useLocation();
  return (id: string) => (event: MouseEvent<HTMLElement>) => {
    if (isRowClick(event)) setLocation(clientPath(id));
  };
}
