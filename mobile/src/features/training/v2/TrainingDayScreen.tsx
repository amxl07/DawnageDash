import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { DesignScreen, Skeleton, StateCard, SubpageHeading } from '@/design';
import { useCoach } from '@/hooks/useCoach';
import type { PlanExercise } from '@/hooks/usePlans';
import { dayCardState, dayTitle } from '../plan-labels';
import { useTrainingPlanModel } from '../useTrainingPlanModel';
import { ExerciseSheet } from './ExerciseSheet';
import { TrainingDayFooter, TrainingDayView } from './TrainingDayView';

/** /(app)/training-day?day=N: a plan day, full screen with native back and no tab bar over its footer. */
export function TrainingDayScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ day?: string | string[] }>();
  const number = Number(Array.isArray(params.day) ? params.day[0] : params.day);
  const model = useTrainingPlanModel();
  const { data: coach } = useCoach();
  const coachName = coach?.kind === 'assigned' ? coach.coach.full_name : null;
  const [exercise, setExercise] = useState<PlanExercise | null>(null);
  const back = () => router.back();

  if (model.phase === 'loading') {
    return <DesignScreen><SubpageHeading kicker="YOUR PLAN" title="Session" onBack={back} /><Skeleton height={96} /><Skeleton height={300} radius="list" /></DesignScreen>;
  }
  if (model.phase === 'error') {
    return (
      <DesignScreen>
        <SubpageHeading kicker="YOUR PLAN" title="Session" onBack={back} />
        <StateCard icon="training" title="Training plan didn’t load" message="Retry to load your training plan." actionLabel="Try again" onAction={() => model.errors.forEach((error) => error.retry())} />
      </DesignScreen>
    );
  }
  const day = model.days.find((candidate) => candidate.day_number === number);
  const state = day ? dayCardState(model.statusOf(day.day_number), model.source) : 'unknown';
  return (
    <>
      <DesignScreen footer={day && state !== 'preview' ? <TrainingDayFooter state={state} onStart={() => model.startDay(day)} /> : undefined}>
        <TrainingDayView
          day={day ? { title: dayTitle(day), notes: day.notes, exercises: day.exercises, state } : null}
          coachName={coachName}
          onBack={back}
          onShowExercise={setExercise}
        />
      </DesignScreen>
      <ExerciseSheet exercise={exercise} coachName={coachName} onClose={() => setExercise(null)} />
    </>
  );
}
