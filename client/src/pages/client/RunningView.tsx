import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { useSearch } from "wouter";
import { weekNow, type RunLog, type RunningPlan } from "@shared/running-plan";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { CARD, CardError, CardSkeleton } from "@/components/overview/OverviewCard";
import { StatusChip } from "@/components/dash/StatusChip";
import { Button } from "@/components/ui/button";
import { EndPlan } from "@/components/running/EndPlan";
import { PlanEditor } from "@/components/running/PlanEditor";
import { Section } from "@/components/training/Section";
import { WeekCard, type Runs } from "@/components/running/WeekCard";
import { useClientRow } from "@/components/client/ClientHeader";
import { useAuth } from "@/contexts/AuthContext";
import { useRunningPlan, type RunReply } from "@/hooks/useRunningPlan";
import { useToday } from "@/hooks/useToday";
import { firstName } from "@/lib/client-facts";
import { workoutPlanOf } from "@/lib/coach-roster";
import { planDates, planStands, weeksShown } from "@/lib/running";
import { cn, userRole } from "@/lib/utils";

/** A client's running plan for their coach: the weeks, each logged run beside what was planned, and the replies. `&run=` opens one run. */
export default function RunningView({ clientId }: { clientId: string }) {
  const { data: client } = useClientRow(clientId);
  const { plans, logs, replies, strengthDays, failed, retry } = useRunningPlan(clientId);
  const name = firstName(client?.full_name);
  // A read that fails while a plan is being written is said afterwards: the error would take away what was typed.
  const [writing, setWriting] = useState(false);

  if (failed && !writing) return <CardError what={name ? `${name}'s running plan` : "the running plan"} onRetry={retry} />;
  if (!client || !plans || !logs || !replies) return <CardSkeleton label="Loading the running plan" lines={5} />;
  return (
    <Plans
      clientId={clientId} name={name} plans={plans} logs={logs} replies={replies} onWriting={setWriting}
      strengthDays={strengthDays} strengthTarget={workoutPlanOf(client.active_workout_plan).target}
    />
  );
}

