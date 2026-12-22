import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useShellClients, type ShellClient } from "@/components/shell/useShellData";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchPublishedPlan } from "@/hooks/useClientMealPlan";
import { firstName } from "@/lib/client-facts";
import { dayNutrients } from "@/lib/nutrition/compute";
import { DIET_LABELS } from "@/lib/nutrition/summary";
import type { MealPlanDraft } from "@/lib/nutrition/types";
import { shortDate } from "@/lib/short-date";
import { cn } from "@/lib/utils";
import { PlanTotals } from "./PlanTotals";
import { useFirstFew } from "./useFirstFew";

export interface CopyClientPickerProps {
  /** Whose plan is being started: left out of the list. */
  clientId: string;
  onPick: (plan: MealPlanDraft, clientName: string) => void;
}

const nameOf = (c: ShellClient) => c.full_name || c.email || "Client";

/** The coach's other clients. Opening one shows the plan it would bring; nothing is copied until the button is pressed. */
export function CopyClientPicker({ clientId, onPick }: CopyClientPickerProps) {
  const { clients, isLoading, isError, refetch } = useShellClients();
  const [find, setFind] = useState("");
  const [opened, setOpened] = useState<string | null>(null);
  const others = clients.filter((c) => c.id !== clientId).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const found = others.filter((c) => `${c.full_name ?? ""} ${c.email ?? ""}`.toLowerCase().includes(find.trim().toLowerCase()));
  const { shown, cut, showAll, startAgain } = useFirstFew(found);

  if (isLoading) {
    return <div role="status" aria-label="Loading clients" className="flex flex-col gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-11 rounded-md bg-secondary" />)}</div>;
  }
  if (isError) {
    return (
      <p role="alert" className="flex flex-wrap items-center gap-3 text-danger">
        Couldn't load your clients.
        <Button size="sm" variant="outline" onClick={() => void refetch()}>Retry</Button>
      </p>
    );
  }
  if (others.length === 0) return <p className="rounded-md bg-secondary px-4 py-3 text-muted-foreground">There are no other clients to copy from.</p>;
  return (
    <div className="flex flex-col gap-3">
      <Input aria-label="Find a client" placeholder="Find a client" value={find} onChange={(e) => { setFind(e.target.value); startAgain(); }} autoComplete="off" />
      {found.length === 0 ? <p className="px-1 text-muted-foreground">No clients match “{find.trim()}”.</p> : (
        <ul aria-label="Clients" className="flex flex-col gap-2">
          {shown.map((c) => {
            const open = opened === c.id;
            return (
              <li key={c.id} className="rounded-md bg-secondary">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpened(open ? null : c.id)}
                  className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-4 py-2 text-left font-semibold text-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="min-w-0 break-words">{nameOf(c)}</span>
                  <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground", open && "rotate-180")} aria-hidden />
                </button>
                {open ? <SourcePlan client={c} onPick={onPick} /> : null}
              </li>
            );
          })}
        </ul>
      )}
      {cut ? <Button variant="ghost" size="sm" className="self-start text-brand-ink" onClick={showAll}>Show all {found.length} clients</Button> : null}
    </div>
  );
}

function SourcePlan({ client, onPick }: { client: ShellClient; onPick: CopyClientPickerProps["onPick"] }) {
  const name = firstName(client.full_name) ?? client.email ?? "this client";
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ["plan-to-copy", client.id],
    queryFn: () => fetchPublishedPlan(client.id),
    gcTime: 0,   // always the plan as it is now, never one read earlier
    staleTime: 0,
  });
  const plan = data?.draft;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pb-3 pt-1">
      {isError ? (
        <>
          <span role="alert" className="text-danger">Couldn't load {name}'s plan.</span>
          <Button size="sm" variant="outline" disabled={isFetching} onClick={() => void refetch()}>Retry</Button>
        </>
      ) : !data ? <span role="status" className="text-muted-foreground">Loading {name}'s plan…</span>
        : !plan ? <span className="text-muted-foreground">{name} has no meal plan to copy.</span> : (
          <>
            <span className="flex flex-col gap-0.5">
              <PlanTotals totals={dayNutrients(plan.meals)} />
              <span className="text-xs text-muted-foreground">{DIET_LABELS[plan.dietType]}{data.publishedAt ? ` · published ${shortDate(data.publishedAt)}` : ""}</span>
            </span>
            <Button size="sm" variant="outline" onClick={() => onPick(plan, name)}>Copy {name}'s plan</Button>
          </>
        )}
    </div>
  );
}
