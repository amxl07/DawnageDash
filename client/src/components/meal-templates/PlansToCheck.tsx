import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { clientPath } from "@/lib/client-routes";
import { plansToCheck, type PlanToCheck } from "@/lib/nutrition/plan-checks";
import type { MealPlanRow } from "@/lib/nutrition/plan-io";
import { readAll } from "@/lib/read-all";
import { supabase } from "@/lib/supabase";

type Owner = Parameters<typeof plansToCheck>[0][number];
/** The clients go a part at a time, to keep the address short. */
const PART = 50;

/** `coachId` null: the clients of every coach, for an admin. A completed client has no coach, and nobody to put the plan right. */
async function readPlansToCheck(coachId: string | null): Promise<PlanToCheck[]> {
  const clients = (await readAll((a, b) => {
    const all = supabase.from("users").select("id, full_name, email, active_meal_plan").eq("role", "client").not("active_meal_plan", "is", null);
    return (coachId ? all.eq("coach_id", coachId) : all.not("coach_id", "is", null)).order("id").range(a, b);
  })) as unknown as Owner[];
  const parts = Array.from({ length: Math.ceil(clients.length / PART) }, (_, i) => clients.slice(i * PART, (i + 1) * PART));
  const rows = await Promise.all(parts.map((part) => readAll((a, b) => supabase.from("meal_plans")
    .select("user_id, meal_type, day_of_week, description, calories, protein, carbs, fats, items, calories_target, diet_type, updated_at")
    .in("user_id", part.map((c) => c.id)).order("id").range(a, b))));
  return plansToCheck(clients, rows.flat() as unknown as (MealPlanRow & { user_id: string })[]);
}

const FEW = 5;

/** Plans that went out before the builder asked about odd amounts, or on purpose. Shows only when there are any. */
export function PlansToCheck({ coachId }: { coachId: string | null }) {
  const { data, isError, isFetching, refetch } = useQuery({ queryKey: ["plans-to-check", coachId], queryFn: () => readPlansToCheck(coachId), staleTime: 0 });
  const [all, setAll] = useState(false);
  if (isError && !data) {
    return (
      <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warning-soft py-2.5 pl-5 pr-3 text-sm font-medium text-warning">
        Couldn't check your clients' plans for odd amounts.
        <Button size="sm" variant="outline" disabled={isFetching} onClick={() => void refetch()}>{isFetching ? "Retrying…" : "Retry"}</Button>
      </div>
    );
  }
  if (!data || data.length === 0) return null;
  const shown = all ? data : data.slice(0, FEW);
  return (
    <section aria-labelledby="plans-to-check-title" className="mb-4 flex flex-col gap-3 rounded-lg bg-warning-soft p-5 text-sm">
      <div>
        <h2 id="plans-to-check-title" className="font-display text-lg font-medium leading-6 text-warning">Client plans to check ({data.length})</h2>
        <p className="text-warning">What these clients see is probably a mistake. Open the plan to put it right.</p>
      </div>
      <ul className="flex flex-col gap-1.5">
        {shown.map((c) => (
          <li key={c.id} className="rounded-md bg-card px-4 py-2.5">
            <Link href={clientPath(c.id, "nutrition")} className="rounded-sm font-semibold text-foreground underline-offset-2 outline-none [overflow-wrap:anywhere] hover:underline focus-visible:ring-2 focus-visible:ring-ring">{c.name}</Link>
            {c.doubts.map((d, i) => <p key={i} className="text-muted-foreground [overflow-wrap:anywhere]">{d}</p>)}
          </li>
        ))}
      </ul>
      {data.length > shown.length ? <Button size="sm" variant="outline" className="self-start" onClick={() => setAll(true)}>Show all {data.length}</Button> : null}
    </section>
  );
}
