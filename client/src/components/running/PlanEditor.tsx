import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { MAX_WEEKS, WEEKDAYS, weekNow, type PlanProblem, type PlannedRun, type RunLog, type RunningPlan } from "@shared/running-plan";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { StatusChip } from "@/components/dash/StatusChip";
import { CARD } from "@/components/overview/OverviewCard";
import { Field, LoggedRunLine, RunFields, SELECT } from "@/components/running/RunFields";
import { PlanChanged, useSaveRunningPlan } from "@/components/running/useSaveRunningPlan";
import { Section } from "@/components/training/Section";
import { useToast } from "@/hooks/use-toast";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { leavingNow, onBack } from "@/lib/leave-guard";
import { refusal } from "@/lib/refusal";
import { RUNNING_LIVE, dayText, weekDates } from "@/lib/running";
import {
  blankRun, blankWeeks, byDay, copyReplaces, copyToLater, draftOf, freeDay, laterWeeks, mondays, planProblemsOf, startMonday, weekCount, weeksOf,
  type RunDraft, type WeekDraft,
} from "@/lib/running-draft";
import { cn } from "@/lib/utils";

const newId = () => crypto.randomUUID();

export interface PlanEditorProps {
  clientId: string;
  /** The client's first name, if they gave one. */
  name: string | null;
  today: string;
  /** The plan to change, as it was read; null for a new one. */
  plan: RunningPlan | null;
  logs: RunLog[];
  /** The active plan, which a new one would end; null when there is none. */
  replaces: string | null;
  /** The editor is done: published, or left. `went`: the coach is on their way to something else. */
  onDone: (went: boolean) => void;
  /** Start over from the newest plan and what is logged; null when there is no plan any more. */
  onNewest: (plan: RunningPlan | null, logs: RunLog[]) => void;
}

