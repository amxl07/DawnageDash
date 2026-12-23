import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { supabase } from "@/lib/supabase";
import { checkInValues, type DailyRow } from "@/lib/client-overview";
import { CardError, CardSkeleton, OverviewCard, Pair } from "./OverviewCard";

export function TodayCard({ clientId, today, className }: { clientId: string; today: Date; className?: string }) {
  const day = format(today, "yyyy-MM-dd");
  const { data, isError, refetch } = useQuery({
    queryKey: ["client-overview-latest-check-in", clientId, day],
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase.from("daily_check_ins").select("*").eq("user_id", clientId).lte("date", day)
        .order("date", { ascending: false }).order("created_at", { ascending: false }).limit(1);
      if (error) throw error;
      return (data?.[0] ?? null) as DailyRow | null;
    },
  });

  const title = "Today's check-in";
  if (isError && data === undefined) return <CardError what="today's check-in" onRetry={() => void refetch()} className={className} />;
  if (data === undefined) return <CardSkeleton label="Loading today's check-in" className={className} />;
  if (!data) {
    return (
      <OverviewCard title={title} className={className}>
        <p className="text-sm text-muted-foreground">No check-ins yet</p>
      </OverviewCard>
    );
  }

  const isToday = data.date === day;
  const v = checkInValues(data);
  const at = data.created_at ? `, ${format(parseISO(data.created_at), "h:mm aaa")}` : "";
  return (
    <OverviewCard title={title} note={isToday ? `${format(today, "EEEE")}${at}` : undefined} className={className}>
      {isToday ? null : (
        <div>
          <p className="text-sm text-foreground">No check-in yet today</p>
          <p className="text-xs text-muted-foreground">Last check-in: {format(parseISO(data.date), "EEEE d MMM")}</p>
        </div>
      )}
      <dl className="grid grid-cols-2 gap-3">
        <Pair label="Weight" strong>{v.weight}</Pair>
        <Pair label="Sleep" strong>{v.sleep}</Pair>
        <Pair label="Energy" strong>{v.energy}</Pair>
        <Pair label="Stress" strong>{v.stress}</Pair>
        <Pair label="Workout" strong>{v.workout}</Pair>
        <Pair label="Nutrition" strong>{v.nutrition}</Pair>
      </dl>
    </OverviewCard>
  );
}
