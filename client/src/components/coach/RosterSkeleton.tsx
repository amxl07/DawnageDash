import { Skeleton } from "@/components/ui/skeleton";

const bar = (className: string) => <Skeleton className={`bg-secondary ${className}`} />;

/** The shape of the list while the roster is read: nothing that could be taken for a count. */
export function RosterSkeleton() {
  return (
    <div role="status" aria-label="Loading your clients" className="space-y-5">
      <Skeleton className="h-11 w-full max-w-2xl rounded-full bg-sunken" />
      <div className="divide-y divide-border rounded-lg bg-card shadow-raised">
        {[0, 1, 2, 3, 4].map((n) => (
          <div key={n} className="flex h-16 items-center gap-4 px-5">
            {bar("h-10 w-10 shrink-0 rounded-full")}
            <div className="w-40 space-y-2">{bar("h-4 w-full")}{bar("h-3 w-2/3")}</div>
            {bar("ml-auto h-6 w-1/3")}
          </div>
        ))}
      </div>
    </div>
  );
}
