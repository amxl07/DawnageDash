import { useState } from "react";
import { mealTitle } from "@/lib/nutrition/edit";
import type { Meal } from "@/lib/nutrition/types";

/** The meal's name, edited in place. Until the coach writes one it is the first two foods; clearing it goes back to that. */
export function MealTitle({ meal, label, onChange }: { meal: Meal; label: string; onChange: (title: string) => void }) {
  const [text, setText] = useState<string | null>(null);   // what is being typed; null shows the plan's title
  const shown = mealTitle(meal);
  return (
    <input
      type="text"
      aria-label={`${label} title`}
      value={text ?? shown}
      placeholder={shown || "Add a title"}
      maxLength={120}
      autoComplete="off"
      onChange={(e) => { setText(e.target.value); onChange(e.target.value); }}
      onBlur={() => setText(null)}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      className="-mx-2 w-full truncate rounded-sm bg-transparent px-2 font-display text-lg font-medium leading-6 text-foreground outline-none placeholder:text-muted-foreground hover:bg-secondary focus-visible:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
    />
  );
}
