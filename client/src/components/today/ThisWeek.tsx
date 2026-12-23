import type { ReactNode } from "react";
import type { rosterWeek } from "@/lib/coach-roster";

/** One count with its bar; no bar where there is nothing to fill it against. */
function Count({ label, value, of, share }: { label: string; value: ReactNode; of?: string; share: number | null }) {
  return (
    <div className="space-y-2">
      <div className="flex justify-between gap-2">
        <span className="text-muted-foreground">{label}</span>
        <span className="whitespace-nowrap font-display font-semibold tabular-nums">
          {value}
          {of ? <span className="font-normal text-muted-foreground"> {of}</span> : null}
        </span>
      </div>
      {share === null ? null : (
        <div aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-sunken shadow-sunken">
          <div className="h-full rounded-full bg-foreground" style={{ width: `${Math.min(1, share) * 100}%` }} />
        </div>
      )}
    </div>
  );
}

function Well({ label, value, unit }: { label: string; value: number | null; unit: string }) {
  return (
    <div className="flex flex-col justify-between rounded-[18px] bg-sunken p-3.5 shadow-sunken">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-display text-[26px] font-medium leading-8 tabular-nums">
        {value === null ? "—" : value}
        {value === null ? null : <span className="text-[13px] font-normal text-muted-foreground"> {unit}</span>}
      </div>
    </div>
  );
}

export function ThisWeek({ week }: { week: ReturnType<typeof rosterWeek> }) {
  const { clients, checkedInToday, workouts, workoutTarget } = week;
  return (
    <section aria-labelledby="this-week" className="space-y-[18px] rounded-lg bg-card p-[22px] text-sm shadow-raised">
      <h2 id="this-week" className="font-display text-lg font-medium leading-6">This week</h2>
      <Count label="Check-ins today" value={clients ? checkedInToday : "—"} of={clients ? `of ${clients}` : undefined} share={clients ? checkedInToday / clients : null} />
      {workoutTarget
        ? <Count label="Workouts logged" value={workouts} of={`of ${workoutTarget} planned`} share={workouts / workoutTarget} />
        : <Count label="Workouts logged" value={clients ? `${workouts} logged` : "—"} share={null} />}
      <div className="grid grid-cols-2 gap-3">
        <Well label="Avg nutrition score" value={week.nutrition} unit="/10" />
        <Well label="Roster consistency" value={week.consistency} unit="%" />
      </div>
    </section>
  );
}
