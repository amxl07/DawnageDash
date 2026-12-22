// Sending one plan to many clients, with an exact answer for each. Relative imports only, so it can be tested.
import { samePlan } from './nutrition/draft';
import type { MealPlanDraft } from './nutrition/types';
import { refusal } from './refusal';

export type SendResult =
  | { state: 'done' }
  /** Nothing changed for this client. The reason is there when the database gave one. */
  | { state: 'failed'; reason: string | null }
  /** The save got no answer, and the client's plan couldn't be read afterwards. */
  | { state: 'unknown'; reason: null };
export type SendState = SendResult | { state: 'waiting' } | { state: 'sending' };

/**
 * Publishes the plan for one client. When the save fails without the database saying why, it may have landed with only the answer
 * lost, so the plan the client has now decides.
 */
export async function sendPlan(plan: MealPlanDraft, publish: () => Promise<unknown>, stored: () => Promise<MealPlanDraft | null>): Promise<SendResult> {
  try {
    await publish();
    return { state: 'done' };
  } catch (error) {
    const reason = refusal(error);
    if (reason) return { state: 'failed', reason };
    try { return samePlan(await stored(), plan) ? { state: 'done' } : { state: 'failed', reason: null }; } catch { return { state: 'unknown', reason: null }; }
  }
}

const AT_ONCE = 3;
const NOT_SENT: SendResult = { state: 'failed', reason: 'Not sent: you stopped it.' };

/** Sends to every client, a few at a time. One failure never stops the others; once `stopped`, the rest is not sent. */
export async function sendToAll(
  ids: string[], send: (id: string) => Promise<SendResult>, onChange: (id: string, state: SendState) => void, stopped: () => boolean = () => false, atOnce = AT_ONCE,
): Promise<Map<string, SendResult>> {
  const results = new Map<string, SendResult>();
  const left = [...ids];
  const worker = async () => {
    for (let id = left.shift(); id !== undefined; id = left.shift()) {
      const go = !stopped();
      if (go) onChange(id, { state: 'sending' });
      const result = go ? await send(id).catch((): SendResult => ({ state: 'unknown', reason: null })) : NOT_SENT;
      results.set(id, result);
      onChange(id, result);
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
  return results;
}

/** Who has the new plan and who doesn't, in one or two sentences. */
export function sendSummary(results: Map<string, SendResult>, names: Map<string, string>): string {
  const who = (state: SendResult['state']) => Array.from(results.entries()).filter(([, r]) => r.state === state).map(([id]) => names.get(id) ?? 'A client');
  const list = (all: string[]) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`);
  const [done, failed, unknown] = [who('done'), who('failed'), who('unknown')];
  const all = results.size;
  const first = done.length === 0 ? 'Nobody has the new plan.'
    : done.length < all ? `${done.length} of ${all} clients ${done.length === 1 ? 'has' : 'have'} the new plan.`
      : all === 1 ? `${done[0]} has the new plan.` : `${all} clients have the new plan.`;
  return [
    first,
    failed.length > 0 ? `Nothing changed for ${list(failed)}.` : '',
    unknown.length > 0 ? `We couldn't check which plan ${list(unknown)} ${unknown.length === 1 ? 'has' : 'have'}.` : '',
  ].filter(Boolean).join(' ');
}
