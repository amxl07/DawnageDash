// Sending one plan to many clients, with an exact answer for each. Relative imports only, so it can be tested.
import { samePlan } from './nutrition/draft';
import type { MealPlanDraft } from './nutrition/types';
import { answered, refusal } from './refusal';

export type SendResult =
  | { state: 'done' }
  /** Nothing changed for this client. The reason is there when the database gave one. */
  | { state: 'failed'; reason: string | null }
  /** A save got no answer, now or before, and the client's plan isn't the new one. It can still become that (T12-16). */
  | { state: 'unknown'; reason: string | null };
export type SendState = SendResult | { state: 'waiting' } | { state: 'sending' };

/**
 * Publishes the plan for one client. When the save gets no answer, it may have landed all the same: then the client has this very
 * plan by now. Anything else says nothing, because the save can also land later.
 */
export async function sendPlan(plan: MealPlanDraft, publish: () => Promise<unknown>, stored: () => Promise<MealPlanDraft | null>): Promise<SendResult> {
  try {
    await publish();
    return { state: 'done' };
  } catch (error) {
    const reason = refusal(error);
    if (reason || answered(error)) return { state: 'failed', reason };
    try { if (samePlan(await stored(), plan)) return { state: 'done' }; } catch { /* not readable either */ }
    return { state: 'unknown', reason: null };
  }
}

const AT_ONCE = 3;

export interface SendOptions {
  /** Once true, the rest is not sent. */
  stopped?: () => boolean;
  /** Those an earlier try gave no answer for. Until a save lands, nobody knows which plan they have, however this try ends. */
  unsure?: ReadonlySet<string>;
  atOnce?: number;
}

/** Sends to every client, a few at a time. One failure never stops the others. */
export async function sendToAll(
  ids: string[], send: (id: string) => Promise<SendResult>, onChange: (id: string, state: SendState) => void, { stopped = () => false, unsure = new Set(), atOnce = AT_ONCE }: SendOptions = {},
): Promise<Map<string, SendResult>> {
  const results = new Map<string, SendResult>();
  const left = [...ids];
  const worker = async () => {
    for (let id = left.shift(); id !== undefined; id = left.shift()) {
      const go = !stopped();
      if (go) onChange(id, { state: 'sending' });
      const again = unsure.has(id);
      const ended: SendResult = go ? await send(id).catch((): SendResult => ({ state: 'unknown', reason: null })) : { state: 'failed', reason: `Not sent${again ? ' again' : ''}: you stopped it.` };
      const result: SendResult = again && ended.state === 'failed' ? { state: 'unknown', reason: ended.reason } : ended;
      results.set(id, result);
      onChange(id, result);
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
  return results;
}

/** Who has the new plan and who doesn't, in one or two sentences. Without `names` it only says how many. */
export function sendSummary(results: Map<string, SendResult>, names: Map<string, string> | null): string {
  const who = (state: SendResult['state']) => Array.from(results.entries()).filter(([, r]) => r.state === state).map(([id]) => names?.get(id) ?? 'A client');
  const list = (all: string[]) => (!names ? `${all.length} ${all.length === 1 ? 'client' : 'clients'}` : all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`);
  const [done, failed, unknown] = [who('done'), who('failed'), who('unknown')];
  const all = results.size;
  const first = done.length === 0 ? (unknown.length > 0 ? '' : 'Nobody has the new plan.')
    : done.length < all ? `${done.length} of ${all} clients ${done.length === 1 ? 'has' : 'have'} the new plan.`
      : all === 1 ? `${names ? done[0] : '1 client'} has the new plan.` : `${all} clients have the new plan.`;
  return [
    first,
    failed.length > 0 ? `Nothing changed for ${list(failed)}.` : '',
    unknown.length > 0 ? `We couldn't confirm that ${list(unknown)} ${unknown.length === 1 ? 'has' : 'have'} the new plan.` : '',
  ].filter(Boolean).join(' ');
}
