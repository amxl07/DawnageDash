import { runDate, weekFacts, weekRange, type RunLog, type RunWeek, type RunningPlan } from "@shared/running-plan";
import { AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { StatusChip } from "@/components/dash/StatusChip";
import { LoggedRun, PlannedRunRow } from "@/components/running/RunRow";
import type { RunReply } from "@/hooks/useRunningPlan";
import { weekDates } from "@/lib/running";

/** What every week and run of the view needs to know. */
export interface Runs {
  clientId: string;
  /** The client's first name, if they gave one. */
  name: string | null;
  /** "2026-12-19" */
  today: string;
  logs: RunLog[];
  replies: Map<string, RunReply>;
  /** The days of their workouts; undefined until they are read. */
  strengthDays: string[] | undefined;
  /** How many days a week their strength plan has; 0 when it doesn't say. */
  strengthTarget: number;
  mayReply: boolean;
  /** The planned run, by its id, whose logged run is to take the focus: what an alert names. */
  focusOn: string | null;
  onFocused: (runId: string) => void;
}

/** One week: how it went, the coach's note for it, and its runs on their days. */
export function WeekCard({ plan, number, week, runs }: { plan: RunningPlan; number: number; week: RunWeek; runs: Runs }) {
  const logs = runs.logs.filter((log) => log.plan_id === plan.id && log.week_number === number);
  const facts = weekFacts(week, logs);
  const { from, to } = weekRange(plan.first_monday, number);
  const strength = runs.strengthDays && new Set(runs.strengthDays.filter((day) => day >= from && day <= to)).size;
  const byDay = [...week.runs].sort((a, b) => a.day - b.day);
  const left = logs.filter((log) => !week.runs.some((run) => run.id === log.run_id)).sort((a, b) => a.planned.day - b.planned.day);

  return (
    <AccordionItem value={String(number)} className="rounded-lg border-0 bg-card shadow-raised">
      <AccordionTrigger className="gap-3 rounded-lg px-[22px] py-4 text-left hover:no-underline">
        <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <span className="min-w-0">
            <span className="block font-display text-base font-medium text-foreground">Week {number} · {weekDates(plan.first_monday, number)}</span>
            <span className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs font-normal text-muted-foreground">
              <span>{facts.planned ? `${facts.done} of ${facts.planned} run${facts.planned === 1 ? "" : "s"}` : "No runs"}</span>
              {facts.done ? <span>{facts.km} km</span> : null}
              {facts.averageEffort !== null ? <span>Effort {facts.averageEffort}</span> : null}
              {strength !== undefined && from <= runs.today ? <span>Strength {strength}{runs.strengthTarget ? ` of ${runs.strengthTarget}` : ""}</span> : null}
            </span>
          </span>
          {facts.pain ? <StatusChip tone="danger" label="Pain reported" /> : null}
        </span>
      </AccordionTrigger>
      {/* The padding is inside: what opens and closes cuts off a ring or a shadow at its edge. */}
      <AccordionContent className="px-[22px] pb-2 pt-0">
        {week.note ? (
          <p className="whitespace-pre-wrap rounded-md bg-sunken px-4 py-3 text-sm text-foreground [overflow-wrap:anywhere]">
            <span className="block text-xs text-muted-foreground">Note for the week</span>{week.note}
          </p>
        ) : null}
        {byDay.length || left.length ? (
          <div className="divide-y divide-border">
            {byDay.map((run) => {
              const log = logs.find((l) => l.run_id === run.id);
              return log
                ? <LoggedRun key={run.id} log={log} date={runDate(plan.first_monday, number, log.planned.day)} runs={runs} />
                : <PlannedRunRow key={run.id} plan={plan} week={number} run={run} today={runs.today} />;
            })}
            {left.map((log) => <LoggedRun key={log.id} log={log} date={runDate(plan.first_monday, number, log.planned.day)} runs={runs} gone />)}
          </div>
        ) : <p className="py-4 text-sm text-muted-foreground">No runs in this week.</p>}
      </AccordionContent>
    </AccordionItem>
  );
}
