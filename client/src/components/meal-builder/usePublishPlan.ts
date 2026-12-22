import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { useMealDraft } from "@/hooks/useMealDraft";
import { onThisPage } from "@/lib/leave-guard";
import { publishClientPlan, publishRuns } from "@/lib/meal-plan-publisher";
import { samePlan } from "@/lib/nutrition/draft";
import { refusal } from "@/lib/refusal";
import { TimedOut } from "@/lib/time-limit";

export interface PublishFailure { message: string; detail: string | null }

const describe = (error: unknown, storedLocally: boolean): PublishFailure => ({
  message: `${error instanceof TimedOut ? "Couldn't confirm that the plan was saved." : "Couldn't publish."} ${
    storedLocally ? "Your changes are kept on this device." : "Keep this page open: your changes aren't saved on this device."}`,
  detail: refusal(error),
});

/** Publishing the plan on screen, and what came of it. Also of a publish that was already on its way when this page was opened. */
export function usePublishPlan(clientId: string, name: string | null, work: ReturnType<typeof useMealDraft>) {
  const queryClient = useQueryClient();
  const { draft, dirty, storedLocally } = work;
  const [justPublished, setJustPublished] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);

  useEffect(() => publishRuns.watch(clientId, (ended) => {
    if (!ended) return;
    if (ended.ok) setJustPublished(true);
    setFailed(ended.ok ? null : ended.error);
  }, onThisPage()), [clientId]);

  // A failure is about the changes that couldn't be sent. Once those are gone, it must not greet the next edit.
  useEffect(() => { if (!dirty) setFailed(null); }, [dirty, failed]);

  /** Publishes the plan on screen and says whether it is out. When it is already on its way, that is the answer to wait for. */
  const publish = async (): Promise<boolean> => {
    if (!draft) return false;
    const running = publishRuns.current(clientId);
    if (running && (await running.done).ok && samePlan(running.plan, draft)) return true;
    return (await publishClientPlan(clientId, name, draft, queryClient)).ok;
  };

  return { publish, justPublished, failure: failed ? describe(failed, storedLocally) : null };
}
