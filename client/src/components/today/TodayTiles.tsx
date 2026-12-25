import { StatTile } from "@/components/dash/StatTile";
import { rosterCounts, type RosterEntry } from "@/lib/coach-roster";
import { attentionCaption, endingCaption, reviewCaption, silentCaption } from "@/lib/today-text";

export const TILE_GRID = "grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4";

export function TodayTiles({ entries, counts, today }: { entries: RosterEntry[]; counts: ReturnType<typeof rosterCounts>; today: Date }) {
  return (
    <div className={TILE_GRID}>
      <StatTile label="Needs attention" tone="danger" value={counts.attention} caption={attentionCaption(entries)} href="/coach/clients?view=attention" />
      <StatTile label="Check-ins to review" tone="brand" value={counts.toReview} caption={reviewCaption(entries, today)} href="/coach/clients?view=to_review" />
      <StatTile label="Silent 3+ days" tone="warning" value={counts.silent} caption={silentCaption(entries, today)} href="/coach/clients?view=silent" />
      <StatTile label="Ending in 14 days" tone="warning" value={counts.ending} caption={endingCaption(entries)} href="/coach/clients?view=ending" oneLine />
    </div>
  );
}
