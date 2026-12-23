/** The coach's home page: who needs them today. */
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useShellUser, useViewedCoach } from "@/components/shell/useShellData";
import { NeedsYou } from "@/components/today/NeedsYou";
import { RecentActivity } from "@/components/today/RecentActivity";
import { ThisWeek } from "@/components/today/ThisWeek";
import { TodaySkeleton } from "@/components/today/TodaySkeleton";
import { TodayTiles } from "@/components/today/TodayTiles";
import { useAuth } from "@/contexts/AuthContext";
import { useCoachRoster } from "@/hooks/useCoachRoster";
import { firstName } from "@/lib/client-facts";
import { greeting, needsYou } from "@/lib/coach-roster";
import { summaryLine } from "@/lib/today-text";
import { userRole } from "@/lib/utils";

export default function CoachTodayPage() {
  const { user, viewedCoachId } = useAuth();
  const coachId = viewedCoachId || user?.id || null;
  // An admin viewing a coach sees the coach's page, greeted by the coach's name.
  const viewing = userRole(user) === "admin" && !!viewedCoachId;
  const me = useShellUser();
  const { data: viewed } = useViewedCoach();
  const name = firstName(viewing ? viewed?.full_name : me.fullName);
  const { entries, counts, week, today, isLoading, error, refetch } = useCoachRoster(coachId);
  // The clock, not the roster's `today`, which only moves on with the day.
  const hello = greeting(new Date(), name ?? "");

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="break-words font-display text-[32px] font-medium leading-[38px] tracking-[-0.8px] md:text-[44px] md:leading-[50px] md:tracking-[-1.2px]">
          {name ? hello : hello.replace(/, $/, "")}
        </h1>
        {isLoading ? <Skeleton className="h-6 w-72 max-w-full bg-sunken" />
          : error ? null
          : <p className="text-base tabular-nums text-muted-foreground">{entries.length ? summaryLine(needsYou(entries).length, counts.toReview) : "You have no clients yet"}</p>}
      </header>

      {isLoading ? <TodaySkeleton />
        : error ? (
          <div role="alert" className="max-w-xl rounded-lg bg-card p-6 text-sm shadow-raised">
            <p className="font-display text-lg font-medium">Couldn't load your clients</p>
            <p className="mt-1 text-muted-foreground">Check your connection and try again.</p>
            <Button type="button" className="mt-3" onClick={refetch}>Retry</Button>
          </div>
        ) : (
          <>
            <TodayTiles entries={entries} counts={counts} today={today} />
            <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
              <NeedsYou key={coachId} entries={entries} today={today} />
              <div className="grid min-w-0 gap-5 md:grid-cols-2 md:items-start lg:w-[300px] lg:shrink-0 lg:grid-cols-1">
                <ThisWeek week={week} />
                <RecentActivity coachId={coachId} onlyFor={viewing ? name ?? "this coach" : null} />
              </div>
            </div>
          </>
        )}
    </div>
  );
}
