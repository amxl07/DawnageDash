import { AdherenceCard } from "@/components/overview/AdherenceCard";
import { PlansCard } from "@/components/overview/PlansCard";
import { ProgressCard } from "@/components/overview/ProgressCard";
import { TodayCard } from "@/components/overview/TodayCard";
import { WeeklyCard } from "@/components/overview/WeeklyCard";
import { WeightCard } from "@/components/overview/WeightCard";
import { useToday } from "@/hooks/useToday";

/** What a coach sees first when they open a client (spec §9). Each card loads and fails on its own. */
export default function OverviewTab({ clientId }: { clientId: string }) {
  const today = useToday();
  const props = { clientId, today };
  return (
    <div className="grid grid-cols-1 gap-[18px] md:grid-cols-3">
      <WeightCard {...props} className="md:col-span-2" />
      <AdherenceCard {...props} />
      <WeeklyCard {...props} className="md:col-span-2" />
      <PlansCard {...props} />
      <TodayCard {...props} />
      <ProgressCard clientId={clientId} className="md:col-span-2" />
    </div>
  );
}
