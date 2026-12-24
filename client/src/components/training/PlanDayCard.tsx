import type { ReactNode } from "react";
import { CARD } from "@/components/overview/OverviewCard";
import { cn } from "@/lib/utils";

/** What names a plan day: "Day 1", its focus and how many exercises it has. It goes inside a disclosure button or a plain heading. */
export function DayHeading({ dayNumber, focus, count }: { dayNumber: number; focus?: string; count: number }) {
  return (
    <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1 pr-3 text-left">
      <span className="min-w-0">
        <span className="block font-display text-lg font-medium leading-6 text-foreground">Day {dayNumber}</span>
        {focus ? <span className="block text-sm font-normal text-muted-foreground [overflow-wrap:anywhere]">{focus}</span> : null}
      </span>
      <span className="text-xs font-medium tabular-nums text-muted-foreground">{count === 1 ? "1 exercise" : `${count} exercises`}</span>
    </span>
  );
}

/** One day of a training plan as a raised card. `action` sits beside the heading, never inside it, so it can be a button. */
export function PlanDayCard({ heading, action, children }: { heading: ReactNode; action?: ReactNode; children?: ReactNode }) {
  return (
    <div className={cn(CARD, "min-w-0 !py-3 max-sm:!px-4")}>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">{heading}</div>
        {action}
      </div>
      {children}
    </div>
  );
}
