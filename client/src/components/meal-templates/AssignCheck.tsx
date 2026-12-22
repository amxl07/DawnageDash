import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { TriangleAlert, X } from "lucide-react";
import { PlanTotals } from "@/components/meal-builder/PlanTotals";
import { useSettled } from "@/components/meal-builder/useSettled";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useFoods } from "@/hooks/useFoods";
import { useAuth } from "@/contexts/AuthContext";
import { ClientGone, fetchClientsNow } from "@/lib/clients-now";
import { shortAnswer } from "@/lib/nutrition/allergens";
import { checkClients, labelNote, type ClientCheck } from "@/lib/nutrition/assign";
import { dayNutrients } from "@/lib/nutrition/compute";
import type { MealPlanDraft } from "@/lib/nutrition/types";
import { shortDate } from "@/lib/short-date";

export interface AssignCheckProps {
  action: "Assign" | "Copy";
  plan: MealPlanDraft;
  /** About the plan itself. */
  notes: string[];
  ids: string[];
  onLeaveOut: (id: string) => void;
  onBack: () => void;
  onConfirm: (clients: ClientCheck[]) => void;
}

const count = (n: number) => `${n} ${n === 1 ? "client" : "clients"}`;

/** Step two: whose plan is replaced, and whom it may not suit. Nothing goes out before everything about these clients has been read. */
export function AssignCheck({ action, plan, notes, ids, onLeaveOut, onBack, onConfirm }: AssignCheckProps) {
  const asked = useRef(ids);   // leaving someone out needs no new read
  const { user } = useAuth();
  const now = useQuery({ queryKey: ["clients-now", asked.current], queryFn: () => fetchClientsNow(asked.current, user!.id), staleTime: 0, gcTime: 0 });
  const foods = useFoods();
  const failed = now.isError || (!!foods.error && foods.foods.length === 0);
  const loading = !failed && (!now.data || now.isFetching || foods.isLoading);
  const all = useMemo(() => (now.data && !loading ? checkClients(plan, now.data, foods.foods) : []), [now.data, loading, plan, foods.foods]);
  const clients = all.filter((c) => ids.includes(c.id));
  const label = useMemo(() => (loading ? null : labelNote(plan, foods.foods)), [loading, plan, foods.foods]);
  const settled = useSettled(!loading && !failed, null);
  const heading = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (!loading) heading.current?.focus(); }, [loading]);

  const [toCheck, noAnswer, clear] = (["check", "no answer", "clear"] as const).map((group) => clients.filter((c) => c.group === group));
  const replaced = clients.filter((c) => c.replaces !== null).length;

  return (
    <>
      {now.error instanceof ClientGone ? (
        <p role="alert" className="rounded-md bg-warning-soft px-4 py-3 font-medium text-warning">A client you chose isn't in your list any more. Go back: they are left out there. Nothing has been changed.</p>
      ) : failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md bg-danger-soft px-4 py-3 text-danger">
          <span>Couldn't read everything about these clients and foods, so nothing can be checked. Nothing has been changed.</span>
          <Button size="sm" variant="outline" onClick={() => { if (now.isError) void now.refetch(); if (foods.error) void foods.refetch(); }}>Retry</Button>
        </div>
      ) : loading ? (
        <div role="status" aria-label="Checking the clients" className="flex flex-col gap-2">{ids.slice(0, 4).map((id) => <Skeleton key={id} className="h-14 rounded-md bg-secondary" />)}</div>
      ) : (
        <div className="-mx-2 flex min-h-0 flex-col gap-4 overflow-y-auto px-2 pb-1">
          <div className="flex flex-col gap-1.5">
            <p ref={heading} tabIndex={-1} className="font-semibold text-foreground outline-none">
              {clients.length === 0 ? "Nobody is left in the list." : replaced === 0 ? `None of the ${clients.length === 1 ? "chosen clients has" : `${count(clients.length)} has`} a plan of their own yet.` : `This replaces the current plan of ${count(replaced)}${replaced < clients.length ? `; ${count(clients.length - replaced)} ${clients.length - replaced === 1 ? "has" : "have"} none yet` : ""}.`}
            </p>
            <PlanTotals totals={dayNutrients(plan.meals)} />
            {[...(label ? [label] : []), ...notes].map((n) => <p key={n} className="font-medium text-warning">{n}</p>)}
          </div>
          <ClientGroup title={`Check these first (${toCheck.length})`} clients={toCheck} onLeaveOut={onLeaveOut} />
          <ClientGroup title={`No allergy answer on file (${noAnswer.length})`} clients={noAnswer} onLeaveOut={onLeaveOut} />
          <ClientGroup title={`No warnings (${clear.length})`} clients={clear} onLeaveOut={onLeaveOut} />
        </div>
      )}
      <DialogFooter className="gap-2 sm:space-x-0">
        <Button variant="secondary" onClick={onBack}>Back</Button>
        <Button disabled={!settled || loading || failed || clients.length === 0} onClick={() => onConfirm(clients)}>{action} to {count(clients.length || ids.length)}</Button>
      </DialogFooter>
    </>
  );
}