/** Makes or changes a running plan. Nothing is saved before "Publish". */
export function PlanEditor({ clientId, name, today, plan, logs, replaces, onDone, onNewest }: PlanEditorProps) {
  const { toast } = useToast();
  const saving = useSaveRunningPlan(clientId);
  // As it was when the editor opened: a run logged since then is found by the database, and the coach is told.
  const [logged] = useState(() => {
    const ids = new Set(plan ? logs.filter((log) => log.plan_id === plan.id).map((log) => log.run_id) : []);
    return new Map<string, PlannedRun>((plan?.weeks ?? []).flatMap((week) => week.runs).filter((run) => ids.has(run.id)).map((run) => [run.id, run]));
  });
  const [fixedMonday] = useState(() => !!plan && logs.some((log) => log.plan_id === plan.id));
  const [replacing] = useState(plan ? null : replaces);   // only the plan the coach was told about is ended
  const [monday, setMonday] = useState(plan?.first_monday ?? startMonday(today));
  const [weeks, setWeeks] = useState<WeekDraft[] | null>(() => (plan ? draftOf(plan.weeks) : null));
  const [open, setOpen] = useState<string[]>(() => [String(plan ? Math.min(Math.max(weekNow(plan, today), 1), plan.weeks.length) : 1)]);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState<"publishing" | "reading" | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [said, setSaid] = useState("");
  const [copying, setCopying] = useState({ open: false, from: 1 });
  const root = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); }, []);

  const first = useRef(JSON.stringify([monday, weeks]));
  const dirty = !!weeks && JSON.stringify([monday, weeks]) !== first.current;
  const problems = useMemo(() => (checked && weeks ? planProblemsOf(weeks, logged) : []), [checked, weeks, logged]);

  /** Once what is about to be drawn is there. */
  const focus = (find: string | (() => HTMLElement | null | undefined)) => setTimeout(() => (typeof find === "string" ? root.current?.querySelector<HTMLElement>(find) : find())?.focus());
  /** What was pressed before a question, which takes the focus back when the coach stays. */
  const pressed = useRef<Element | null>(null);
  const backToPressed = (event: Event) => {
    event.preventDefault();
    (pressed.current?.isConnected ? (pressed.current as HTMLElement) : title.current)?.focus();
  };
  const openAlso = (numbers: number[]) => setOpen((now) => Array.from(new Set([...now, ...numbers.map(String)])));
  const changeWeek = (number: number, change: (week: WeekDraft) => WeekDraft) => {
    setSaid("");
    setWeeks((all) => all && all.map((week, i) => (i === number - 1 ? change(week) : week)));
  };
  const changeRun = (number: number, id: string, change: Partial<RunDraft>) =>
    changeWeek(number, (week) => ({ ...week, runs: week.runs.map((run) => (run.id === id ? { ...run, ...change } : run)) }));

  // ---------------------------------------------------------------- leaving
  const asking = useRef<{ go: () => void; went: boolean } | null>(null);
  const chosen = useRef<{ go: () => void; went: boolean } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const askToLeave = (go: () => void, went: boolean) => { pressed.current = document.activeElement; asking.current = { go, went }; setLeaving(true); };
  useLeaveGuard(dirty, (go) => askToLeave(go, true), true);
  // Back goes at once. While the page it goes to is loading, React no longer updates this one, so the question has to be gone before.
  useEffect(() => onBack(() => flushSync(() => setLeaving(false))), []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const leave = () => { chosen.current = asking.current; setLeaving(false); };
  const questionClosed = () => {
    const to = chosen.current;
    asking.current = chosen.current = null;
    if (!to) return;
    const gone = leavingNow();
    to.go();
    gone();
    onDone(to.went);
  };

  // ---------------------------------------------------------------- saving
  const publish = async () => {
    if (!weeks || busy) return;
    if (plan && !dirty) return onDone(false);   // nothing to save
    const found = planProblemsOf(weeks, logged);
    setChecked(true);
    setFailure(null);
    setChanged(false);
    if (found.length) {
      openAlso(found.map((problem) => problem.week));
      focus('[aria-invalid="true"], [data-problem]');
      return;
    }
    setBusy("publishing");
    try {
      const plannedWeeks = byDay(weeksOf(weeks, logged));
      await (plan ? saving.change(plan, monday, plannedWeeks) : saving.start(monday, plannedWeeks, replacing));
      toast({ title: "Running plan published", description: RUNNING_LIVE ? `${name ?? "Your client"} sees it in the app.` : undefined });
      // Asked about leaving meanwhile: it is saved, so go there.
      if (asking.current) leave(); else onDone(false);
    } catch (error) {
      setBusy(null);
      if (error instanceof PlanChanged) setChanged(true);
      else setFailure(`Couldn't publish the plan. Everything you typed is still here. ${refusal(error) ?? "Check your connection and try again."}`);
    }
  };
  const loadNewest = async () => {
    setBusy("reading");
    setFailure(null);
    try {
      const newest = await saving.readAgain();
      onNewest(newest.plan, newest.logs);
    } catch {
      setBusy(null);
      setFailure("Couldn't load the newest plan. Check your connection and try again.");
    }
  };

  // ---------------------------------------------------------------- the first step
  const cancel = <Button type="button" variant="ghost" disabled={busy === "publishing"} onClick={() => (dirty ? askToLeave(() => {}, false) : onDone(false))}>Cancel</Button>;
  if (!weeks) {
    return (
      <div ref={root}>
        <Section title="New running plan" titleRef={title}>
          <FirstStep
            today={today}
            monday={monday}
            onMonday={setMonday}
            cancel={cancel}
            onDone={(count, days) => {
              const made = blankWeeks(count, days, newId);
              setWeeks(made);
              focus(`[data-run="${made[0].runs[0].id}"] [data-field="type"]`);
            }}
          />
        </Section>
      </div>
    );
  }

  // ---------------------------------------------------------------- the weeks
  const copy = (from: number) => {
    setWeeks(copyToLater(weeks, from, new Set(logged.keys()), newId));
    setSaid(`Copied to ${laterWeeks(from, weeks.length)}`);
  };
  const askToCopy = (from: number) => { pressed.current = document.activeElement; setCopying({ open: true, from }); };
  const addRun = (number: number) => {
    const day = freeDay(weeks[number - 1].runs);
    if (!day) return;
    const run = blankRun(day, newId());
    changeWeek(number, (week) => ({ ...week, runs: [...week.runs, run].sort((a, b) => a.day - b.day) }));
    focus(`[data-run="${run.id}"] [data-field="type"]`);
  };
  const addWeek = () => {
    const [week] = blankWeeks(1, weeks[weeks.length - 1].runs.map((run) => run.day), newId);
    setSaid("");
    setWeeks([...weeks, week]);
    openAlso([weeks.length + 1]);
    focus(week.runs.length ? `[data-run="${week.runs[0].id}"] [data-field="type"]` : `[data-week="${weeks.length + 1}"] [data-add-run]`);
  };
  const lastIsLogged = weeks[weeks.length - 1].runs.some((run) => logged.has(run.id));

  return (
    <div ref={root}>
      <Section title={plan ? "Change running plan" : "New running plan"} titleRef={title}>
        {/* Nothing can be typed while it is on its way: it wouldn't be in the plan that is published. */}
        <fieldset disabled={!!busy} className="min-w-0 space-y-4 [&_:is(input,select,textarea,button)]:scroll-mb-40 [&_:is(input,select,textarea,button)]:scroll-mt-6">
          <div className={CARD}>
            {fixedMonday
              ? <p className="text-sm text-muted-foreground">First Monday: <span className="font-semibold text-foreground">{dayText(monday)}</span>. It can't change once a run is logged.</p>
              : <MondayField today={today} value={monday} onChange={setMonday} />}
          </div>
          <Accordion type="multiple" value={open} onValueChange={setOpen} className="space-y-3">
            {weeks.map((week, i) => (
              <WeekFields
                key={i}
                number={i + 1}
                dates={weekDates(monday, i + 1)}
                week={week}
                logged={logged}
                problems={problems.filter((problem) => problem.week === i + 1)}
                onNote={(note) => changeWeek(i + 1, (was) => ({ ...was, note }))}
                onRun={(id, change) => changeRun(i + 1, id, change)}
                onRemove={(id) => { changeWeek(i + 1, (was) => ({ ...was, runs: was.runs.filter((run) => run.id !== id) })); focus(`[data-week="${i + 1}"] [data-add-run]`); }}
                onAdd={() => addRun(i + 1)}
                copy={i + 1 < weeks.length ? (
                  <Button type="button" variant="secondary" onClick={() => (copyReplaces(weeks, i + 1, new Set(logged.keys())) ? askToCopy(i + 1) : copy(i + 1))}>
                    {i ? `Copy week ${i + 1} to later weeks` : "Copy week 1 to all weeks"}
                  </Button>
                ) : null}
              />
            ))}
          </Accordion>
          <div className="flex flex-wrap items-center gap-2">
            {weeks.length < MAX_WEEKS ? <Button type="button" variant="outline" data-add-week onClick={addWeek}>Add a week</Button> : null}
            {weeks.length > 1 && !lastIsLogged ? (
              <Button type="button" variant="ghost" onClick={() => { setSaid(""); setWeeks(weeks.slice(0, -1)); focus("[data-add-week]"); }}>Remove last week</Button>
            ) : null}
            <p role="status" className="text-sm text-muted-foreground">{said}</p>
          </div>
        </fieldset>

        <div className="z-10 space-y-3 rounded-lg bg-card p-4 shadow-float md:sticky md:bottom-0">
          {changed ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-warning-soft px-4 py-3">
              <p className="text-sm text-foreground"><span className="font-semibold">The plan changed while you were editing.</span> Nothing was overwritten. The newest plan takes the place of what you typed here.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" disabled={!!busy} onClick={() => void loadNewest()}>Load the newest plan</Button>
                <Button type="button" variant="ghost" disabled={!!busy} onClick={() => setChanged(false)}>Keep editing</Button>
              </div>
            </div>
          ) : null}
          {failure ? <p role="alert" className="rounded-md bg-danger-soft px-4 py-3 text-sm text-danger">{failure}</p> : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 text-sm text-muted-foreground">
              {replacing ? <p className="font-semibold text-foreground">This ends the current plan. Logged runs stay.</p> : null}
              <p>{RUNNING_LIVE ? "Clients see it in the web app. The phone app shows it from its next version on." : "Clients can't see running plans yet."}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {cancel}
              <Button type="button" disabled={!!busy} onClick={() => void publish()}>{busy === "publishing" ? "Publishing…" : "Publish"}</Button>
            </div>
          </div>
        </div>
      </Section>

      <AlertDialog open={copying.open} onOpenChange={(next) => { if (!next) setCopying({ ...copying, open: false }); }}>
        <AlertDialogContent onCloseAutoFocus={backToPressed}>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace the runs?</AlertDialogTitle>
            <AlertDialogDescription>This replaces the runs in {laterWeeks(copying.from, weeks.length)}. Logged runs stay.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => copy(copying.from)}>Replace runs</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={leaving} onOpenChange={(next) => { if (!next) setLeaving(false); }}>
        <AlertDialogContent onCloseAutoFocus={(event) => { if (!chosen.current) backToPressed(event); else event.preventDefault(); questionClosed(); }}>
          <AlertDialogHeader>
            <AlertDialogTitle>{busy === "publishing" ? "Still publishing" : "Leave without publishing?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {busy === "publishing" ? "The plan is being published, and you go on once it is. If you leave now and it fails, what you typed is lost." : "What you changed in this plan is lost."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{busy === "publishing" ? "Stay" : "Keep editing"}</AlertDialogCancel>
            <Button type="button" variant="ghost" className="text-danger" onClick={leave}>{busy === "publishing" ? "Leave now" : "Leave without publishing"}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function MondayField({ today, value, onChange }: { today: string; value: string; onChange: (monday: string) => void }) {
  const [thisWeek, nextWeek] = mondays(today);
  // A plan being changed may have begun before this week.
  const choices = Array.from(new Set([value, ...mondays(today)])).sort();
  return (
    <Field label="First Monday" className="max-w-xs">
      {(props) => (
        <select {...props} value={value} onChange={(e) => onChange(e.target.value)} className={SELECT}>
          {choices.map((day) => <option key={day} value={day}>{dayText(day)}{day === thisWeek ? " (this week)" : day === nextWeek ? " (next week)" : ""}</option>)}
        </select>
      )}
    </Field>
  );
}

/** When it starts, how long it is, and on which days there is a run. */
function FirstStep({ today, monday, onMonday, cancel, onDone }: { today: string; monday: string; onMonday: (monday: string) => void; cancel: ReactNode; onDone: (weeks: number, days: number[]) => void }) {
  const [count, setCount] = useState("8");
  const [days, setDays] = useState<number[]>([]);
  const [checked, setChecked] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const weeks = weekCount(count);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (weeks && days.length) onDone(weeks, days);
    else setTimeout(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-problem]')?.focus());
  };
  const noDay = checked && !days.length;
  return (
    <form ref={form} noValidate onSubmit={submit} className={cn(CARD, "space-y-5")}>
      <div className="grid gap-4 sm:grid-cols-2">
        <MondayField today={today} value={monday} onChange={onMonday} />
        <Field label="Number of weeks" className="max-w-xs" error={checked && !weeks ? `Give a whole number from 1 to ${MAX_WEEKS}` : undefined}>
          {(props) => <Input {...props} inputMode="numeric" autoComplete="off" value={count} onChange={(e) => setCount(e.target.value)} className={cn("tabular-nums", checked && !weeks && "border-danger")} />}
        </Field>
      </div>
      <fieldset aria-describedby={noDay ? "running-days-error" : undefined}>
        <legend className="text-sm font-medium">Running days</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {WEEKDAYS.map((name, i) => {
            const on = days.includes(i + 1);
            return (
              <button
                key={name}
                type="button"
                aria-pressed={on}
                aria-label={name}
                data-problem={noDay && i === 0 ? "" : undefined}
                onClick={() => setDays(on ? days.filter((day) => day !== i + 1) : [...days, i + 1])}
                className={cn(
                  "h-11 min-w-[56px] rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background",
                  on ? "bg-brand-soft text-brand-ink shadow-raised" : "bg-sunken text-muted-foreground shadow-sunken hover:text-foreground",
                )}
              >
                {name.slice(0, 3)}
              </button>
            );
          })}
        </div>
        {noDay ? <p id="running-days-error" className="mt-2 text-xs font-medium text-danger">Choose at least one day</p> : null}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button type="submit">Set up weeks</Button>
        {cancel}
      </div>
    </form>
  );
}

function WeekFields({ number, dates, week, logged, problems, onNote, onRun, onRemove, onAdd, copy }: {
  number: number; dates: string; week: WeekDraft; logged: ReadonlyMap<string, PlannedRun>; problems: PlanProblem[]; onNote: (note: string) => void;
  onRun: (id: string, change: Partial<RunDraft>) => void; onRemove: (id: string) => void; onAdd: () => void; copy: ReactNode;
}) {
  const runs = week.runs.length;
  const note = problems.find((problem) => problem.runId === null && problem.field === "note")?.message;
  const whole = problems.find((problem) => problem.field === "plan")?.message;
  return (
    <AccordionItem value={String(number)} data-week={number} className="rounded-lg border-0 bg-card shadow-raised">
      <AccordionTrigger className="gap-3 rounded-lg px-[22px] py-4 text-left hover:no-underline">
        <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <span className="min-w-0">
            <span className="block font-display text-base font-medium text-foreground">Week {number} · {dates}</span>
            <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{runs === 0 ? "No runs" : runs === 1 ? "1 run" : `${runs} runs`}</span>
          </span>
          {problems.length ? <StatusChip tone="danger" label="To finish" /> : null}
        </span>
      </AccordionTrigger>
      <AccordionContent className="px-[22px] pb-5 pt-1">
        <Field label="Note for the week" error={note}>
          {(props) => <Textarea {...props} rows={1} value={week.note} placeholder="Optional" onChange={(e) => onNote(e.target.value)} className={cn("min-h-11 py-2.5", note && "border-danger")} />}
        </Field>
        <div className="divide-y divide-border">
          {week.runs.map((run) => {
            const done = logged.get(run.id);
            return done
              ? <LoggedRunLine key={run.id} run={done} />
              : <RunFields key={run.id} run={run} problems={problems} onChange={(change) => onRun(run.id, change)} onRemove={() => onRemove(run.id)} />;
          })}
        </div>
        {whole ? <p id={`week-${number}-problem`} className="pt-3 text-xs font-medium text-danger">{whole}</p> : null}
        <div className="flex flex-wrap gap-2 pt-3">
          {runs < 7 ? <Button type="button" variant="outline" data-add-run data-problem={whole ? "" : undefined} aria-describedby={whole ? `week-${number}-problem` : undefined} onClick={onAdd}>Add run</Button> : null}
          {copy}
        </div>
      </AccordionContent>
    </AccordionItem>
  );
}
