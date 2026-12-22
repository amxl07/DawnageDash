import type { ReactNode } from "react";
import { dayNutrients, mealNutrients } from "@/lib/nutrition/compute";
import { itemLine } from "@/lib/nutrition/describe";
import { mealTitle } from "@/lib/nutrition/edit";
import { MEAL_LABELS } from "@/lib/nutrition/summary";
import type { MealPlanDraft } from "@/lib/nutrition/types";
import { PlanTotals } from "./PlanTotals";

/** A whole plan to read, not to change: the day's total and every meal. `note` comes between the two. */
export function PlanOutline({ plan, note = null }: { plan: MealPlanDraft; note?: ReactNode }) {
  return (
    <>
      <PlanTotals totals={dayNutrients(plan.meals)} />
      {note}
      <ul className="grid gap-3 md:grid-cols-2">
        {plan.meals.map((meal) => (
          <li key={meal.key} className="flex flex-col gap-1.5 rounded-md bg-secondary px-4 py-3">
            <h3 className="font-display text-xs font-semibold uppercase tracking-[0.8px] text-muted-foreground">{MEAL_LABELS[meal.key]}</h3>
            {meal.legacy ? <p className="whitespace-pre-line break-words text-foreground">{meal.legacy.description || "Nothing written"}</p> : meal.items.length === 0 ? <p className="text-muted-foreground">No foods</p> : (
              <>
                <p className="font-semibold text-foreground">{mealTitle(meal)}</p>
                <ul className="flex flex-col gap-0.5 text-foreground">{meal.items.map((item, i) => <li key={i} className="break-words">{itemLine(item)}</li>)}</ul>
              </>
            )}
            <PlanTotals totals={mealNutrients(meal)} />
          </li>
        ))}
      </ul>
    </>
  );
}
