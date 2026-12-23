import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { supabase } from "@/lib/supabase";
import { Skeleton } from "@/components/ui/skeleton";
import { useClientRow } from "@/components/client/ClientHeader";
import { fetchPublishedPlan } from "@/hooks/useClientMealPlan";
import { clientPath } from "@/lib/client-routes";
import { mealTotals, supplementsLine, trainingWords, updatedWords, type MealTotal } from "@/lib/client-overview";
import { formatKcal, targetNote } from "@/lib/nutrition/summary";
import { OverviewCard, PartError } from "./OverviewCard";
import { LINK } from "./WeeklyCard";

const BAR = { on: "bg-foreground", near: "bg-warning", off: "bg-danger", none: "bg-foreground" };
const reading = <Skeleton className="h-10 w-full bg-card" />;

function Well({ title, edit, editLabel, children }: { title: string; edit: string; editLabel: string; children: ReactNode }) {
  return (
    <div className="rounded-md bg-sunken px-3.5 py-2 pb-3.5 shadow-sunken">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-xs text-muted-foreground">{title}</h3>
        <Link href={edit} aria-label={editLabel} className={LINK}>Edit</Link>
      </div>
      {children}
    </div>
  );
}

/** Whole kcal and grams, as the difference under the bar is counted. */
function Total({ total, unit, after }: { total: MealTotal; unit: "kcal" | "g"; after: string }) {
  const { planned, target, missing } = total;
  const units = unit === "kcal" ? "" : " g";
  if (planned === null) {
    return (
      <div className="text-sm">
        <p className="text-foreground">{missing}</p>
        {target !== null ? <p className="text-xs text-muted-foreground">Target {formatKcal(target)} {unit}{after}</p> : null}
      </div>
    );
  }
  const note = target === null ? null : targetNote(planned, target, unit);
  return (
    <div className="space-y-1">
      <p className="text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">{formatKcal(planned)}{units}</span>
        {target === null ? ` ${after ? "" : unit}${after.trim()}` : ` of ${formatKcal(target)} ${unit}${after}`}
      </p>
      {note ? (
        <>
          <div aria-hidden className="h-2 overflow-hidden rounded-full bg-card">
            <div className={`h-full rounded-full ${BAR[note.status]}`} style={{ width: `${note.fill * 100}%` }} />
          </div>
          <p className="text-xs text-muted-foreground">{note.note}</p>
        </>
      ) : null}
    </div>
  );
}

function Training({ clientId, json, today }: { clientId: string; json: string | null; today: Date }) {
  const plan = trainingWords(json);
  const { data: updated } = useQuery({
    queryKey: ["client-overview-training", clientId, json],
    enabled: !!plan,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const config = JSON.parse(json!);
      let query = supabase.from("workout_plans").select("*").eq("user_id", clientId)
        .eq("level", config.level).eq("workout_type", config.workoutType).eq("days_per_week", config.daysPerWeek);
      query = config.subCategory ? query.eq("sub_category", config.subCategory) : query.is("sub_category", null);
      const { data, error } = await query;
      if (error) throw error;
      // Saving a plan writes its rows anew. Nothing of their own (a template is shown): no date.
      return (data ?? []).flatMap((r: any) => [r.updated_at, r.created_at]).filter(Boolean)
        .reduce((max: string | null, at: string) => (max && Date.parse(max) >= Date.parse(at) ? max : at), null) as string | null;
    },
  });
  if (!plan) return <p className="text-sm text-muted-foreground">No training plan yet</p>;
  const when = updatedWords(updated, today);
  return (
    <>
      <p className="text-sm font-semibold text-foreground">{plan.words}</p>
      {plan.assessment ? <p className="text-xs text-muted-foreground">Given to every new client, not made for them.</p> : null}
      {when ? <p className="text-xs text-muted-foreground">{when}</p> : null}
    </>
  );
}

function MealPlan({ clientId }: { clientId: string }) {
  const { data, isError, refetch } = useQuery({
    queryKey: ["client-published-plan", clientId],
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: () => fetchPublishedPlan(clientId),
  });
  if (isError && !data) return <PartError what="the meal plan" onRetry={() => void refetch()} />;
  if (!data) return reading;
  if (!data.pointer || !data.draft) return <p className="text-sm text-muted-foreground">No meal plan yet</p>;
  const totals = mealTotals(data.draft, data.pointer);
  return (
    <div className="space-y-3">
      <Total total={totals.kcal} unit="kcal" after="" />
      <Total total={totals.protein} unit="g" after=" protein" />
    </div>
  );
}

export function PlansCard({ clientId, today, className }: { clientId: string; today: Date; className?: string }) {
  const row = useClientRow(clientId);
  const failed = row.unread ? <PartError what="the plan" onRetry={() => void row.refetch()} /> : null;
  return (
    <OverviewCard title="Current plans" className={className}>
      <Well title="Training" edit={clientPath(clientId, "training")} editLabel="Edit the training plan">
        {failed ?? (row.data ? <Training clientId={clientId} json={row.data.active_workout_plan} today={today} /> : reading)}
      </Well>
      <Well title="Meal plan" edit={clientPath(clientId, "nutrition")} editLabel="Edit the meal plan">
        <MealPlan clientId={clientId} />
      </Well>
      {row.data ? (
        <dl className="flex flex-wrap justify-between gap-x-3 text-sm">
          <dt className="text-muted-foreground">Supplements</dt>
          <dd className="min-w-0 font-semibold text-foreground [overflow-wrap:anywhere]">{supplementsLine(row.data.supplements_data)}</dd>
        </dl>
      ) : null}
    </OverviewCard>
  );
}
