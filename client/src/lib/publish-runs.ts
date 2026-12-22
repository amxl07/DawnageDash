// One publish at a time per client (T11-23). Pure bookkeeping, so it can be unit-tested; relative imports only.
import type { MealPlanDraft } from './nutrition/types';

export type PublishResult = { ok: true } | { ok: false; error: unknown };
export interface PublishRun {
  /** The plan on its way to the client. */
  plan: MealPlanDraft;
  /** How it ends. Never rejects. */
  done: Promise<PublishResult>;
}
/** Called without a result when a publish starts, and with it when that publish has ended. */
type Watcher = (ended?: PublishResult) => void;
/** Says whether the coach can see what this watcher shows. */
type InView = () => boolean;

/**
 * Remembers the publish on its way for each client, outside any component: leaving the page doesn't stop it, and an editor that
 * comes back must know about it. A second publish for the same client waits its turn, so the newest plan is the last to land.
 */
export function createPublishRuns() {
  const running = new Map<string, PublishRun>();
  const queue = new Map<string, Promise<PublishResult>>();   // the last publish asked for
  const watchers = new Map<string, Map<Watcher, InView>>();
  const tell = (clientId: string, ended?: PublishResult) => Array.from(watchers.get(clientId)?.keys() ?? []).forEach((w) => w(ended));

  async function run(clientId: string, plan: MealPlanDraft, send: () => Promise<void>): Promise<PublishResult> {
    let finish: (result: PublishResult) => void = () => {};
    running.set(clientId, { plan, done: new Promise((resolve) => { finish = resolve; }) });
    tell(clientId);
    let result: PublishResult = { ok: true };
    try { await send(); } catch (error) { result = { ok: false, error }; }
    running.delete(clientId);
    tell(clientId, result);
    finish(result);
    return result;
  }

  return {
    current: (clientId: string): PublishRun | null => running.get(clientId) ?? null,
    publish(clientId: string, plan: MealPlanDraft, send: () => Promise<void>): Promise<PublishResult> {
      const before = queue.get(clientId);
      const mine = before ? before.then(() => run(clientId, plan, send)) : run(clientId, plan, send);
      queue.set(clientId, mine);
      void mine.then(() => { if (queue.get(clientId) === mine) queue.delete(clientId); });
      return mine;
    },
    watch(clientId: string, watcher: Watcher, inView: InView = () => true): () => void {
      const all = watchers.get(clientId) ?? new Map<Watcher, InView>();
      watchers.set(clientId, all.set(watcher, inView));
      return () => { all.delete(watcher); };
    },
    /** True while an editor for this client is on screen, so it can show how a publish ended. */
    watched: (clientId: string): boolean => Array.from(watchers.get(clientId)?.values() ?? []).some((inView) => inView()),
  };
}
