import { format } from "date-fns";
import { useClientActivity, useClientRow } from "@/components/client/ClientHeader";
import { adherence, EMPTY } from "@/lib/client-overview";
import { CardError, CardSkeleton, OverviewCard } from "./OverviewCard";

/** A label, its number, and a bar when there is something to reach. */
function Measure({ label, value, of }: { label: string; value: number | null; of?: number }) {
  const shown = value === null ? EMPTY : value.toFixed(1);
  return (
    <div className="space-y-2">
      <div className="flex justify-between gap-3 text-sm">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="font-display font-semibold text-foreground">{shown}{of && value !== null ? <span className="font-normal text-muted-foreground"> / {of}</span> : null}</dd>
      </div>
      {of ? (
        <div aria-hidden className="h-2.5 overflow-hidden rounded-full bg-sunken shadow-sunken">
          <div className="h-full rounded-full bg-foreground" style={{ width: `${Math.min(100, ((value ?? 0) / of) * 100)}%` }} />
        </div>
      ) : null}
    </div>
  );
}

export function AdherenceCard({ clientId, today, className }: { clientId: string; today: Date; className?: string }) {
  const row = useClientRow(clientId);
  const activity = useClientActivity(clientId);

  if (row.unread || (activity.isError && !activity.data)) {
    return <CardError what="adherence" onRetry={() => { void activity.refetch(); if (row.unread) void row.refetch(); }} className={className} />;
  }
  if (!row.data || !activity.data) return <CardSkeleton label="Loading adherence" className={className} />;

  const a = adherence(row.data, activity.data.checkIns, today);
  return (
    <OverviewCard title="Adherence" note={a.starts ? `Starts ${format(a.starts, "d MMM")}` : a.since ? `Since ${format(a.since, "d MMM")}` : "Average per week, last 4 weeks"} className={className}>
      <dl className="space-y-4">
        <Measure label="Daily check-ins" value={a.checkIns} of={7} />
        <Measure label="Workouts" value={a.workouts} of={a.target || undefined} />
        <Measure label="Nutrition score" value={a.nutrition} of={10} />
      </dl>
    </OverviewCard>
  );
}
