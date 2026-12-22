import { useEffect, useMemo, useState } from "react";
import { dietWarning } from "@/lib/nutrition/guards";
import { parseFoodQuery, searchFoods, type FoodMatch } from "@/lib/nutrition/search";
import { usageCounts } from "@/lib/nutrition/usage";
import type { MealKey } from "@/lib/nutrition/types";
import { useBuilderFoods } from "./food-context";

const DEBOUNCE_MS = 150;
const SHORT_LIST = 6;
const LONG_LIST = 40;

/** Text → matching foods for one search field. `mealKey` ranks the foods used most in that meal first among equals. */
export function useFoodSearch(mealKey: MealKey, initialText = "") {
  const { foods, diet, usage } = useBuilderFoods();
  const [text, setTextNow] = useState(initialText);
  const [settled, setSettled] = useState(initialText);
  const [showAll, setShowAll] = useState(false);
  const counts = useMemo(() => usageCounts(usage, mealKey), [usage, mealKey]);

  useEffect(() => {
    if (settled === text) return;
    const timer = setTimeout(() => setSettled(text), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text, settled]);

  const find = (query: string, all: boolean): FoodMatch[] =>
    searchFoods(foods, query, diet, { usage: counts, showAll: all, limit: all ? LONG_LIST : SHORT_LIST });

  const results = useMemo(() => find(settled, showAll), [foods, diet, counts, settled, showAll]);
  const hiddenByDiet = useMemo(
    () => !showAll && searchFoods(foods, settled, diet, { showAll: true, limit: Infinity }).some((m) => dietWarning(m.food, diet)),
    [foods, diet, settled, showAll],
  );

  return {
    text,
    /** The text the results belong to; empty while only an amount has been typed ("2"), so there is nothing to look for yet. */
    settled: parseFoodQuery(settled).words.length > 0 ? settled : "",
    results,
    hiddenByDiet,
    showAll: () => setShowAll(true),
    setText: (next: string) => {
      setTextNow(next);
      setShowAll(false);
      if (!next.trim()) setSettled(next);   // an emptied field closes its list at once
    },
    /** The results for what is typed right now: Enter may come before the list has caught up. */
    current: (): FoodMatch[] => (settled === text ? results : find(text, showAll)),
    clear: () => {
      setTextNow("");
      setSettled("");
      setShowAll(false);
    },
  };
}
