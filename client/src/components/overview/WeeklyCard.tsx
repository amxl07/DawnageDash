import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { ReviewChip } from "@/components/weekly/ReviewChip";
import { sentWords } from "@/components/weekly/sent";
import { useClientRow } from "@/components/client/ClientHeader";
import { useWeeklyCheckIns } from "@/hooks/useWeeklyCheckIns";
import { takeBack } from "@/components/weekly/focus";
import { clientPath } from "@/lib/client-routes";
import { EMPTY, scoreOutOfTen, weekTitle } from "@/lib/client-overview";
import { CardError, CardSkeleton, OverviewCard, Pair, PartError } from "./OverviewCard";

export const LINK = "inline-flex min-h-11 items-center rounded-sm text-sm font-semibold text-brand-ink underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const said = (value: string | null | undefined) => value?.trim() || EMPTY;

export function WeeklyCard({ clientId, today, className }: { clientId: string; today: Date; className?: string }) {
  const weekly = useWeeklyCheckIns(clientId);
  const fullName = useClientRow(clientId).data?.full_name ?? null;
  const heading = useRef<HTMLHeadingElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [, setFailed] = useState(0);
  const owed = useRef(false);
  // The button is gone while it is marked; when it comes back after a failure it takes the focus again.
  // It may be drawn a little after the failure is known, so it is looked for after every draw until it is there.
  useEffect(() => {
    if (!owed.current || !button.current || button.current.disabled) return;
    owed.current = false;
    takeBack(button.current, heading.current);
  });

  if (weekly.checkInsFailed) return <CardError what="the weekly check-in" onRetry={weekly.retryCheckIns} className={className} />;
  if (!weekly.checkIns) return <CardSkeleton label="Loading the weekly check-in" lines={4} className={className} />;

  const latest = weekly.checkIns[0];
  if (!latest) {
    return (
      <OverviewCard title="Latest weekly check-in" className={className}>
        <p className="text-sm text-muted-foreground">No weekly check-in yet</p>
      </OverviewCard>
    );
  }
  const week = weekTitle(latest.week_start_date, today);
  const sent = sentWords(latest.created_at);
  const reviewed = weekly.reviewed?.has(latest.id);
  const mark = async () => {
    heading.current?.focus();
    if ((await weekly.mark(latest.created_at, fullName)) === false) {
      owed.current = true;
      setFailed((n) => n + 1);
    }
  };
  return (
    <OverviewCard
      ref={heading}
      title="Latest weekly check-in"
      note={week ? `${week} · sent ${sent}` : `Sent ${sent}`}
      aside={reviewed === undefined ? null : <ReviewChip createdAt={latest.created_at} reviewed={reviewed} today={today} />}
      className={className}
    >
      {weekly.reviewsFailed ? <PartError what="whether it's reviewed" onRetry={weekly.retryReviews} /> : null}
      <dl className="grid gap-x-6 gap-y-3.5 sm:grid-cols-2">
        <Pair label="Wins this week">{said(latest.weekly_wins)}</Pair>
        <Pair label="Followed the meal plan">{said(latest.nutrition_adherence)}</Pair>
        <Pair label="Overall feeling · stress">{said(latest.overall_feeling)} · {scoreOutOfTen(latest.stress_level)}</Pair>
        <Pair label="Joint pain · missed sessions">{said(latest.joint_pain)} · {said(latest.missed_sessions)}</Pair>
      </dl>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {reviewed === false ? <Button ref={button} type="button" disabled={weekly.marking} onClick={() => void mark()}>Mark reviewed</Button> : null}
        <Link href={clientPath(clientId, "feedback")} className={LINK}>See all weekly check-ins</Link>
      </div>
    </OverviewCard>
  );
}
