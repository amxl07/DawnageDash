/** How the admin's pages show what they read: nothing is a number until every read it needs has arrived. */
import { type ReactNode } from "react";
import { StatTile, type StatTileProps } from "@/components/dash/StatTile";
import { StatusChip } from "@/components/dash/StatusChip";
import { CardError, CardSkeleton, OverviewCard } from "@/components/overview/OverviewCard";
import { Button } from "@/components/ui/button";
import { rateTone } from "@/lib/admin-overview";
import { cn } from "@/lib/utils";

/** What a part of the page needs of a read. */
export interface Read { data: unknown; isError: boolean; refetch: () => unknown }

/** A part of the page has its numbers only with every read it needs: one that failed, or has not arrived, is not 0. */
export function readState(reads: Read[]) {
  const failed = reads.filter((r) => r.isError && r.data === undefined);
  return {
    status: failed.length ? "failed" as const : reads.some((r) => r.data === undefined) ? "loading" as const : "ready" as const,
    retry: () => failed.forEach((r) => void r.refetch()),
  };
}

/**
 * The app keeps what it read for good, and these pages say who needs attention now: every visit reads it again, and so does
 * coming back to the tab, at most once a minute. What was read before stays on the page until the answer.
 */
export const FRESH = { staleTime: 60_000, refetchOnMount: "always", refetchOnWindowFocus: true } as const;

/** A number or word still being read. */
export function Pending({ className }: { className?: string }) {
  return <span role="status" aria-label="Loading" className={cn("inline-block h-4 w-10 animate-pulse rounded-md bg-secondary align-middle", className)} />;
}

export const DASH = <span className="text-muted-foreground">–</span>;

/** A fact once what it is worked out from has arrived: until then a placeholder, and "–" if it couldn't be read. */
export function whenRead(reads: Read[], children: () => ReactNode): ReactNode {
  const { status } = readState(reads);
  return status === "ready" ? children() : status === "loading" ? <Pending /> : DASH;
}

export interface TileProps {
  label: string;
  reads: Read[];
  /** Read only once every read has arrived. */
  value: () => ReactNode;
  caption?: string | (() => string | undefined);
  tone?: () => StatTileProps["tone"];
}

export function Tile({ label, reads, value, caption, tone }: TileProps) {
  const { status, retry } = readState(reads);
  const ready = status === "ready";
  const shown = ready ? value()
    : status === "loading" ? <Pending className="h-9 w-16" />
    : (
      <span className="flex flex-wrap items-center gap-x-3">
        –
        <Button type="button" size="sm" variant="secondary" className="min-h-11 sm:min-h-9" aria-label={`Retry ${label.toLowerCase()}`} onClick={retry}>Retry</Button>
      </span>
    );
  const words = typeof caption === "function" ? (ready ? caption() : undefined) : caption;
  return (
    <div role="group" aria-label={label} className="grid min-w-0">
      <StatTile
        label={label}
        value={<span data-testid="tile-value">{shown}</span>}
        caption={status === "failed" ? "Couldn't load" : words}
        tone={ready ? tone?.() : undefined}
      />
    </div>
  );
}

/** A percentage with its word, or "–" where there is nothing to work it out from. */
export function Rate({ percent, stacked }: { percent: number | null; /** The word under the number, for narrow columns. */ stacked?: boolean }) {
  if (percent === null) return <>–</>;
  const { tone, label } = rateTone(percent);
  return (
    <span className={cn("flex", stacked ? "flex-col items-start gap-1" : "flex-wrap items-center gap-x-2")}>
      {percent}%
      <StatusChip tone={tone} label={label} className="font-sans" />
    </span>
  );
}

interface PanelProps {
  title: string;
  note?: ReactNode;
  /** What couldn't be loaded, in words. */
  what: string;
  reads: Read[];
  className?: string;
  children: () => ReactNode;
}

export function Panel({ title, note, what, reads, className, children }: PanelProps) {
  const { status, retry } = readState(reads);
  if (status === "failed") return <CardError what={what} onRetry={retry} className={className} />;
  if (status === "loading") return <CardSkeleton label={`Loading ${what}`} lines={5} className={className} />;
  return <OverviewCard title={title} note={note} className={className}>{children()}</OverviewCard>;
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="text-sm text-muted-foreground">{children}</p>;