function Plans({ clientId, name, plans, logs, replies, strengthDays, strengthTarget, onWriting }: {
  clientId: string; name: string | null; plans: RunningPlan[]; logs: RunLog[]; replies: RunReply[]; strengthDays: string[] | undefined; strengthTarget: number;
  onWriting: (writing: boolean) => void;
}) {
  const { user } = useAuth();
  const today = format(useToday(), "yyyy-MM-dd");
  const asked = new URLSearchParams(useSearch()).get("run");
  const [taken, setTaken] = useState<string | null>(null);

  // An alert names the planned run. It may be in a plan that has ended since.
  const askedLog = logs.find((log) => log.run_id === asked);
  const active = plans.find((plan) => plan.status === "active");
  const earlier = plans.filter((plan) => plan !== active);
  const inEarlier = earlier.find((plan) => plan.id === askedLog?.plan_id)?.id;
  const [openPlans, setOpenPlans] = useState<string[]>(inEarlier ? [inEarlier] : []);
  useEffect(() => { if (inEarlier) setOpenPlans((open) => (open.includes(inEarlier) ? open : [...open, inEarlier])); }, [inEarlier]);

  // Making or changing a plan takes the place of the view. `round` starts the editor over from another plan.
  const [editing, setEditor] = useState<{ plan: RunningPlan | null; round: number; logs?: RunLog[] } | null>(null);
  const setEditing = (next: typeof editing) => { setEditor(next); onWriting(!!next); };
  // An alert about a run was opened: the editor makes way. One with changes has asked before the address changed.
  const askedBefore = useRef(asked);
  useEffect(() => {
    if (asked && asked !== askedBefore.current) setEditing(null);
    askedBefore.current = asked;
  }, [asked]);
  const title = useRef<HTMLHeadingElement>(null);
  const toTitle = useRef(false);
  useEffect(() => {
    if (editing || !toTitle.current) return;
    toTitle.current = false;
    title.current?.focus();
  }, [editing]);
  if (editing) {
    return (
      <PlanEditor
        key={editing.round}
        clientId={clientId}
        name={name}
        today={today}
        plan={editing.plan}
        logs={editing.logs ?? logs}
        replaces={active?.id ?? null}
        onDone={(went) => { toTitle.current = !went; setEditing(null); }}
        onNewest={(plan, newest) => { toTitle.current = !plan; setEditing(plan && { plan, logs: newest, round: editing.round + 1 }); }}
      />
    );
  }
  const make = () => setEditing({ plan: null, round: 0 });

  const runs: Runs = {
    clientId, name, today, logs, strengthDays, strengthTarget,
    replies: new Map(replies.map((reply) => [reply.run_log_id, reply])),
    mayReply: userRole(user) === "coach",
    // The run takes the focus once. After that its week can be closed and opened like any other.
    focusOn: asked !== taken ? asked : null,
    onFocused: setTaken,
  };

  return (
    <div className="space-y-8">
      <Section
        title="Running plan"
        titleRef={title}
        actions={active ? (
          <div className="flex flex-wrap items-center gap-1 sm:gap-2">
            <Button type="button" variant="outline" onClick={() => setEditing({ plan: active, round: 0 })}>Change plan</Button>
            <Button type="button" variant="ghost" className="px-3 sm:px-5" onClick={make}>New plan</Button>
            <EndPlan plan={active} name={name} onEnded={() => title.current?.focus()} />
          </div>
        ) : null}
      >
        {active ? (
          <>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span>{planDates(active, today)}</span>
              <StatusChip tone="brand" dot={false} label={planStands(active, today)} />
            </p>
            <Weeks key={active.id} plan={active} runs={runs} asked={askedLog} />
          </>
        ) : (
          <div className={CARD}>
            <p className="font-display text-lg font-medium text-foreground">{earlier.length ? "No running plan now" : "No running plan yet"}</p>
            <p className="mt-1 text-sm text-muted-foreground">Plan {name ? `${name}'s` : "their"} runs week by week, and reply to each one they log.</p>
            <Button type="button" className="mt-4" onClick={make}>Create running plan</Button>
          </div>
        )}
      </Section>
      {earlier.length ? (
        <Section title="Earlier plans">
          <Accordion type="multiple" value={openPlans} onValueChange={setOpenPlans} className="space-y-3">
            {earlier.map((plan) => (
              <AccordionItem key={plan.id} value={plan.id} className="border-0">
                <AccordionTrigger className={cn(CARD, "py-4 text-left hover:no-underline")}>
                  <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1 pr-3">
                    <span className="font-display text-base font-medium text-foreground">{planDates(plan, today)}</span>
                    <span className="text-xs font-normal text-muted-foreground">{planStands(plan, today)}</span>
                  </span>
                </AccordionTrigger>
                <AccordionContent className="px-0.5 pb-3 pt-3">
                  <Weeks plan={plan} runs={runs} asked={askedLog} />
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </Section>
      ) : null}
    </div>
  );
}

/** A plan's weeks, one card each. Of the active plan the current week is open, or the first before the start and the last after the end. */
function Weeks({ plan, runs, asked }: { plan: RunningPlan; runs: Runs; asked: RunLog | undefined }) {
  const weeks = weeksShown(plan, runs.logs);
  const askedWeek = asked?.plan_id === plan.id ? String(asked.week_number) : null;
  const [open, setOpen] = useState<string[]>(() => {
    const now = plan.status === "active" ? [String(Math.min(Math.max(weekNow(plan, runs.today), 1), plan.weeks.length))] : [];
    return askedWeek && !now.includes(askedWeek) ? [...now, askedWeek] : now;
  });
  useEffect(() => { if (askedWeek) setOpen((all) => (all.includes(askedWeek) ? all : [...all, askedWeek])); }, [askedWeek, asked?.id]);

  return (
    <Accordion type="multiple" value={open} onValueChange={setOpen} className="space-y-3">
      {weeks.map((week, i) => <WeekCard key={i} plan={plan} number={i + 1} week={week} runs={runs} />)}
    </Accordion>
  );
}
