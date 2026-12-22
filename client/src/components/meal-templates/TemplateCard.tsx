import { forwardRef } from "react";
import { StatusChip } from "@/components/dash/StatusChip";
import { PlanTotals } from "@/components/meal-builder/PlanTotals";
import { DIET_LABELS, formatKcal } from "@/lib/nutrition/summary";
import type { LibraryCard } from "@/lib/nutrition/template-library";

export interface TemplateCardProps {
  card: LibraryCard;
  /** Changes to it that are only on this device. */
  unsaved: "Unsaved changes" | "Not saved yet" | null;
  onOpen: () => void;
}

/** One template in the library: the whole card opens it. */
export const TemplateCard = forwardRef<HTMLButtonElement, TemplateCardProps>(function TemplateCard({ card, unsaved, onOpen }, ref) {
  const { name, shared, diet, calories, totals, written } = card;
  return (
    <button
      ref={ref}
      type="button"
      onClick={onOpen}
      className="flex h-full w-full flex-col items-start gap-3 rounded-lg bg-card p-5 text-left text-sm shadow-raised outline-none transition-shadow hover:shadow-float focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="line-clamp-2 break-words font-display text-base font-semibold leading-[22px] text-foreground">{name}</span>
      <span className="flex flex-wrap items-center gap-1.5">
        <StatusChip tone={shared ? "neutral" : "brand"} label={shared ? "Shared" : "Yours"} dot={false} />
        {diet ? <StatusChip tone="neutral" label={DIET_LABELS[diet]} dot={false} /> : null}
        {unsaved ? <StatusChip tone="warning" label={unsaved} /> : null}
      </span>
      <span className="mt-auto flex w-full flex-col gap-0.5">
        {!totals ? <span className="font-medium text-danger">Can't be read</span> : totals.calories > 0 ? <PlanTotals totals={totals} /> : <span className="text-muted-foreground">Lists no calories</span>}
        <span className="text-xs text-muted-foreground">For {formatKcal(calories)} kcal a day{written ? " · written as text" : ""}</span>
      </span>
    </button>
  );
});
