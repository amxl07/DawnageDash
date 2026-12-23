import { useQuery } from "@tanstack/react-query";
import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/lib/supabase";
import { StatusChip } from "@/components/dash/StatusChip";
import { weightSummary, type WeightPoint } from "@/lib/client-facts";
import { chartDate, weightChart } from "@/lib/client-overview";
import { weightText } from "@/lib/roster-view";
import { CardError, CardSkeleton, OverviewCard } from "./OverviewCard";

const TICK = { fill: "hsl(var(--muted-foreground))", fontSize: 12 };

type Point = ReturnType<typeof weightChart>["points"][number];

function Chart({ chart }: { chart: ReturnType<typeof weightChart> }) {
  const { points, yTicks, xTicks } = chart;
  const [first, last] = [points[0], points[points.length - 1]];
  const day = (p: Point) => format(parseISO(p.date), "d MMM");
  const words = points.length === 1
    ? `One weight: ${last.kg} kg on ${day(last)}`
    : `Morning weight went from ${first.kg} kg on ${day(first)} to ${last.kg} kg on ${day(last)}, ${points.length} weights`;
  return (
    <div role="img" aria-label={words} className="h-[180px] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 14, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="hsl(var(--muted-foreground))" strokeOpacity={0.2} />
          <XAxis
            type="number" dataKey="day" domain={[0, Math.max(1, last.day)]} ticks={xTicks} interval="preserveStartEnd" tick={TICK} tickLine={false} axisLine={false}
            tickFormatter={(d: number) => format(chartDate(first.date, d), "d MMM")}
          />
          <YAxis type="number" domain={[yTicks[0], yTicks[yTicks.length - 1]]} ticks={yTicks} interval={0} width={34} tick={TICK} tickLine={false} axisLine={false} />
          <Tooltip
            cursor={{ stroke: "hsl(var(--muted-foreground))", strokeOpacity: 0.4 }}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as Point | undefined;
              return active && point ? (
                <div className="rounded-md bg-popover px-3 py-2 text-xs text-popover-foreground shadow-float">{day(point)} · <span className="font-semibold">{point.kg} kg</span></div>
              ) : null;
            }}
          />
          <Line
            type="linear" dataKey="kg" stroke="hsl(var(--chart-1))" strokeWidth={2.5} isAnimationActive={false} activeDot={{ r: 4, fill: "hsl(var(--chart-1))" }}
            dot={(props: { cx?: number; cy?: number; index?: number }) => (props.index === points.length - 1
              ? <circle key="last" data-testid="weight-last" cx={props.cx} cy={props.cy} r={5} fill="hsl(var(--brand))" stroke="hsl(var(--card))" strokeWidth={2} />
              : <g key={props.index} />)}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function WeightCard({ clientId, today, className }: { clientId: string; today: Date; className?: string }) {
  const day = format(today, "yyyy-MM-dd");
  const { data, isError, refetch } = useQuery({
    queryKey: ["client-overview-weights", clientId, day],
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      // The newest weights, not only those of 8 weeks: the latest one is shown however old it is.
      const { data, error } = await supabase.from("daily_check_ins").select("date, morning_weight").eq("user_id", clientId).lte("date", day)
        .order("date", { ascending: false }).limit(200);
      if (error) throw error;
      return (data ?? []) as WeightPoint[];
    },
  });

  if (isError && !data) return <CardError what="the weight" onRetry={() => void refetch()} className={className} />;
  if (!data) return <CardSkeleton label="Loading the weight" lines={4} className={className} />;

  const { latest, latestDate, change } = weightSummary(data, day);
  const chart = weightChart(data, day);
  const old = latestDate !== null && differenceInCalendarDays(today, parseISO(latestDate)) > 7;
  return (
    <OverviewCard title="Weight" aside={<p className="text-xs text-muted-foreground">Morning weight from daily check-ins · 8 weeks</p>} className={className}>
      {latest === null ? <p className="text-sm text-muted-foreground">No weights yet</p> : (
        <>
          <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="font-display text-[34px] font-medium leading-10 text-foreground">{latest}</span>
            <span className="text-muted-foreground">kg</span>
            <StatusChip tone="neutral" dot={false} className="ml-2" label={change === null ? weightText(change) : `${weightText(change)} in 30 days`} />
            {old ? <span className="text-xs text-muted-foreground">Last weighed {format(parseISO(latestDate!), "d MMM")}</span> : null}
          </p>
          {chart.points.length ? <Chart chart={chart} /> : <p className="text-sm text-muted-foreground">No weights in the last 8 weeks</p>}
        </>
      )}
    </OverviewCard>
  );
}
