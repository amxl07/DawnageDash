import { forwardRef, useId, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export const CARD = "rounded-lg bg-card p-[22px] shadow-raised";

export interface OverviewCardProps {
  title: string;
  note?: ReactNode;
  /** Top right, beside the title. */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** One card of the Overview: a region named by its title, which can take the focus. */
export const OverviewCard = forwardRef<HTMLHeadingElement, OverviewCardProps>(function OverviewCard({ title, note, aside, className, children }, ref) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn(CARD, "flex min-w-0 flex-col gap-3.5", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <h2 id={id} ref={ref} tabIndex={-1} className="rounded-sm font-display text-lg font-medium leading-6 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{title}</h2>
          {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
});

/** A card's shape while it is read. */
export function CardSkeleton({ label, lines = 3, className }: { label: string; lines?: number; className?: string }) {
  return (
    <div role="status" aria-label={label} className={cn(CARD, "space-y-3", className)}>
      <Skeleton className="h-5 w-1/3 bg-secondary" />
      {Array.from({ length: lines }, (_, i) => <Skeleton key={i} className={cn("h-8 bg-secondary", i % 2 ? "w-4/5" : "w-full")} />)}
    </div>
  );
}

export function CardError({ what, onRetry, className }: { what: string; onRetry: () => void; className?: string }) {
  return (
    <div role="alert" className={cn(CARD, "text-sm", className)}>
      <p className="font-display text-lg font-medium text-foreground">Couldn't load {what}</p>
      <p className="mt-1 text-muted-foreground">Check your connection and try again.</p>
      <Button type="button" size="sm" variant="secondary" className="mt-3 min-h-11 sm:min-h-9" onClick={onRetry}>Retry</Button>
    </div>
  );
}

/** A failed part inside a card that otherwise stands. */
export function PartError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="text-danger">Couldn't load {what}</span>
      <Button type="button" size="sm" variant="secondary" className="min-h-11 sm:min-h-9" onClick={onRetry}>Retry</Button>
    </div>
  );
}

/** A label over a value. */
export function Pair({ label, children, strong }: { label: string; children: ReactNode; strong?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("mt-0.5 whitespace-pre-wrap text-sm text-foreground [overflow-wrap:anywhere]", strong && "font-semibold")}>{children}</dd>
    </div>
  );
}
