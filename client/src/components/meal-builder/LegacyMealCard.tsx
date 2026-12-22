import type { ReactNode } from "react";
import { StatusChip } from "@/components/dash/StatusChip";
import { legacyNumbers } from "@/lib/nutrition/summary";
import type { LegacyMeal } from "@/lib/nutrition/types";

/** A meal written as text before the builder: exactly what was saved, never recalculated. */
export function LegacyMealCard({ legacy, action }: { legacy: LegacyMeal; action?: ReactNode }) {
  const { macros } = legacyNumbers(legacy);
  return (
    <div className="flex flex-col gap-2 rounded-md bg-secondary px-4 py-3 text-sm" data-testid="written-meal">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <StatusChip tone="neutral" label="Written meal" dot={false} className="bg-card" />
        <span className="text-xs tabular-nums text-muted-foreground">{macros}</span>
      </div>
      <p className="whitespace-pre-line break-words text-foreground">{legacy.description || <span className="text-muted-foreground">Nothing written</span>}</p>
      {action}
    </div>
  );
}
