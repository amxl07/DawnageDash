import { Skeleton } from "@/components/ui/skeleton";
import { TILE_GRID } from "./TodayTiles";

const BOX = "rounded-[22px] bg-card shadow-raised";
const bar = (className: string) => <Skeleton className={`bg-secondary ${className}`} />;

/** The shape of the page while the roster is read: nothing that could be taken for a count. */
export function TodaySkeleton() {
  return (
    <div role="status" aria-label="Loading your clients" className="space-y-6">
      <div className={TILE_GRID}>
        {[0, 1, 2, 3].map((n) => (
          <div key={n} className={`${BOX} space-y-3 p-4 sm:px-[22px] sm:py-5`}>{bar("h-4 w-3/4")}{bar("h-9 w-10")}{bar("h-3 w-1/2")}</div>
        ))}
      </div>
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1 space-y-3">
          {bar("h-7 w-32")}
          {[0, 1, 2].map((n) => (
            <div key={n} className={`${BOX} flex items-center gap-4 p-5`}>
              {bar("h-12 w-12 shrink-0 rounded-full")}
              <div className="flex-1 space-y-2">{bar("h-4 w-2/5")}{bar("h-6 w-4/5")}</div>
            </div>
          ))}
        </div>
        <div className="space-y-5 lg:w-[300px] lg:shrink-0">
          <div className={`${BOX} space-y-4 p-[22px]`}>{bar("h-5 w-24")}{bar("h-8 w-full")}{bar("h-8 w-full")}{bar("h-20 w-full")}</div>
        </div>
      </div>
    </div>
  );
}
