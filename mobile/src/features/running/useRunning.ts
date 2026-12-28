import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { readAllRows } from '@/lib/read-all-rows';
import type { RunLog, RunningPlan } from '../../../../shared/running-plan';
import { saidOf, type RunInput } from './persistRun';
import { readRunOutbox, type RunDelivery, type RunOutboxItem } from './runOutbox';

export type ShownLog = RunLog & { delivery: 'synced' | 'queued' | 'blocked' };
export type Running = {
  /** none: no running plan at all. error: something of it couldn't be read, so nothing may be called missing. */
  state: 'loading' | 'error' | 'none' | 'ready';
  /** The active one, else the newest. */
  plan: RunningPlan | null;
  earlier: RunningPlan[];
  /** Of every plan. What waits on the phone lies over what was read. */
  logs: ShownLog[];
  /** By run log id. */
  replies: Map<string, string>;
  refresh: () => void;
};
type ReplyRow = { run_log_id: string; body: string };

/** A shown run as it is sent. */
export const inputOf = ({ created_at: _created, updated_at: _updated, delivery: _delivery, ...run }: ShownLog): RunInput => run;

const key = (userId: string | undefined, kind: 'plans' | 'logs' | 'replies' | 'waiting') => ['running', userId, kind] as const;
const isSameRun = (a: Pick<RunLog, 'plan_id' | 'run_id'>, b: Pick<RunLog, 'plan_id' | 'run_id'>) => a.plan_id === b.plan_id && a.run_id === b.run_id;

/** Numbers from the database may arrive as text. */
const readLog = (row: RunLog): RunLog => ({
  ...row, week_number: Number(row.week_number), distance_km: Number(row.distance_km), duration_seconds: Number(row.duration_seconds),
  average_heart_rate: row.average_heart_rate === null ? null : Number(row.average_heart_rate), effort: Number(row.effort),
});

/** A run that waits, on the row that is there already or as a new one. The row keeps its id, so that the coach's reply stays with it. */
function layOver(logs: RunLog[], waiting: RunOutboxItem[]): ShownLog[] {
  const left = [...waiting];
  const shown = logs.map((log): ShownLog => {
    const at = left.findIndex((item) => isSameRun(item.run, log));
    if (at < 0) return { ...log, delivery: 'synced' };
    const [item] = left.splice(at, 1);
    return { ...log, ...saidOf(item.run), delivery: deliveryOf(item) };
  });
  return [...shown, ...left.map((item): ShownLog => {
    const at = new Date(item.queuedAt).toISOString();
    return { ...item.run, created_at: at, updated_at: at, delivery: deliveryOf(item) };
  })];
}
const deliveryOf = (item: RunOutboxItem) => (item.failure && !item.failure.retryable ? 'blocked' as const : 'queued' as const);

/** The client's running plans, their runs and the coach's replies. Works from the gym-ready pack without a signal. */
export function useRunning(): Running {
  const { user } = useAuth();
  const userId = user?.id;
  const queryClient = useQueryClient();
  const plans = useQuery({ queryKey: key(userId, 'plans'), queryFn: () => readAllRows<RunningPlan>('running_plans', userId!), enabled: Boolean(userId) });
  // Most clients have no running plan: nothing more is asked for then.
  const enabled = Boolean(userId && plans.data?.length);
  const logs = useQuery({ queryKey: key(userId, 'logs'), queryFn: async () => (await readAllRows<RunLog>('run_logs', userId!)).map(readLog), enabled });
  const replies = useQuery({ queryKey: key(userId, 'replies'), queryFn: () => readAllRows<ReplyRow>('run_replies', userId!, { owner: 'client_id', order: 'run_log_id' }), enabled });
  const waiting = useQuery({ queryKey: key(userId, 'waiting'), queryFn: () => readRunOutbox(userId!), enabled, staleTime: 0 });

  const sorted = useMemo(() => [...(plans.data ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)), [plans.data]);
  const plan = sorted.find((each) => each.status === 'active') ?? sorted[0] ?? null;
  const parts = [plans, logs, replies, waiting];
  const state = plans.data && !plan ? 'none' : parts.every((part) => part.data !== undefined) ? 'ready' : parts.some((part) => part.isError && part.data === undefined) ? 'error' : 'loading';

  return {
    state,
    plan,
    earlier: useMemo(() => sorted.filter((each) => each !== plan), [sorted, plan]),
    logs: useMemo(() => (logs.data && waiting.data ? layOver(logs.data, waiting.data) : []), [logs.data, waiting.data]),
    replies: useMemo(() => new Map((replies.data ?? []).map((reply) => [reply.run_log_id, reply.body])), [replies.data]),
    // Joins a read that is under way, instead of starting it over.
    refresh: useCallback(() => { void queryClient.invalidateQueries({ queryKey: ['running', userId] }, { cancelRefetch: false }); }, [queryClient, userId]),
  };
}

/**
 * What the screens know once a run was kept, refused or sent. A sent run goes into the runs that were read before they are read again:
 * it no longer waits on the phone, and it must not look like a run that wasn't done if that reading fails.
 */
export function afterRunDelivery(queryClient: QueryClient, event: RunDelivery): void {
  const { userId, run } = event;
  if (event.status !== 'synced') {
    void queryClient.invalidateQueries({ queryKey: key(userId, 'waiting') });
    return;
  }
  const now = new Date().toISOString();
  queryClient.setQueryData<RunLog[]>(key(userId, 'logs'), (logs) => logs && (logs.some((log) => isSameRun(log, run))
    ? logs.map((log) => (isSameRun(log, run) ? { ...log, ...saidOf(run), id: event.id, updated_at: now } : log))
    : [...logs, { ...run, id: event.id, created_at: now, updated_at: now }]));
  void queryClient.invalidateQueries({ queryKey: ['running', userId] });
  void queryClient.invalidateQueries({ queryKey: ['userProfile', userId] });   // a first run can start the program
}
