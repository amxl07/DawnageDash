import type { QueryClient } from '@tanstack/react-query';
import { fetchPublishedPlan, type ClientMealPlan } from '@/hooks/useClientMealPlan';
import { dismissAbout, toast } from '@/hooks/use-toast';
import { readStored, settleStored } from './meal-draft-store';
import { publishMealPlan, refreshPlan } from './meal-plan-save';
import { samePlan } from './nutrition/draft';
import { publishedState } from './nutrition/plan-io';
import type { MealPlanDraft } from './nutrition/types';
import { createPublishRuns, type PublishResult } from './publish-runs';
import { movedOn, newerThan, publishedOver, type Base } from './plan-base';
import { refusal } from './refusal';
import { shortDate } from './short-date';
import { sameSignIn } from './signed-in';
import { sendPlan, type SendResult } from './send-plans';
import { TimedOut, withinTime } from './time-limit';
import { whileGoing } from './work-going';

/** The publishes on their way, for the whole app. */
export const publishRuns = createPublishRuns();

/** React Query tells the screen about cache changes in a timeout. Waiting one keeps "publishing" on until the saved plan is in. */
const cacheSettled = () => new Promise((resolve) => setTimeout(resolve));

/** The plan was published again since the coach's changes started, so nothing was sent (T12-21). */
export class NewerPlan extends Error {
  constructor(readonly publishedAt: string) { super('The plan was published again'); this.name = 'NewerPlan'; }
}

/** Whose changes they are, and the published plan they started from: that is the one they may replace. */
export interface Changes { coachId: string; from: Base }

/** Reads what is published now. When that isn't what the changes started from, the page gets to see it, and nothing is sent. */
async function checkBase(clientId: string, plan: MealPlanDraft, from: Base, queryClient: QueryClient): Promise<void> {
  const { draft, pointer, publishedAt } = await withinTime(10_000, () => fetchPublishedPlan(clientId)).catch((error) => {
    throw error instanceof TimedOut ? new Error(error.message) : error;   // nothing was sent, so there is nothing to be unsure about
  });
  if (!draft || !publishedAt || !newerThan(from, publishedAt) || samePlan(draft, plan)) return;   // nothing the client sees is replaced
  queryClient.setQueryData<ClientMealPlan>(['client-meal-plan', clientId], (old) => old && { ...old, draft, pointer, publishedAt });
  await cacheSettled();
  throw new NewerPlan(publishedAt);
}

/** One publish, in its turn. `mine`: from the editor. Then the plan it replaces is checked first, and the draft kept on this device is settled after it. */
const publishInTurn = (clientId: string, plan: MealPlanDraft, queryClient: QueryClient, mine?: Changes): Promise<PublishResult> =>
  whileGoing(() => publishRuns.publish(clientId, plan, async () => {
    const from = mine && movedOn(clientId, mine.from);   // one before it in the queue may have landed since
    if (mine) await checkBase(clientId, plan, from, queryClient);
    const { publishedAt } = publishedState(await publishMealPlan(clientId, plan, queryClient), plan);
    if (mine && publishedAt) publishedOver(clientId, from, publishedAt);
    await cacheSettled();
    if (!mine) return;
    settleStored(clientId, mine.coachId, plan, from, publishedAt);
    dismissAbout(`plan:${clientId}`);   // "Couldn't publish" was about the changes that are out now
  }));

/** One of many: publishes a plan for this client and says exactly how it ended, without a message of its own (T12-11). */
export function publishToClient(clientId: string, plan: MealPlanDraft, queryClient: QueryClient): Promise<SendResult> {
  const publish = async () => {
    const result = await publishInTurn(clientId, plan, queryClient);
    if (!result.ok) throw result.error;
  };
  return sendPlan(plan, publish, async () => {
    refreshPlan(clientId, queryClient);
    return (await withinTime(10_000, () => fetchPublishedPlan(clientId))).draft;
  });
}

/**
 * Publishes a client's plan, after any publish for that client that is still on its way. It goes on when the coach leaves the
 * page. It only replaces the plan the changes started from. The draft kept on this device is cleared only if it is this very plan:
 * anything newer stays. A failure shows in the client's builder while that is open, and otherwise as a message wherever the coach is.
 */
export async function publishClientPlan(clientId: string, name: string | null, plan: MealPlanDraft, queryClient: QueryClient, mine: Changes): Promise<PublishResult> {
  const signedIn = sameSignIn();
  const result = await publishInTurn(clientId, plan, queryClient, mine);
  // Unless the database refused it, the plan may be saved after all, with only the answer lost. Read again, so the page shows what is stored.
  if (!result.ok && !refusal(result.error)) refreshPlan(clientId, queryClient);
  if (!result.ok && !publishRuns.watched(clientId)) {
    const whose = name && signedIn() ? `${name}'s` : "the client's";
    const newer = result.error instanceof NewerPlan ? `It was published again on ${shortDate(result.error.publishedAt)}, after these changes were started.` : null;
    const kept = readStored(clientId, mine.coachId) ? `The changes are kept on this device, in ${whose} Nutrition tab.` : "The changes couldn't be kept on this device.";
    toast({
      about: `plan:${clientId}`,
      variant: 'destructive',
      title: result.error instanceof TimedOut ? `Couldn't confirm that ${whose} plan was saved.` : `Couldn't publish ${whose} plan.`,
      description: [refusal(result.error) ?? newer, kept].filter(Boolean).join(' '),
      duration: Infinity,   // the client doesn't have this plan, so it stays until the coach has seen it
    });
  }
  return result;
}
