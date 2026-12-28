/** Saving a running plan: a new one, a change, and its end. Each is one request, so a lost connection never leaves half a plan. */
import { useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { RunLog, RunWeek, RunningPlan } from "@shared/running-plan";
import { LOGS_KEY, PLANS_KEY, PLAN_COLUMNS } from "@/hooks/useRunningPlan";
import { saysTheSame } from "@/lib/running-draft";
import { supabase } from "@/lib/supabase";
import { withinTime } from "@/lib/time-limit";

const LIMIT_MS = 20_000;

/** Somebody else changed or ended the plan, or the client logged a run that this change touches. Nothing was saved. */
export class PlanChanged extends Error {
  constructor() { super("The plan changed meanwhile"); this.name = "PlanChanged"; }
}
/** The database refuses with this: a change of what is logged or ended, and a new plan in place of another one than the coach saw. */
const NOT_NOW = "55000";

export function useSaveRunningPlan(clientId: string) {
  const queryClient = useQueryClient();
  return useMemo(() => {
    const show = async (change: (plans: RunningPlan[]) => RunningPlan[]) => {
      await queryClient.cancelQueries({ queryKey: PLANS_KEY(clientId) });   // a read on its way may not know it yet
      queryClient.setQueryData<RunningPlan[]>(PLANS_KEY(clientId), (plans) => change(plans ?? []));
    };
    /** Changes the plan only as it was read: `revision` goes up with every change. */
    const update = async (plan: RunningPlan, change: Partial<Pick<RunningPlan, "first_monday" | "weeks" | "status">>) => {
      const { data, error } = await withinTime(LIMIT_MS, (signal) => supabase.from("running_plans")
        .update(change).eq("id", plan.id).eq("revision", plan.revision).select(PLAN_COLUMNS).abortSignal(signal));
      if (error?.code === NOT_NOW || (!error && !data?.length)) throw new PlanChanged();
      if (error) throw error;
      await show((plans) => plans.map((row) => (row.id === plan.id ? (data![0] as unknown as RunningPlan) : row)));
    };
    /** The active plan and what is logged, read again. Throws when that fails. */
    const readAgain = async () => {
      await Promise.all([PLANS_KEY, LOGS_KEY].map((key) => queryClient.refetchQueries({ queryKey: key(clientId) }, { throwOnError: true })));
      return {
        plan: queryClient.getQueryData<RunningPlan[]>(PLANS_KEY(clientId))?.find((plan) => plan.status === "active") ?? null,
        logs: queryClient.getQueryData<RunLog[]>(LOGS_KEY(clientId)) ?? [],
      };
    };
    /** "The plan changed" is no news when it changed to exactly this: an earlier try was saved, and only its answer got lost. */
    const unlessSaved = async (firstMonday: string, weeks: RunWeek[], save: () => Promise<void>) => {
      try {
        await save();
      } catch (error) {
        const newest = error instanceof PlanChanged ? await readAgain().catch(() => null) : null;
        if (!newest?.plan || !saysTheSame(newest.plan, firstMonday, weeks)) throw error;
      }
    };
    return {
      readAgain,
      /** A new plan. It ends the active one, both or neither, if that is still `replaces`: the plan the coach saw, or null for none. */
      start: (firstMonday: string, weeks: RunWeek[], replaces: string | null) => unlessSaved(firstMonday, weeks, async () => {
        const { data, error } = await withinTime(LIMIT_MS, (signal) => supabase
          .rpc("start_running_plan", { p_client: clientId, p_first_monday: firstMonday, p_weeks: weeks, p_replaces: replaces }).abortSignal(signal));
        if (error?.code === NOT_NOW) throw new PlanChanged();
        if (error) throw error;
        const made = data as RunningPlan;
        await show((plans) => [made, ...plans.map((row): RunningPlan => (row.status === "active" ? { ...row, status: "ended", ended_on: made.created_at.slice(0, 10) } : row))]);
      }),
      change: (plan: RunningPlan, firstMonday: string, weeks: RunWeek[]) => unlessSaved(firstMonday, weeks, () =>
        update(plan, { ...(firstMonday === plan.first_monday ? {} : { first_monday: firstMonday }), weeks })),
      end: (plan: RunningPlan) => update(plan, { status: "ended" }),
    };
  }, [clientId, queryClient]);
}
