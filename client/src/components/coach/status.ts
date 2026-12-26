import type { StatusTone } from "@/components/dash/StatusChip";
import type { ClientStatus } from "@/lib/coach-roster";

export const STATUS: Record<ClientStatus, { tone: StatusTone; label: string }> = {
  attention: { tone: "danger", label: "Needs attention" },
  watch: { tone: "warning", label: "Watch" },
  on_track: { tone: "success", label: "On track" },
  not_started: { tone: "neutral", label: "Not started" },
  finished: { tone: "neutral", label: "Finished" },
};
