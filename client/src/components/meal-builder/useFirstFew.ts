import { useState } from "react";

const FEW = 6;

/** The first few of a long list, and the rest on request. When it is only a couple more, all of them show at once. */
export function useFirstFew<T>(all: T[]) {
  const [showAll, setShowAll] = useState(false);
  const cut = !showAll && all.length > FEW + 2;
  return { shown: cut ? all.slice(0, FEW) : all, cut, showAll: () => setShowAll(true), startAgain: () => setShowAll(false) };
}
