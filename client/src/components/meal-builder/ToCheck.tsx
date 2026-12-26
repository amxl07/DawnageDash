import { useMemo } from "react";
import { useLasted } from "@/hooks/useLasted";
import { planDoubts, type Doubt } from "@/lib/nutrition/plan-checks";
import type { MealPlanDraft } from "@/lib/nutrition/types";
import { useBuilderFoods } from "./food-context";

/** Puts the coach at the food a doubt is about: its amount, or for a written meal what can be done with it. False when it isn't on the page. */
export function goToDoubt({ where }: Doubt): boolean {
  const card = where && document.getElementById(`meal-${where.key}`)?.closest("section");
  const part = card && (where.index === null ? card.querySelector<HTMLElement>('[data-part="convert"]') : card.querySelectorAll<HTMLElement>('[data-part="quantity"]')[where.index]);
  part?.focus();
  return !!part;
}

/** Everything in the plan that is probably a mistake, as it is right now. */
export function usePlanDoubts(draft: MealPlanDraft): Doubt[] {
  const { byId, allergies } = useBuilderFoods();
  return useMemo(() => planDoubts(draft, { byId, allergies }), [draft, byId, allergies]);
}

/** The same beside the meals, while the coach works. What is still being typed isn't in it yet. */
export function ToCheck({ draft }: { draft: MealPlanDraft }) {
  const doubts = usePlanDoubts(useLasted(draft));
  if (doubts.length === 0) return null;
  return (
    <section aria-labelledby="to-check-title" className="flex flex-col gap-2 rounded-lg bg-warning-soft p-5 text-sm text-warning">
      <h2 id="to-check-title" className="font-display text-lg font-medium leading-6">To check</h2>
      <ul className="flex flex-col gap-1.5">
        {doubts.map((d, i) => (
          <li key={i}>
            {d.where ? (
              <button type="button" onClick={() => goToDoubt(d)} className="rounded-sm text-left font-medium underline-offset-2 outline-none [overflow-wrap:anywhere] hover:underline focus-visible:ring-2 focus-visible:ring-ring">{d.text}</button>
            ) : <span className="[overflow-wrap:anywhere]">{d.text}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The list inside a question about publishing. */
export function DoubtList({ doubts }: { doubts: Doubt[] }) {
  return (
    <ul className="flex max-h-[40vh] list-disc flex-col gap-1 overflow-y-auto rounded-md bg-warning-soft py-3 pl-8 pr-4 text-sm font-medium text-warning">
      {doubts.map((d, i) => <li key={i} className="[overflow-wrap:anywhere]">{d.text}</li>)}
    </ul>
  );
}
