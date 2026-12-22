import type { QueryClient } from '@tanstack/react-query';
import { toast } from '@/hooks/use-toast';
import { clearStoredIfSame, readStored } from './meal-draft-store';
import { publishMealPlan } from './meal-plan-save';
import type { MealPlanDraft } from './nutrition/types';
import { createPublishRuns, type PublishResult } from './publish-runs';
import { TimedOut } from './time-limit';

/** The publishes on their way, for the whole app. */
export const publishRuns = createPublishRuns();

/** React Query tells the screen about cache changes in a timeout. Waiting one keeps "publishing" on until the saved plan is in. */
const cacheSettled = () => new Promise((resolve) => setTimeout(resolve));

/** The save function's own refusals say what to fix; anything else (a dropped connection) is only noise. */
export function refusal(error: unknown): string | null {
  const { code, message } = error as { code?: string; message?: string };
  return code === '42501' || code === '22023' ? message ?? null : null;
}

/**
 * Publishes a client's plan, after any publish for that client that is still on its way. It goes on when the coach leaves the
 * page. The draft kept on this device is cleared only if it is this very plan: anything newer stays. A failure shows in the
 * client's builder while that is open, and otherwise as a message wherever the coach is.
 */
export async function publishClientPlan(clientId: string, name: string | null, plan: MealPlanDraft, queryClient: QueryClient): Promise<PublishResult> {
  const result = await publishRuns.publish(clientId, plan, async () => {
    await publishMealPlan(clientId, plan, queryClient);
    await cacheSettled();
    clearStoredIfSame(clientId, plan);
  });
  // Unless the database refused it, the plan may be saved after all, with only the answer lost. Read again, so the page shows what is stored.
  if (!result.ok && !refusal(result.error)) void queryClient.invalidateQueries({ queryKey: ['client-meal-plan', clientId] });
  if (!result.ok && !publishRuns.watched(clientId)) {
    const whose = name ? `${name}'s` : "the client's";
    const kept = readStored(clientId) ? `The changes are kept on this device, in ${whose} Nutrition tab.` : "The changes couldn't be kept on this device.";
    toast({
      variant: 'destructive',
      title: result.error instanceof TimedOut ? `Couldn't confirm that ${whose} plan was saved.` : `Couldn't publish ${whose} plan.`,
      description: [refusal(result.error), kept].filter(Boolean).join(' '),
      duration: Infinity,   // the client doesn't have this plan, so it stays until the coach has seen it
    });
  }
  return result;
}
