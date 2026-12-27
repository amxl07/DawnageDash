import { SegmentedTabs } from "@/components/dash/SegmentedTabs";
import { useWeeklyCheckIns } from "@/hooks/useWeeklyCheckIns";
import { CLIENT_TAB_NAMES, CLIENT_TABS, clientPath, type ClientTab } from "@/lib/client-routes";

/** The seven client tabs as real links, so a tab can be opened in a new browser tab. */
export function ClientTabs({ clientId, tab, onNavigate }: { clientId: string; tab: ClientTab; onNavigate: (path: string) => void }) {
  const { toReview } = useWeeklyCheckIns(clientId);
  return (
    <SegmentedTabs
      ariaLabel="Client sections"
      items={CLIENT_TABS.map((id) => ({ id, label: CLIENT_TAB_NAMES[id], dot: id === "feedback" && toReview ? "a check-in to review" : undefined }))}
      value={tab}
      onChange={(id) => onNavigate(clientPath(clientId, id as ClientTab))}
      hrefFor={(id) => clientPath(clientId, id as ClientTab)}
      className="max-w-full"
    />
  );
}
