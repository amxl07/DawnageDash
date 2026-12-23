/** The clients as a table, from 1024px up. */
import { Link } from "wouter";
import { clientPath } from "@/lib/client-routes";
import type { RosterEntry } from "@/lib/coach-roster";
import { cn } from "@/lib/utils";
import { clientLine, weekLabel, workoutLine } from "@/lib/roster-view";
import { ClientActions, type OnAction } from "./ClientActions";
import { ClientAvatar } from "./ClientAvatar";
import { LastCheckIn, NewLabel, PackageCell, ReviewCell, StatusCell } from "./RosterCells";
import { useRowClick } from "./useRowClick";
import { WeekDots } from "./WeekDots";
import { WeightTrend } from "./WeightSparkline";

const HEADS = ["Client", "Status", <>Last <span className="whitespace-nowrap">check-in</span></>, "This week", "Weight, 30 days", "Weekly review", "Package"];
/** Tighter below 1440px, where eight columns have to fit beside the sidebar. */
const CELL = "px-[5px] py-2 first:pl-3 last:pr-1.5 min-[1440px]:px-3 min-[1440px]:first:pl-[22px] min-[1440px]:last:pr-3";

export function RosterTable({ entries, today, onAction }: { entries: RosterEntry[]; today: Date; onAction: OnAction }) {
  const open = useRowClick();
  return (
    <div data-testid="roster-table" className="overflow-x-auto rounded-lg bg-card shadow-raised">
      <table aria-label="Clients" className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-border">
            {HEADS.map((head, i) => (
              <th key={i} scope="col" className={`${CELL} h-12 text-xs font-medium uppercase tracking-[0.4px] text-muted-foreground`}>{head}</th>
            ))}
            <th scope="col" className={CELL}><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            const line = clientLine(entry);
            return (
              <tr key={entry.id} data-client={entry.id} onClick={open(entry.id)} className="h-16 cursor-pointer border-b border-border last:border-0 hover:bg-secondary/50">
                <th scope="row" className={cn(CELL, "py-1.5 font-normal")}>
                  <span className="flex w-[156px] items-center gap-2 min-[1200px]:w-[186px] min-[1440px]:w-[188px] min-[1440px]:gap-3 min-[1520px]:w-[240px]">
                    <ClientAvatar entry={entry} className="h-9 w-9 min-[1440px]:h-10 min-[1440px]:w-10" />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-1.5">
                        <Link href={clientPath(entry.id)} title={entry.name} className="line-clamp-2 min-w-0 break-words rounded-sm text-sm font-semibold leading-[18px] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          {entry.name}
                        </Link>
                        {entry.isNew ? <NewLabel /> : null}
                      </span>
                      <span title={line} className="line-clamp-2 break-words text-xs text-muted-foreground">{line}</span>
                    </span>
                  </span>
                </th>
                <td className={CELL}><StatusCell entry={entry} /></td>
                <td className={CELL}><LastCheckIn entry={entry} /></td>
                <td className={CELL}>
                  <span className="block space-y-1">
                    <WeekDots days={entry.week.days} label={weekLabel(entry, today)} />
                    <span className="block text-xs tabular-nums text-muted-foreground">{workoutLine(entry, today)}</span>
                  </span>
                </td>
                <td className={CELL}><WeightTrend weight={entry.weight} className="flex-col items-start gap-0 min-[1440px]:flex-row min-[1440px]:items-center min-[1440px]:gap-2" /></td>
                <td className={`${CELL} whitespace-nowrap`}><ReviewCell review={entry.review} /></td>
                <td className={CELL}><PackageCell pkg={entry.pkg} today={today} /></td>
                {/* Below 1200px the note icon stands over the menu, so the name keeps its room. */}
                <td className={cn(CELL, "py-0")}><ClientActions entry={entry} onAction={onAction} className="flex-col min-[1200px]:flex-row" size="h-8 w-8 min-h-8 min-[1200px]:h-9 min-[1200px]:min-h-9 min-[1440px]:w-9" /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
