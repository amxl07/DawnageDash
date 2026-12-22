import { useMemo, useRef, useState, type ReactNode } from "react";
import { dayNutrients } from "@/lib/nutrition/compute";
import { formatKcal, missingCalories } from "@/lib/nutrition/summary";
import type { Meal, MealPlanDraft } from "@/lib/nutrition/types";
import { FoodListNotice, UncheckedDietNotice } from "./FoodListNotice";
import { MealCard } from "./MealCard";
import { useRowKeysHint } from "./RowKeysHint";
import { ScalePreview } from "./ScalePreview";
import { TargetsDialog } from "./TargetsDialog";
import { TargetsPanel } from "./TargetsPanel";
import { UndoBar } from "./UndoBar";
import type { DraftEdits } from "./useDraftEdits";

export interface PlanEditorProps {
  draft: MealPlanDraft;
  edits: DraftEdits;
  /** For the protein suggestion; null when there is no client or no weight. */
  weightKg: number | null;
  /** Opens the targets first: a blank plan needs them before anything else. */
  startWithTargets?: boolean;
  /** Under the targets: the client context, in client mode. */
  context?: ReactNode;
  /** Shown on each written meal, under its text. */
  legacyAction?: (meal: Meal) => ReactNode;
}

/** The two columns of the builder: five meals, and the targets that follow them. Knows nothing about clients or saving. */
export function PlanEditor({ draft, edits, weightKg, startWithTargets = false, context, legacyAction }: PlanEditorProps) {
  const [scaling, setScaling] = useState(false);
  const [editingTargets, setEditingTargets] = useState(startWithTargets);
  const scaleButton = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const day = useMemo(() => dayNutrients(draft.meals), [draft.meals]);
  const { undo } = edits;
  const hint = useRowKeysHint();

  return (
    <div className="flex flex-wrap items-start gap-5">
      <div onFocusCapture={hint.onFocusCapture} className="group/meals flex min-w-0 grow-[999] basis-[520px] flex-col gap-4 max-sm:basis-full">
        {hint.top}
        <FoodListNotice />
        <UncheckedDietNotice meals={draft.meals} />
        {draft.meals.map((meal) => (
          <MealCard key={meal.key} meal={meal} meals={draft.meals} dayKcal={day.calories} edits={edits} legacyAction={legacyAction?.(meal)} />
        ))}
        {hint.bottom}
      </div>

      {/* Beside the meals it stays in view and scrolls on its own. The negative margins with padding leave room for the card
          shadows, and the negative top cancels the page's own padding. */}
      <aside
        aria-label="Targets and client"
        className="flex min-w-0 grow basis-[280px] flex-col gap-4 lg:sticky lg:-top-6 lg:-mx-4 lg:-mb-8 lg:-mt-3 lg:max-h-[calc(100vh-4.5rem)] lg:basis-[312px] lg:overflow-y-auto lg:px-4 lg:pb-8 lg:pt-3 xl:-top-8 xl:basis-[352px]"
      >
        <TargetsPanel
          planned={day}
          targets={draft.targets}
          caloriesNote={missingCalories(draft.meals)}
          onEdit={() => setEditingTargets(true)}
          onScale={() => setScaling(true)}
          editRef={editButton}
          scaleRef={scaleButton}
        >
          {undo?.scope === "day" ? <UndoBar message={undo.message} onUndo={edits.undoNow} returnTo={scaleButton} /> : null}
        </TargetsPanel>
        {scaling ? (
          <ScalePreview
            title={`Scale to ${formatKcal(draft.targets.calories)} kcal`}
            meals={draft.meals}
            target={draft.targets.calories}
            proteinTarget={draft.targets.protein}
            onCancel={() => { setScaling(false); scaleButton.current?.focus(); }}
            onApply={(meals) => {
              setScaling(false);
              edits.editWithUndo("day", "Plan scaled to target.", () => edits.edit((d) => ({ ...d, meals })));
            }}
          />
        ) : null}
        {context}
      </aside>

      {editingTargets ? (
        <TargetsDialog
          targets={draft.targets}
          weightKg={weightKg}
          onSave={(targets) => edits.edit((d) => ({ ...d, targets }))}
          onClose={() => { setEditingTargets(false); editButton.current?.focus(); }}
        />
      ) : null}
    </div>
  );
}
