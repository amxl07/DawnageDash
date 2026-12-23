import { SegmentedTabs } from "@/components/dash/SegmentedTabs";
import { useWeeklyCheckIns } from "@/hooks/useWeeklyCheckIns";
import { CLIENT_TABS, clientPath, type ClientTab } from "@/lib/client-routes";

const LABELS: Record<ClientTab, string> = {
  overview: "Overview",
  "check-ins": "Check-ins",
  progress: "Progress",
  training: "Training",
  nutrition: "Nutrition",
  feedback: "Weekly feedback",
  profile: "Profile",
};

/** The seven client tabs as real links, so a tab can be opened in a new browser tab. */
export function ClientTabs({ clientId, tab, onNavigate }: { clientId: string; tab: ClientTab; onNavigate: (path: string) => void }) {
  const { toReview } = useWeeklyCheckIns(clientId);
  return (
    <SegmentedTabs
      ariaLabel="Client sections"
      items={CLIENT_TABS.map((id) => ({ id, label: LABELS[id], dot: id === "feedback" && toReview ? "a check-in to review" : undefined }))}
      value={tab}
      onChange={(id) => onNavigate(clientPath(clientId, id as ClientTab))}
      hrefFor={(id) => clientPath(clientId, id as ClientTab)}
      className="max-w-full"
    />
  );
}
