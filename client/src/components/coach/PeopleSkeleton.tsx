import { CARD } from "@/components/overview/OverviewCard";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** The grid of people on Claim clients and Completed clients while it is read. */
export function PeopleSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className={cn(CARD, "space-y-4")}>
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 shrink-0 rounded-full bg-secondary" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-1/2 bg-secondary" />
              <Skeleton className="h-4 w-3/4 bg-secondary" />
            </div>
          </div>
          <Skeleton className="h-11 w-full rounded-full bg-secondary" />
        </div>
      ))}
    </div>
  );
}
