/** What the table and the cards say about a client the same way. */
import { useState } from "react";
import { Check } from "lucide-react";
import { StatusChip } from "@/components/dash/StatusChip";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { lastCheckInLabel, type RosterEntry } from "@/lib/coach-roster";
import { packageLine } from "@/lib/roster-view";
import { cn } from "@/lib/utils";
import { STATUS } from "./status";

export function NewLabel() {
  return <span className="shrink-0 rounded-full border border-foreground px-2 text-xs font-semibold leading-4">New</span>;
}

/** The status, with the client's top reason, if there is one, on hover, focus and tap. */
export function StatusCell({ entry }: { entry: RosterEntry }) {
  const { tone, label } = STATUS[entry.status];
  const reason = entry.reasons[0];
  const [open, setOpen] = useState(false);
  if (!reason) return <StatusChip tone={tone} label={label} />;
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        {/* A tooltip alone ignores touch, and closes on a click: a tap has to open it. */}
        <button type="button" onClick={(event) => { event.preventDefault(); setOpen(true); }}
          className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`${label}: ${reason}`}>
          <StatusChip tone={tone} label={label} />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs break-words">{reason}</TooltipContent>
    </Tooltip>
  );
}

export function LastCheckIn({ entry }: { entry: RosterEntry }) {
  // "4 days ago" stays on one line; "None in 60 days" may take two, so that the table keeps its last column in sight.
  return <span className={cn("text-sm tabular-nums", entry.daysSinceCheckIn !== null && "whitespace-nowrap", entry.silent && "font-semibold text-warning")}>{lastCheckInLabel(entry)}</span>;
}

export function ReviewCell({ review }: { review: RosterEntry["review"] }) {
  if (review.state === "none") return <span className="text-sm text-muted-foreground">{review.label}</span>;
  if (review.state === "reviewed") return <StatusChip tone="neutral" label={review.label} icon={<Check />} />;
  return <StatusChip tone={review.state === "overdue" ? "danger" : "brand"} label={review.label} dot={false} />;
}

export function PackageCell({ pkg, today }: { pkg: RosterEntry["pkg"]; today: Date }) {
  const { text, tone, progress } = packageLine(pkg, today);
  const soon = tone === "ending" || tone === "ended";
  return (
    <span className="block space-y-1.5">
      {tone === "none" ? null : (
        <span aria-hidden="true" className="block h-1.5 w-20 overflow-hidden rounded-full bg-sunken min-[1440px]:w-[104px]">
          <span className={cn("block h-full rounded-full", soon ? "bg-warning" : "bg-foreground")} style={{ width: `${progress * 100}%` }} />
        </span>
      )}
      <span className={cn("block whitespace-nowrap text-xs tabular-nums", soon ? "font-semibold text-warning" : "text-muted-foreground")}>{text}</span>
    </span>
  );
}
