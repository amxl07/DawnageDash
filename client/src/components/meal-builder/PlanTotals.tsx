import { formatKcal, macroLine } from "@/lib/nutrition/summary";
import type { Nutrients } from "@/lib/nutrition/types";

/** "1,626 kcal  P 97 · C 218 · F 40", for a plan the coach hasn't chosen yet. */
export function PlanTotals({ totals }: { totals: Nutrients }) {
  return (
    <span className="flex flex-wrap items-baseline gap-x-2.5 tabular-nums">
      <span className="font-display text-base font-semibold text-foreground">
        {formatKcal(totals.calories)} <span className="font-sans text-xs font-normal text-muted-foreground">kcal</span>
      </span>
      <span className="text-xs text-muted-foreground">{macroLine(totals, 0)}</span>
    </span>
  );
}
