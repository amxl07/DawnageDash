import { useState } from "react";
import { emptyRowKeys, nextRowKeys } from "@/lib/nutrition/row-keys";
import type { MealItem } from "@/lib/nutrition/types";

let made = 0;
const newKey = () => `row-${++made}`;

/**
 * React keys that stay with a food while rows are added, removed and changed around it. With the index as key, a row that
 * moved up took over the field state, open menu and focus of the row it replaced.
 */
export function useRowKeys(items: MealItem[]): string[] {
  const [state, setState] = useState(() => nextRowKeys(emptyRowKeys, items, newKey));
  const current = nextRowKeys(state, items, newKey);
  if (current !== state) setState(current);
  return current.keys;
}
