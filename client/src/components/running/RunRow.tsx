import { useEffect, useId, useRef, type ReactNode, type Ref } from "react";
import { paceText, runDate, runState, targetText, type PlannedRun, type RunLog, type RunState, type RunningPlan } from "@shared/running-plan";
import { StatusChip, type StatusTone } from "@/components/dash/StatusChip";
import { Pair } from "@/components/overview/OverviewCard";
import { ReplyBox } from "@/components/running/ReplyBox";
import type { Runs } from "@/components/running/WeekCard";
import { useSaveReply } from "@/hooks/useRunningPlan";
import { dayText, painText, timeText } from "@/lib/running";

const STATE: Record<RunState, { label: string; tone: StatusTone }> = {
  done: { label: "Done", tone: "success" },
  today: { label: "Today", tone: "brand" },
  planned: { label: "To do", tone: "neutral" },
  missed: { label: "Missed", tone: "warning" },
  stopped: { label: "Not done", tone: "neutral" },
};

/** One run, named by its planned day and type. */
function Run({ date, type, state, heading, children }: { date: string; type: string; state: RunState; heading?: Ref<HTMLHeadingElement>; children: ReactNode }) {
  const id = useId();
  return (
    <article aria-labelledby={id} className="space-y-3 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <h4 id={id} ref={heading} tabIndex={-1} className="-mx-1.5 min-w-0 rounded-sm px-1.5 font-display text-sm font-semibold text-foreground [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {dayText(date)} · {type}
        </h4>
        <StatusChip {...STATE[state]} />
      </div>
      {children}
    </article>
  );
}

const Note = ({ children }: { children: ReactNode }) => <p className="whitespace-pre-wrap text-sm text-muted-foreground [overflow-wrap:anywhere]">{children}</p>;

/** A run that isn't logged: what was asked, and how it stands. */
export function PlannedRunRow({ plan, week, run, today }: { plan: RunningPlan; week: number; run: PlannedRun; today: string }) {
  return (
    <Run date={runDate(plan.first_monday, week, run.day)} type={run.type} state={runState(plan, week, run, false, today)}>
      <p className="text-sm text-foreground [overflow-wrap:anywhere]">
        {[targetText(run), run.intensity, run.effort != null ? `Target effort ${run.effort}` : null].filter(Boolean).join(" · ")}
      </p>
      {run.note ? <Note>{run.note}</Note> : null}
    </Run>
  );
}

/** Also when its week is still opening: it isn't where it will be before that is done. */
function bringIntoView(run: HTMLElement) {
  const show = () => run.scrollIntoView({ block: "center" });
  const opening: Animation[] = [];
  for (let el: HTMLElement | null = run; el; el = el.parentElement) opening.push(...el.getAnimations());
  show();
  if (opening.length) void Promise.allSettled(opening.map((animation) => animation.finished)).then(show);
}

/** A logged run beside what was planned when it was logged, whatever the plan says now, and the coach's reply. `gone`: the plan no longer has it. */
export function LoggedRun({ log, date, runs, gone }: { log: RunLog; date: string; runs: Runs; gone?: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { save, remove } = useSaveReply(runs.clientId);
  const { focusOn, onFocused } = runs;
  useEffect(() => {
    if (focusOn !== log.run_id || !heading.current) return;
    heading.current.focus({ preventScroll: true });
    bringIntoView(heading.current.closest("article")!);
    onFocused(log.run_id);
  }, [focusOn, log.run_id, onFocused]);

  const { planned } = log;
  const [km, seconds] = [Number(log.distance_km), Number(log.duration_seconds)];
  const pain = painText(log);
  return (
    <Run date={date} type={planned.type} state="done" heading={heading}>
      {gone ? <p className="text-xs text-muted-foreground">Not in the plan any more</p> : null}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
        <Pair label="Planned">{targetText(planned)}</Pair>
        <Pair label="Done" strong>{km} km in {timeText(seconds)}</Pair>
        <Pair label="Pace" strong>{paceText(km, seconds)}</Pair>
        <Pair label="Effort" strong>{log.effort}{planned.effort != null ? `, target ${planned.effort}` : ""}</Pair>
        {log.average_heart_rate != null ? <Pair label="Heart rate">{log.average_heart_rate} bpm</Pair> : null}
        {log.date !== date ? <Pair label="Done on">{dayText(log.date)}</Pair> : null}
        {planned.intensity ? <div className="col-span-full"><Pair label="Intensity">{planned.intensity}</Pair></div> : null}
        {pain ? (
          <div className="col-span-full rounded-md bg-danger-soft px-4 py-2.5">
            <dt className="text-xs font-semibold text-danger">Pain</dt>
            <dd className="text-sm font-semibold text-danger [overflow-wrap:anywhere]">{pain}</dd>
          </div>
        ) : null}
        {log.notes?.trim() ? <div className="col-span-full"><Pair label={runs.name ? `${runs.name}'s notes` : "Notes"}>{log.notes}</Pair></div> : null}
      </dl>
      <ReplyBox logId={log.id} name={runs.name} reply={runs.replies.get(log.id)} mayReply={runs.mayReply} save={save} remove={remove} />
    </Run>
  );
}
