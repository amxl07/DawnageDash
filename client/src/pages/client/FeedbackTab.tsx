import { useEffect, useId, useRef, useState } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { ReviewChip } from "@/components/weekly/ReviewChip";
import { WeeklyAnswers } from "@/components/weekly/WeeklyAnswers";
import { sentWords } from "@/components/weekly/sent";
import { takeBack } from "@/components/weekly/focus";
import { CardError, CardSkeleton, OverviewCard } from "@/components/overview/OverviewCard";
import { useClientRow } from "@/components/client/ClientHeader";
import { useWeeklyCheckIns, type WeeklyCheckIn } from "@/hooks/useWeeklyCheckIns";
import { useToday } from "@/hooks/useToday";
import { firstName } from "@/lib/client-facts";
import { weekTitle } from "@/lib/client-overview";

export default function FeedbackTab({ clientId }: { clientId: string }) {
  const { data: client } = useClientRow(clientId);
  const weekly = useWeeklyCheckIns(clientId);
  const { checkIns } = weekly;
  const name = firstName(client?.full_name);
  const title = name ? `${name}'s weekly check-ins` : "Weekly check-ins";

  if (weekly.checkInsFailed) return <CardError what={name ? `${name}'s weekly check-ins` : "the weekly check-ins"} onRetry={weekly.retryCheckIns} />;
  if (!checkIns) return <CardSkeleton label="Loading weekly check-ins" lines={5} />;
  if (!checkIns.length) {
    return (
      <OverviewCard title={title}>
        <p className="text-sm text-muted-foreground">No weekly check-in yet. {name ?? "Your client"} sends one from the app.</p>
      </OverviewCard>
    );
  }
  return <List title={title} fullName={client?.full_name ?? null} checkIns={checkIns} weekly={weekly} />;
}

function List({ title, fullName, checkIns, weekly }: { title: string; fullName: string | null; checkIns: WeeklyCheckIn[]; weekly: ReturnType<typeof useWeeklyCheckIns> }) {
  const today = useToday();
  const [open, setOpen] = useState<string[]>([checkIns[0].id]);
  const { reviewed } = weekly;
  // One main action: the newest one still to be marked.
  const next = reviewed && checkIns.find((c) => !reviewed.has(c.id))?.id;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-lg font-medium text-foreground">{title}</h2>
        <p className="text-xs text-muted-foreground">{checkIns.length} in total</p>
      </div>
      {weekly.reviewsFailed ? <CardError what="which check-ins are reviewed" onRetry={weekly.retryReviews} /> : null}
      <Accordion type="multiple" value={open} onValueChange={setOpen} className="space-y-3">
        {checkIns.map((checkIn, index) => (
          <Row
            key={checkIn.id}
            checkIn={checkIn}
            today={today}
            reviewed={reviewed?.has(checkIn.id)}
            olderToo={!!reviewed && checkIns.slice(index + 1).some((c) => !reviewed.has(c.id))}
            main={checkIn.id === next}
            marking={weekly.marking}
            onMark={() => weekly.mark(checkIn.created_at, fullName)}
          />
        ))}
      </Accordion>
    </div>
  );
}

function Row({ checkIn, today, reviewed, olderToo, main, marking, onMark }: {
  checkIn: WeeklyCheckIn; today: Date; reviewed: boolean | undefined; olderToo: boolean; main: boolean; marking: boolean; onMark: () => Promise<boolean | undefined>;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const heading = useId();
  const [, setFailed] = useState(0);
  const owed = useRef(false);
  // The button is gone while it is marked; when it comes back after a failure it takes the focus again.
  // It may be drawn a little after the failure is known, so it is looked for after every draw until it is there.
  useEffect(() => {
    if (!owed.current || !button.current || button.current.disabled) return;
    owed.current = false;
    takeBack(button.current, trigger.current);
  });
  const week = weekTitle(checkIn.week_start_date, today);
  const sent = `Sent ${sentWords(checkIn.created_at)}`;

  const mark = async () => {
    trigger.current?.focus();
    if ((await onMark()) === false) {
      owed.current = true;
      setFailed((n) => n + 1);
    }
  };

  return (
    <AccordionItem value={checkIn.id} className="rounded-lg border-0 bg-card px-[22px] py-1 shadow-raised">
      <AccordionTrigger ref={trigger} className="gap-3 py-3 text-left hover:no-underline">
        <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <span className="min-w-0">
            <span id={heading} className="block font-display text-base font-medium text-foreground">{week ?? sent}</span>
            {week ? <span className="block text-xs font-normal text-muted-foreground">{sent}</span> : null}
          </span>
          {reviewed === undefined ? null : <ReviewChip createdAt={checkIn.created_at} reviewed={reviewed} today={today} />}
        </span>
      </AccordionTrigger>
      {reviewed === false ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-3">
          <Button ref={button} type="button" size="sm" variant={main ? "default" : "secondary"} aria-describedby={heading} disabled={marking} onClick={() => void mark()}>Mark reviewed</Button>
          {olderToo ? <span className="text-xs text-muted-foreground">Also marks the older ones.</span> : null}
        </div>
      ) : null}
      <AccordionContent className="pb-5 pt-1">
        <WeeklyAnswers checkIn={checkIn as Record<string, string | null>} />
      </AccordionContent>
    </AccordionItem>
  );
}
