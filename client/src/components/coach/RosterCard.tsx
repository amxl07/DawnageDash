/** One client as a card, below 1024px: the same facts and actions as a row of the table. */
import { useId, type ReactNode } from "react";
import { Link } from "wouter";
import { StatusChip } from "@/components/dash/StatusChip";
import { clientPath } from "@/lib/client-routes";
import type { RosterEntry } from "@/lib/coach-roster";
import { clientLine, weekLabel, workoutLine } from "@/lib/roster-view";
import { ClientActions, type OnAction } from "./ClientActions";
import { ClientAvatar } from "./ClientAvatar";
import { LastCheckIn, NewLabel, PackageCell, ReviewCell } from "./RosterCells";
import { STATUS } from "./status";
import { useRowClick } from "./useRowClick";
import { WeekDots } from "./WeekDots";
import { WeightTrend } from "./WeightSparkline";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function RosterCard({ entry, today, onAction }: { entry: RosterEntry; today: Date; onAction: OnAction }) {
  const heading = useId();
  const open = useRowClick();
  const status = STATUS[entry.status];
  // There is nothing to hover on a phone: the reason is written out.
  const reason = entry.status === "on_track" ? null : entry.reasons[0];
  return (
    <article aria-labelledby={heading} data-client={entry.id} onClick={open(entry.id)} className="min-w-0 cursor-pointer space-y-3 rounded-[22px] bg-card p-4 shadow-raised">
      <div className="flex items-start gap-3">
        <ClientAvatar entry={entry} className="h-11 w-11" />
        <div className="min-w-0 flex-1">
          <h2 id={heading} className="font-display text-base font-semibold">
            <Link href={clientPath(entry.id)} className="inline-flex min-h-11 max-w-full items-center break-words rounded-sm underline-offset-2 [overflow-wrap:anywhere] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {entry.name}
            </Link>
          </h2>
          <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{clientLine(entry)}</p>
        </div>
        <ClientActions entry={entry} onAction={onAction} size="h-11 w-11" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip tone={status.tone} label={status.label} />
        {entry.isNew ? <NewLabel /> : null}
        {reason ? <span className="min-w-0 basis-full text-[13px] [overflow-wrap:anywhere]">{reason}</span> : null}
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3 md:grid-cols-5">
        <Fact label="Last check-in"><LastCheckIn entry={entry} /></Fact>
        <Fact label="This week">
          <span className="block space-y-1">
            <WeekDots days={entry.week.days} label={weekLabel(entry, today)} />
            <span className="block text-xs tabular-nums text-muted-foreground">{workoutLine(entry, today)}</span>
          </span>
        </Fact>
        <Fact label="Weight, 30 days"><WeightTrend weight={entry.weight} /></Fact>
        <Fact label="Weekly review"><ReviewCell review={entry.review} /></Fact>
        <Fact label="Package"><PackageCell pkg={entry.pkg} today={today} /></Fact>
      </dl>
    </article>
  );
}
