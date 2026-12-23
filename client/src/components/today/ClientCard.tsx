import { useId, useState } from "react";
import { Link } from "wouter";
import { StatusChip, type StatusTone } from "@/components/dash/StatusChip";
import { Button } from "@/components/ui/button";
import { useQueryClient } from "@tanstack/react-query";
import { rereadRoster } from "@/hooks/useCoachRoster";
import { useMarkReviewed } from "@/hooks/useWeeklyReviews";
import { useToast } from "@/hooks/use-toast";
import { whatsappUrl } from "@/lib/client-facts";
import { clientPath } from "@/lib/client-routes";
import { primaryAction, type ClientStatus, type RosterEntry } from "@/lib/coach-roster";
import { packageEndsChip, reviewChip } from "@/lib/today-text";
import { cn } from "@/lib/utils";

const STATUS: Record<ClientStatus, { tone: StatusTone; label: string }> = {
  attention: { tone: "danger", label: "Needs attention" },
  watch: { tone: "warning", label: "Watch" },
  on_track: { tone: "success", label: "On track" },
};

const CHIP = {
  neutral: "bg-secondary text-foreground",
  brand: "bg-brand-soft font-medium text-brand-ink",
  warning: "bg-warning-soft font-medium text-warning",
};

function Avatar({ entry, className }: { entry: RosterEntry; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span aria-hidden="true" className={cn("col-start-1 row-start-1 flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-sunken font-display text-sm font-semibold", className)}>
      {entry.avatarUrl && entry.avatarUrl !== broken
        ? <img src={entry.avatarUrl} alt="" className="h-full w-full object-cover" onError={() => setBroken(entry.avatarUrl)} />
        : entry.initials}
    </span>
  );
}

export interface ClientCardProps {
  entry: RosterEntry;
  today: Date;
  onRenew: () => void;
  /** The coach pressed "Mark reviewed": the list decides where focus goes once the card has followed. */
  onReviewing: () => void;
  onReviewFailed: () => void;
}

export function ClientCard({ entry, today, onRenew, onReviewing, onReviewFailed }: ClientCardProps) {
  const heading = useId();
  const markReviewed = useMarkReviewed();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  // The check-in being marked, until the roster that is read again no longer asks for its review.
  const [marked, setMarked] = useState<string | null>(null);
  const { review } = entry;
  const busy = marked !== null && marked === review.latestAt;

  const mark = async () => {
    if (busy || !review.latestAt) return;
    setMarked(review.latestAt);
    onReviewing();
    try {
      await markReviewed(entry.id, review.latestAt);
    } catch {
      setMarked(null);
      onReviewFailed();
      toast({ title: "Couldn't mark it reviewed", description: "Try again in a moment.", variant: "destructive" });
      // It may be refused because the client has moved on to another coach: the roster says.
      rereadRoster(queryClient);
    }
  };

  const chips: { tone: keyof typeof CHIP; label: string; typed?: boolean }[] = entry.reasons.map((label) => ({ tone: "neutral", label, typed: true }));
  const waiting = reviewChip(review, today);
  if (waiting) chips.push(waiting);
  const ending = packageEndsChip(entry.pkg, today);
  if (ending) chips.push({ tone: "warning", label: ending });

  const action = primaryAction(entry);
  const message = whatsappUrl(entry.phone);
  const about = [entry.packageName, entry.goal].filter(Boolean).join(" · ");
  const status = STATUS[entry.status];

  return (
    <article aria-labelledby={heading} data-client={entry.id} className="flex flex-wrap items-center gap-4 rounded-[22px] bg-card p-4 shadow-raised sm:px-5 sm:py-[18px]">
      {/* On a phone the reasons take the card's whole width; from there up they sit beside the avatar, under the name. */}
      <div className="grid min-w-0 flex-1 basis-full grid-cols-[48px_minmax(0,1fr)] items-center gap-x-4 gap-y-2 min-[1360px]:basis-[280px]">
        <Avatar entry={entry} className={chips.length ? "sm:row-span-2" : undefined} />
        <div className="col-start-2 row-start-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <h3 id={heading} className="min-w-0 max-w-full break-words font-display text-base font-semibold">{entry.name}</h3>
          <span className="max-w-full truncate text-xs text-muted-foreground" title={about}>{about}</span>
          <StatusChip tone={status.tone} label={status.label} />
        </div>
        {chips.length ? (
          <ul className="col-span-2 flex min-w-0 flex-wrap gap-1.5 sm:col-span-1 sm:col-start-2">
            {chips.map((chip, n) => (
              <li key={n} className="min-w-0 max-w-full">
                {/* What the client typed is cut to one line; the page's own chips are short, and wrap if they must. */}
                <span title={chip.label} className={cn("block rounded-[14px] px-2.5 py-1 text-[13px] leading-[18px] tabular-nums", chip.typed && "truncate", CHIP[chip.tone])}>{chip.label}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {/* Beside the reasons only where there is room for both, and there "Mark reviewed" goes under the two buttons, so it takes
          no width from the reasons. Below that the buttons have a row of their own. */}
      <div className="flex w-full flex-col gap-1 sm:flex-row sm:justify-end sm:gap-2 min-[1360px]:ml-auto min-[1360px]:w-auto min-[1360px]:flex-col min-[1360px]:items-end min-[1360px]:gap-1">
        <div className="flex gap-2">
          {message ? (
            <Button asChild variant="secondary" className="flex-1 sm:flex-none">
              <a aria-describedby={heading} href={message} target="_blank" rel="noopener noreferrer">Message</a>
            </Button>
          ) : null}
          {action.kind === "renew" ? (
            <Button type="button" data-primary aria-describedby={heading} className="flex-1 sm:flex-none" onClick={onRenew}>{action.label}</Button>
          ) : (
            <Button asChild className="flex-1 sm:flex-none">
              <Link data-primary aria-describedby={heading} href={clientPath(entry.id, action.kind === "review" ? "feedback" : "overview")}>{action.label}</Link>
            </Button>
          )}
        </div>
        {review.state === "to_review" ? (
          // aria-disabled, not disabled: a disabled button would drop the keyboard focus while the save runs.
          <Button type="button" variant="ghost" className={cn("px-3 text-muted-foreground", busy && "opacity-50")} aria-disabled={busy} aria-describedby={heading} onClick={mark}>
            Mark reviewed
          </Button>
        ) : null}
      </div>
    </article>
  );
}
