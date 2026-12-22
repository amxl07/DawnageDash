// A lasting identity for each food row on screen. Items carry no id, and none is added: this never reaches what is saved. Pure.
import type { MealItem } from './types';

export interface RowKeys { items: MealItem[]; keys: string[] }
export const emptyRowKeys: RowKeys = { items: [], keys: [] };

/**
 * The keys for `items`, given the rows shown before. Edits keep the untouched items as the same objects, so those keep
 * their keys wherever they move. The rest are matched in order when as many are left on both sides (an item edited,
 * replaced or scaled in its place, or the plan read again); otherwise nobody can tell which is which and they get new keys.
 */
export function nextRowKeys(before: RowKeys, items: MealItem[], newKey: () => string): RowKeys {
  if (before.items === items) return before;
  const left = new Set(before.items.keys());
  const keys: (string | null)[] = items.map((item) => {
    const at = Array.from(left).find((i) => before.items[i] === item);
    if (at === undefined) return null;
    left.delete(at);
    return before.keys[at];
  });
  const spare = left.size === keys.filter((k) => k === null).length ? Array.from(left, (i) => before.keys[i]) : [];
  return { items, keys: keys.map((k) => k ?? spare.shift() ?? newKey()) };
}
