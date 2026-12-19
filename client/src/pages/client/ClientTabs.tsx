import { SegmentedTabs } from "@/components/dash/SegmentedTabs";
import { CLIENT_TABS, clientPath, type ClientTab } from "@/lib/client-routes";

const LABELS: Record<ClientTab, string> = {
  overview: "Overview",
  "check-ins": "Check-ins",
  progress: "Progress",
  training: "Training",
  nutrition: "Nutrition",
  feedback: "Feedback",
  profile: "Profile",
};

/** The seven client tabs as real links, so a tab can be opened in a new browser tab. */
export function ClientTabs({ clientId, tab, onNavigate }: { clientId: string; tab: ClientTab; onNavigate: (path: string) => void }) {
  return (
    <SegmentedTabs
      ariaLabel="Client sections"
      items={CLIENT_TABS.map((id) => ({ id, label: LABELS[id] }))}
      value={tab}
      onChange={(id) => onNavigate(clientPath(clientId, id as ClientTab))}
      hrefFor={(id) => clientPath(clientId, id as ClientTab)}
      className="max-w-full"
    />
  );
}
