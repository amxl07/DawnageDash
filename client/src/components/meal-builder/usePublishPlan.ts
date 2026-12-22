import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { useMealDraft } from "@/hooks/useMealDraft";
import { publishMealPlan } from "@/lib/meal-plan-save";
import { samePlan } from "@/lib/nutrition/draft";
import type { MealPlanDraft } from "@/lib/nutrition/types";

/** React Query tells the screen about cache changes in a timeout. Waiting one keeps "publishing" on until the saved plan is in. */
const cacheSettled = () => new Promise((resolve) => setTimeout(resolve));

export interface PublishFailure { message: string; detail: string | null }

function describe(error: unknown, storedLocally: boolean): PublishFailure {
  const { code, message } = error as { code?: string; message?: string };
  return {
    message: storedLocally ? "Couldn't publish. Your changes are kept on this device." : "Couldn't publish. Keep this page open: your changes aren't saved on this device.",
    // The save function's own refusals say what to fix; anything else (a dropped connection) is only noise.
    detail: code === "42501" || code === "22023" ? message ?? null : null,
  };
}

/** Publishing the plan on screen, and what came of it. */
export function usePublishPlan(clientId: string, work: ReturnType<typeof useMealDraft>) {
  const queryClient = useQueryClient();
  const { draft, dirty, storedLocally, markPublished, publishStarted, publishEnded } = work;
  const [justPublished, setJustPublished] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);
  const running = useRef<{ plan: MealPlanDraft; done: Promise<boolean> } | null>(null);

  // A failure is about the changes that couldn't be sent. Once those are gone, it must not greet the next edit.
  useEffect(() => { if (!dirty) setFailed(null); }, [dirty, failed]);

  const send = async (plan: MealPlanDraft): Promise<boolean> => {
    publishStarted(plan);
    try {
      await publishMealPlan(clientId, plan, queryClient);
      await cacheSettled();
      markPublished(plan);
      setJustPublished(true);
      setFailed(null);
      return true;
    } catch (error) {
      setFailed(error);
      return false;
    } finally {
      publishEnded();
    }
  };

  /**
   * Publishes the plan on screen and says whether it is out. A publish already on its way is waited for: when it carries this
   * very plan, that is the answer.
   */
  const publish = async (): Promise<boolean> => {
    if (!draft) return false;
    const before = running.current;
    if (before && (await before.done) && samePlan(before.plan, draft)) return true;
    const run = { plan: draft, done: send(draft) };
    running.current = run;
    const done = await run.done;
    if (running.current === run) running.current = null;
    return done;
  };

  return { publish, justPublished, failure: failed ? describe(failed, storedLocally) : null };
}