function Warning({ children }: { children: ReactNode }) {
  return <span className="flex items-start gap-1.5 font-medium text-danger"><TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /><span className="min-w-0 break-words">{children}</span></span>;
}

/** What the client wrote, because only the coach can judge it. When no food matches it, that is what there is to check. */
function AllergyAnswer({ answer, matched }: { answer: string; matched: boolean }) {
  const [whole, setWhole] = useState(false);
  const short = shortAnswer(answer);
  const text = (
    <>
      Wrote “{whole ? answer : short}” about allergies.{matched ? null : " No food here matches by name."}
      {short === answer.trim() ? null : <>{" "}<button type="button" aria-expanded={whole} className="font-semibold text-foreground underline underline-offset-2" onClick={() => setWhole(!whole)}>{whole ? "Show less" : "Show all"}</button></>}
    </>
  );
  return matched ? <span className="break-words text-muted-foreground">{text}</span> : <Warning>{text}</Warning>;
}

function ClientGroup({ title, clients, onLeaveOut }: { title: string; clients: ClientCheck[]; onLeaveOut: (id: string) => void }) {
  if (clients.length === 0) return null;
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 className="font-display text-xs font-semibold uppercase tracking-[0.8px] text-muted-foreground">{title}</h3>
      <ul className="flex flex-col gap-1.5">
        {clients.map((c) => (
          <li key={c.id} aria-label={c.name} className="flex items-start gap-3 rounded-md bg-secondary py-2 pl-4 pr-2">
            <div className="flex min-w-0 grow flex-col gap-0.5 py-0.5">
              <span className="break-words font-semibold text-foreground">{c.name}</span>
              {c.warnings.map((w) => <Warning key={w}>{w}</Warning>)}
              {c.noDiet ? <span className="text-muted-foreground">No diet type on file.</span> : null}
              {c.allergies === "none on file" ? (c.group === "check" ? <span className="text-muted-foreground">No allergy answer on file.</span> : null) : c.allergies ? <AllergyAnswer {...c.allergies} /> : null}
              <span className="text-xs text-muted-foreground">
                {c.replaces ? `Now: ${c.replaces.pair}${c.replaces.publishedAt ? `, published ${shortDate(c.replaces.publishedAt)}` : ""}. It will be replaced.` : "No plan of their own yet."}
              </span>
              {c.hasDraft ? <span className="text-xs text-muted-foreground">Your unpublished changes for them stay on this device. They aren't part of this.</span> : null}
            </div>
            <Button variant="ghost" size="icon" className="h-9 min-h-9 w-9 shrink-0 text-muted-foreground" aria-label={`Leave out ${c.name}`} title="Leave out" onClick={() => onLeaveOut(c.id)}><X aria-hidden /></Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
