/** The coach's newest alerts. A user may read only their own rows, so an admin viewing a coach asks for none. */
import { useQuery } from "@tanstack/react-query";
import { Bell, CalendarDays, ClipboardCheck, Clock, Footprints, Utensils, type LucideIcon } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/lib/supabase";
import { activityHref, activityTime } from "@/lib/today-text";

interface Alert { id: string; kind: string | null; title: string; data: { client_id?: unknown; url?: unknown } | null; created_at: string }

const ICONS: Record<string, LucideIcon> = { weekly_check_in: ClipboardCheck, clients_silent: Clock, packages_ending: CalendarDays, run_logged: Footprints, meals_logged: Utensils };

function Alerts({ coachId }: { coachId: string }) {
  const { data, isError, refetch } = useQuery({
    // The bell invalidates ["notifications", user id] when an alert arrives, which covers this key too.
    queryKey: ["notifications", coachId, "today"],
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async (): Promise<Alert[]> => {
      const { data, error } = await supabase.from("notifications").select("id, kind, title, data, created_at")
        .eq("user_id", coachId).order("created_at", { ascending: false }).limit(5);
      if (error) throw error;
      return data ?? [];
    },
  });

  if (!data) {
    return isError ? (
      <div>
        <p className="text-muted-foreground">Couldn't load your alerts.</p>
        <Button type="button" variant="secondary" className="mt-2" onClick={() => void refetch()}>Retry</Button>
      </div>
    ) : <Skeleton className="h-24 bg-secondary" />;
  }
  if (!data.length) return <p className="text-muted-foreground">No alerts yet.</p>;

  return (
    <ul className="space-y-3.5">
      {data.map((alert) => {
        const Icon = ICONS[alert.kind ?? ""] ?? Bell;
        const href = activityHref(alert.kind, alert.data);
        const words = (
          <>
            <span className="block break-words">{alert.title}</span>
            <span className="block text-xs tabular-nums text-muted-foreground">{activityTime(alert.created_at, new Date())}</span>
          </>
        );
        return (
          <li key={alert.id} className="flex items-start gap-3">
            <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sunken"><Icon className="h-[18px] w-[18px]" /></span>
            {href
              ? <Link href={href} className="min-h-11 min-w-0 flex-1 rounded-sm underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{words}</Link>
              : <span className="min-w-0 flex-1">{words}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** `onlyFor` names the coach when somebody else is looking. */
export function RecentActivity({ coachId, onlyFor }: { coachId: string | null; onlyFor: string | null }) {
  return (
    <section aria-labelledby="recent-activity" className="space-y-3.5 rounded-lg bg-card p-[22px] text-sm shadow-raised">
      <h2 id="recent-activity" className="font-display text-lg font-medium leading-6">Recent activity</h2>
      {onlyFor ? <p className="text-muted-foreground">Only {onlyFor} can see their alerts.</p> : coachId ? <Alerts coachId={coachId} /> : null}
    </section>
  );
}
