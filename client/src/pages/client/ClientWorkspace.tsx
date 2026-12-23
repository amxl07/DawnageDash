import { Suspense, useEffect, type ComponentType } from "react";
import { Redirect, useLocation } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { ClientHeader, useClientRow } from "@/components/client/ClientHeader";
import { ClientTabs } from "@/pages/client/ClientTabs";
import { PageBoundary } from "@/components/shell/PageBoundary";
import { lazyPage } from "@/lib/page-code";
import { clientPath, isClientTab, type ClientTab } from "@/lib/client-routes";

const OverviewTab = lazyPage(() => import("@/pages/client/OverviewTab"));
const CheckIns = lazyPage(() => import("@/pages/CheckIns"));
const Measurements = lazyPage(() => import("@/pages/Measurements"));
const Media = lazyPage(() => import("@/pages/Media"));
const Plans = lazyPage(() => import("@/pages/Plans"));
const WorkoutLogs = lazyPage(() => import("@/pages/WorkoutLogs"));
const FeedbackTab = lazyPage(() => import("@/pages/client/FeedbackTab"));
const Profile = lazyPage(() => import("@/pages/Profile"));
const NutritionTab = lazyPage(() => import("@/pages/client/NutritionTab"));

const Stack = ({ parts }: { parts: ComponentType[] }) => (
  <div className="space-y-8">{parts.map((Part, i) => <Part key={i} />)}</div>
);
const TrainingPlan = () => <Plans section="training" />;

/**
 * The tab → body mapping. The pages shared with a client's own routes read the client from context and ignore the prop.
 */
const TAB_BODIES: Record<ClientTab, ComponentType<{ clientId: string }>> = {
  overview: OverviewTab,
  "check-ins": CheckIns,
  progress: () => <Stack parts={[Measurements, Media]} />,
  training: () => <Stack parts={[TrainingPlan, WorkoutLogs]} />,
  nutrition: NutritionTab,
  feedback: FeedbackTab,
  profile: Profile,
};

/** /clients/:id/:tab — the route's :id is the client being viewed, so a refresh or shared link keeps the client. */
export default function ClientWorkspace({ id, tab }: { id: string; tab?: string }) {
  const { viewedUserId, setViewedUserId } = useAuth();
  const [, setLocation] = useLocation();
  const row = useClientRow(id);

  useEffect(() => {
    if (viewedUserId !== id) setViewedUserId(id);
  }, [id, viewedUserId, setViewedUserId]);

  if (!isClientTab(tab)) return <Redirect to={clientPath(id)} replace />;
  // The old pages read viewedUserId from context, so they only mount once it matches the URL.
  if (viewedUserId !== id) return null;

  const Body = TAB_BODIES[tab];
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <ClientHeader clientId={id} />
      <ClientTabs clientId={id} tab={tab} onNavigate={setLocation} />
      {row.unread || row.data === null ? null : (
      <PageBoundary>
        <Suspense fallback={<div className="h-40" aria-hidden />}>
          <div key={tab}>
            <Body clientId={id} />
          </div>
        </Suspense>
      </PageBoundary>
      )}
    </div>
  );
}
