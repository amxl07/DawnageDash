import { lazy, Suspense, useEffect, type ComponentType } from "react";
import { Redirect, useLocation } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { ClientHeader, useClientRow } from "@/components/client/ClientHeader";
import { ClientTabs } from "@/pages/client/ClientTabs";
import { clientPath, isClientTab, type ClientTab } from "@/lib/client-routes";

const Dashboard = lazy(() => import("@/pages/Dashboard"));
const CheckIns = lazy(() => import("@/pages/CheckIns"));
const Measurements = lazy(() => import("@/pages/Measurements"));
const Media = lazy(() => import("@/pages/Media"));
const Plans = lazy(() => import("@/pages/Plans"));
const WorkoutLogs = lazy(() => import("@/pages/WorkoutLogs"));
const WeeklyFeedback = lazy(() => import("@/pages/WeeklyFeedback"));
const Profile = lazy(() => import("@/pages/Profile"));

const Stack = ({ parts }: { parts: ComponentType[] }) => (
  <div className="space-y-8">{parts.map((Part, i) => <Part key={i} />)}</div>
);
const TrainingPlan = () => <Plans section="training" />;
const NutritionPlan = () => <Plans section="nutrition" />;

/**
 * The tab → body mapping. Later plans replace one line each (nutrition: meal plan builder, overview and feedback: new pages).
 */
const TAB_BODIES: Record<ClientTab, ComponentType> = {
  overview: Dashboard,
  "check-ins": CheckIns,
  progress: () => <Stack parts={[Measurements, Media]} />,
  training: () => <Stack parts={[TrainingPlan, WorkoutLogs]} />,
  nutrition: NutritionPlan,
  feedback: WeeklyFeedback,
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
      {row.isError || row.data === null ? null : (
      <Suspense fallback={<div className="h-40" aria-hidden />}>
        <div key={tab}>
          <Body />
        </div>
      </Suspense>
      )}
    </div>
  );
}
