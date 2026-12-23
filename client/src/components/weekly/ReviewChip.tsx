import { Check } from "lucide-react";
import { StatusChip } from "@/components/dash/StatusChip";
import { checkInReview } from "@/lib/coach-roster";

export function ReviewChip({ createdAt, reviewed, today }: { createdAt: string; reviewed: boolean; today: Date }) {
  const state = checkInReview(createdAt, reviewed, today);
  if (state === "reviewed") return <StatusChip tone="neutral" label="Reviewed" icon={<Check />} />;
  return state === "to_review"
    ? <StatusChip tone="brand" label="To review" dot={false} />
    : <StatusChip tone="neutral" label="Not reviewed" dot={false} />;
}
