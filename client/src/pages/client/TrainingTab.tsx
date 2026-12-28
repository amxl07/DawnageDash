import { useSearch } from "wouter";
import { SegmentedTabs } from "@/components/dash/SegmentedTabs";
import { clientPath } from "@/lib/client-routes";
import { lazyPage } from "@/lib/page-code";
import { RUNNING_LIVE, runningPath } from "@/lib/running";

const Plans = lazyPage(() => import("@/pages/Plans"));
const WorkoutLogs = lazyPage(() => import("@/pages/WorkoutLogs"));
const RunningView = lazyPage(() => import("@/pages/client/RunningView"));

const VIEWS = [{ id: "strength", label: "Strength" }, { id: "running", label: "Running" }];

/** A client's Training tab: strength, or with `?view=running` their running plan. */
export default function TrainingTab({ clientId }: { clientId: string }) {
  const running = new URLSearchParams(useSearch()).get("view") === "running";
  return (
    <div className="space-y-6">
      {RUNNING_LIVE || running ? (
        <SegmentedTabs
          items={VIEWS}
          value={running ? "running" : "strength"}
          onChange={() => {}}
          ariaLabel="Training"
          hrefFor={(id) => (id === "running" ? runningPath(clientId) : clientPath(clientId, "training"))}
        />
      ) : null}
      {running ? <RunningView clientId={clientId} /> : (
        <div className="space-y-8">
          <Plans section="training" />
          <WorkoutLogs section="training" />
        </div>
      )}
    </div>
  );
}
