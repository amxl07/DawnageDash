import { useState } from "react";
import { mealTitle } from "@/lib/nutrition/edit";
import type { Meal } from "@/lib/nutrition/types";

const look = "rounded-sm px-2 font-display text-lg font-medium leading-6";

/**
 * The meal's name, edited in place. Until the coach writes one it is the first two foods; clearing it goes back to that.
 * An invisible copy of the text sizes the field, so a long title wraps (and the totals make room) instead of being cut.
 */
export function MealTitle({ meal, label, onChange }: { meal: Meal; label: string; onChange: (title: string) => void }) {
  const [text, setText] = useState<string | null>(null);   // what is being typed; null shows the plan's title
  const shown = mealTitle(meal);
  const placeholder = shown || "Add a title";
  return (
    <div className="relative -mx-2">
      <span aria-hidden className={`invisible block whitespace-pre-wrap break-words ${look}`}>{(text ?? shown) || placeholder}</span>
      <textarea
        aria-label={`${label} title`}
        rows={1}
        value={text ?? shown}
        placeholder={placeholder}
        maxLength={120}
        autoComplete="off"
        onChange={(e) => {
          const title = e.target.value.replace(/\s*\n\s*/g, " ");   // one line: the phone reads the first line as the title
          setText(title);
          onChange(title);
        }}
        onBlur={() => setText(null)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          e.currentTarget.blur();
        }}
        className={`absolute inset-0 h-full w-full resize-none overflow-hidden bg-transparent text-foreground outline-none placeholder:text-muted-foreground hover:bg-secondary focus-visible:bg-secondary focus-visible:ring-2 focus-visible:ring-ring ${look}`}
      />
    </div>
  );
}
