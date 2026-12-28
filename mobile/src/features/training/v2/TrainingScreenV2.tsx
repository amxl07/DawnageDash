import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ScrollView } from 'react-native';

import { DesignScreen, PageHeading, Segmented, StatusPill } from '@/design';
import { useRefreshWhileSeen } from '@/features/running/useRefreshWhileSeen';
import { useRunning } from '@/features/running/useRunning';
import { RunningView } from '@/features/running/v2/RunningView';
import { useCoach } from '@/hooks/useCoach';
import { relativeDays } from '@/hooks/usePlanProvenance';
import type { TrainingView } from '../training-navigation';
import { dayCardState, dayTitle } from '../plan-labels';
import { useTrainingPlanModel, type TrainingPlanModel } from '../useTrainingPlanModel';
import { PlanView, type PlanViewProps } from './PlanView';

const ERROR_COPY = {
  profile: { missing: ['Profile didn’t load', 'Retry to check your plan assignment.'], stale: ['Profile couldn’t refresh', 'Retry to check your plan assignment.'] },
  plan: { missing: ['Training plan didn’t load', 'Retry to load your training plan.'], stale: ['Training plan couldn’t refresh', 'Your saved plan is shown below.'] },
  progress: { missing: ['Training history couldn’t load', 'Retry to check which sessions are logged.'], stale: ['Training history couldn’t load', 'Retry to check which sessions are logged.'] },
} as const;

function planViewProps(model: TrainingPlanModel, coachName: string | null, openDay: (day: number) => void): PlanViewProps {
  const missing = model.errors.find((error) => !error.hasData && error.key !== 'progress');
  const state: PlanViewProps['state'] = model.phase === 'loading' ? { kind: 'loading' }
    : model.phase === 'error' && missing ? { kind: 'error', title: ERROR_COPY[missing.key].missing[0], message: ERROR_COPY[missing.key].missing[1], onRetry: () => model.errors.forEach((error) => error.retry()) }
      : model.phase === 'empty' ? { kind: 'empty' } : { kind: 'ready' };
  const focused = model.focusedDay;
  return {
    state,
    refreshErrors: model.errors.filter((error) => error.hasData || error.key === 'progress').map((error) => ({ title: ERROR_COPY[error.key].stale[0], message: ERROR_COPY[error.key].stale[1], onRetry: error.retry })),
    changedNote: model.provenance.hasChanged && model.provenance.updatedAt ? `Coach updated your plan ${relativeDays(model.provenance.updatedAt)}` : null,
    templateNote: model.source === 'template',
    resume: focused && model.statusOf(focused.day_number) === 'active' ? { title: dayTitle(focused), onPress: () => model.startDay(focused) } : null,
    days: model.days.map((day) => ({
      key: day.id,
      number: day.day_number,
      title: dayTitle(day),
      meta: day.exercises.length ? `${day.exercises.length} ${day.exercises.length === 1 ? 'exercise' : 'exercises'}` : 'No exercises listed',
      state: dayCardState(model.statusOf(day.day_number), model.source),
      onOpen: () => openDay(day.day_number),
      onStart: () => model.startDay(day),
    })),
    notes: { ...model.notes, coachName },
  };
}

const VIEWS: { value: TrainingView; label: string }[] = [{ value: 'plan', label: 'Plan' }, { value: 'history', label: 'History' }];
const VIEWS_WITH_RUNNING: typeof VIEWS = [{ value: 'plan', label: 'Strength' }, { value: 'running', label: 'Running' }, { value: 'history', label: 'History' }];

/** Training v2: the heading and Plan/History control; Plan is PlanView, History is the paged list (Task 8). A client with a running plan has Strength, Running and History. */
export function TrainingScreenV2({ initialView, onViewChange, history }: { initialView: TrainingView; onViewChange?: (view: TrainingView) => void; history?: (header: ReactNode) => ReactNode }) {
  const router = useRouter();
  const [selected, setView] = useState<TrainingView>(initialView);
  useEffect(() => { setView(initialView); }, [initialView]);
  const select = useCallback((next: TrainingView) => { setView(next); onViewChange?.(next); }, [onViewChange]);
  const model = useTrainingPlanModel();
  const running = useRunning();
  // Also without one: the coach may have made a plan since.
  useRefreshWhileSeen(running.refresh);
  // While it isn't known whether there is a running plan, only a client who came for it hears of it.
  const hasRunning = running.state !== 'none' && (running.plan !== null || selected === 'running');
  const view = selected === 'running' && !hasRunning ? 'plan' : selected;
  const scroll = useRef<ScrollView>(null);
  const { data: coach } = useCoach();
  const coachName = coach?.kind === 'assigned' ? coach.coach.full_name : null;
  const firstName = coachName?.trim().split(/\s+/)[0];
  const kicker = model.source === 'template' ? 'Training template' : firstName ? `Assigned by ${firstName}` : 'Assigned plan';
  const header = (
    <>
      <PageHeading kicker={kicker} title="Training" accessory={coach?.kind === 'assigned' && model.source !== 'template' ? <StatusPill label="Coach assigned" /> : undefined} />
      <Segmented label="Training view" value={view} onChange={select} options={hasRunning ? VIEWS_WITH_RUNNING : VIEWS} />
    </>
  );
  if (view === 'history') return history ? <>{history(header)}</> : <DesignScreen root>{header}</DesignScreen>;
  return (
    <DesignScreen root scrollRef={scroll}>
      {header}
      {view === 'running'
        ? <RunningView running={running} sessions={model.sessionsThisWeek()} coachName={coachName} onJump={() => scroll.current?.scrollTo({ y: 0, animated: false })} />
        : <PlanView {...planViewProps(model, coachName, (day) => router.push({ pathname: '/(app)/training-day', params: { day: String(day) } }))} />}
    </DesignScreen>
  );
}
