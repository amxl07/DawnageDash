import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, TriangleAlert } from "lucide-react";
import { StatusChip } from "@/components/dash/StatusChip";
import { PlanTotals } from "@/components/meal-builder/PlanTotals";
import { Button } from "@/components/ui/button";
import { useFoods } from "@/hooks/useFoods";
import { sharedNote, type MealTemplateItem } from "@/lib/meal-template-save";
import { labelNote } from "@/lib/nutrition/assign";
import { dayNutrients, mealNutrients } from "@/lib/nutrition/compute";
import { itemLine } from "@/lib/nutrition/describe";
import { mealTitle } from "@/lib/nutrition/edit";
import { DIET_LABELS, formatKcal, MEAL_LABELS } from "@/lib/nutrition/summary";
import type { MealPlanDraft } from "@/lib/nutrition/types";
import type { KeptTemplate } from "@/lib/template-draft-store";
import { AssignPlanDialog } from "./AssignPlanDialog";

export interface TemplateViewProps { template: MealTemplateItem; plan: MealPlanDraft; onClose: () => void; onCopy: (copy: Pick<KeptTemplate, "name" | "draft">) => void }

/** A template this coach may use but not change: a shared one, or another coach's. */
export function TemplateView({ template, plan, onClose, onCopy }: TemplateViewProps) {
  const [assigning, setAssigning] = useState(false);
  const back = useRef<HTMLButtonElement>(null);
  const assign = useRef<HTMLButtonElement>(null);
  useEffect(() => { back.current?.focus(); }, []);
  const { name, coachId } = template;
  const { foods, isLoading } = useFoods();
  const offLabel = useMemo(() => (isLoading ? null : labelNote(plan, foods)), [isLoading, plan, foods]);
  return (
    <div className="flex flex-col gap-4">
      <Button ref={back} variant="ghost" size="sm" className="-mb-1 -ml-2 self-start" onClick={onClose}><ArrowLeft aria-hidden />All templates</Button>
      <section aria-label="Meal template" className="flex flex-wrap items-center gap-3.5 rounded-lg bg-card px-5 py-[18px] text-sm shadow-raised">
        <div className="flex min-w-0 grow basis-[320px] flex-col items-start gap-1.5">
          <h2 className="break-words font-display text-[22px] font-medium leading-7 text-foreground">{name}</h2>
          <div className="flex flex-wrap items-center gap-2">
            {coachId === null ? <StatusChip tone="neutral" label="Shared" dot={false} /> : null}
            <StatusChip tone="neutral" label={DIET_LABELS[plan.dietType]} dot={false} />
            <span className="text-muted-foreground">For {formatKcal(plan.targets.calories)} kcal a day</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="secondary" onClick={() => onCopy({ name, draft: plan })}>Copy to your templates</Button>
          <Button ref={assign} onClick={() => setAssigning(true)}>Assign to clients</Button>
        </div>
        <p className="basis-full text-xs text-muted-foreground">
          {coachId === null ? "Only some coaches can change shared templates. Copy it to make your own version." : "Only the coach it belongs to can change it."} {sharedNote(coachId, template, plan)}
        </p>
      </section>
      <section aria-label="Meals" className="flex flex-col gap-4 rounded-lg bg-card p-5 text-sm shadow-raised">
        <PlanTotals totals={dayNutrients(plan.meals)} />
        {offLabel ? <p className="flex items-start gap-1.5 font-medium text-danger"><TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /><span className="min-w-0 break-words">{offLabel}</span></p> : null}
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
      </section>
      {assigning ? <AssignPlanDialog action="Assign" what={`“${name}”`} source={plan} note={null} onClose={() => { setAssigning(false); assign.current?.focus(); }} /> : null}
    </div>
  );
}
