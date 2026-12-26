/** Who on the coach's list is left out of Today, and where they are. */
import { Link } from "wouter";
import { notOnToday } from "@/lib/today-text";

const WHO = { not_started: "See who hasn't started yet", finished: "See who has finished" } as const;

export function NotOnToday({ counts }: { counts: { notStarted: number; finished: number } }) {
  const lines = notOnToday(counts);
  if (!lines.length) return null;
  return (
    <section aria-label="Not on Today" className="rounded-[22px] bg-sunken px-5 py-3 text-sm">
      <ul>
        {lines.map(({ view, text }) => (
          <li key={view} className="flex flex-wrap items-center justify-between gap-x-4">
            <span className="tabular-nums">{text}</span>
            <Link href={`/coach/clients?view=${view}`} aria-label={WHO[view]} className="inline-flex min-h-11 items-center font-semibold text-brand-ink underline underline-offset-2">See who</Link>
          </li>
        ))}
      </ul>
      <p className="pb-2 text-muted-foreground">They come back here when they check in, log a workout or renew.</p>
    </section>
  );
}
