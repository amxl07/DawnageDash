import type { DayMark } from "@/lib/coach-roster";
import { cn } from "@/lib/utils";

const MARKS: Record<DayMark, string> = {
  done: "bg-foreground",
  missed: "bg-sunken shadow-sunken",
  future: "border border-input",
  before_start: "border border-dashed border-input/70",
};

/** Monday to Sunday, read out as one picture. */
export function WeekDots({ days, label }: { days: DayMark[]; label: string }) {
  return (
    <span role="img" aria-label={label} className="flex gap-[3px] min-[1440px]:gap-1">
      {days.map((mark, i) => <span key={i} data-mark={mark} className={cn("h-2.5 w-2.5 shrink-0 rounded-full", MARKS[mark])} />)}
    </span>
  );
}
