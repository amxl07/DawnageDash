import { ClipboardList } from '@/components/icons/lucide';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { CoachBadge } from '@/components/coach/CoachBadge';
import { ExercisePrescriptionSheet } from '@/components/plans/ExercisePrescriptionSheet';
import { PlanDayCard } from '@/components/plans/PlanDayCard';
import { DisclosureChevron } from '@/components/ui/DisclosureChevron';
import { MotionReveal } from '@/components/ui/MotionReveal';
import { Button, Card, EmptyState, ErrorState, Screen, SkeletonCard, Text } from '@/components/ui';
import type { PlanDay, PlanExercise } from '@/hooks/usePlans';
import type { PlanDayStatus } from '@/hooks/usePlanProgress';
import { relativeDays } from '@/hooks/usePlanProvenance';
import { useTrainingPlanModel } from './useTrainingPlanModel';
import { formatTypeLabel } from '@/lib/workout-constants';
import { iconSize, radius, spacing, useTheme } from '@/theme';

function exerciseTarget(exercise: PlanExercise): string {
  const target = exercise.duration || exercise.reps || '—';
  return `${exercise.sets} × ${target}`;
}

function exercisePrescription(exercise: PlanExercise): string {
  return `${exercise.name} · ${exerciseTarget(exercise)}`;
}

function NextSessionCard({
  day,
  status,
  onStart,
  onShowDetails,
}: {
  day: PlanDay;
  status: Extract<PlanDayStatus, 'today' | 'active'>;
  onStart: () => void;
  onShowDetails: (exercise: PlanExercise) => void;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const actionLabel = status === 'active' ? `Continue Day ${day.day_number}` : `Start Day ${day.day_number}`;

  return (
    <Card style={{ gap: spacing.md }}>
      <View style={{ gap: spacing.xs }}>
        <Text variant="label" tone="primary">Next session</Text>
        <Text variant="h2">{day.focus || `Day ${day.day_number}`}</Text>
        <Text variant="bodySm" tone="muted">
          Day {day.day_number} · {day.exercises.length} {day.exercises.length === 1 ? 'exercise' : 'exercises'}
        </Text>
      </View>
      {day.exercises.slice(0, 3).map((exercise, index) => (
        <Text key={exercise.id ?? `${exercise.name}-${index}`} variant="bodySm" numeric>
          {exercisePrescription(exercise)}
        </Text>
      ))}
      {day.exercises.length > 3 ? (
        <Text variant="bodySm" tone="muted">+{day.exercises.length - 3} more</Text>
      ) : null}
      <Button label={actionLabel} onPress={onStart} style={{ minHeight: 48 }} />
      <Pressable
        onPress={() => setOpen((value) => !value)}
        accessibilityRole="button"
        accessibilityLabel={`${open ? 'Hide' : 'View'} exercises for Day ${day.day_number}`}
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => ({
          minHeight: 48,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: spacing.sm,
          borderRadius: radius.md,
          backgroundColor: pressed ? colors.pressed : 'transparent',
        })}
      >
        <Text variant="bodySm" tone="primary">{open ? 'Hide exercises' : 'View exercises'}</Text>
        <DisclosureChevron expanded={open} size={iconSize.md} color={colors.mutedForeground} />
      </Pressable>
      <MotionReveal revision={open ? 'open' : 'closed'}>
        {open ? (
          <View style={{ gap: spacing.md }}>
            {day.notes ? <Text variant="bodySm" tone="muted">{day.notes}</Text> : null}
            {day.exercises.map((exercise, index) => (
              <View
                key={exercise.id ?? `${exercise.name}-${index}`}
                style={{
                  gap: spacing.xs,
                  paddingTop: spacing.md,
                  borderTopWidth: 1,
                  borderTopColor: colors.border,
                }}
              >
                <Text>{exercise.name}</Text>
                <Text variant="bodySm" tone="muted" numeric>{exerciseTarget(exercise)}</Text>
                {exercise.notes ? <Text variant="bodySm" tone="muted">{exercise.notes}</Text> : null}
                <Pressable
                  onPress={() => onShowDetails(exercise)}
                  accessibilityRole="button"
                  accessibilityLabel={`Show details for ${exercise.name}`}
                  style={({ pressed }) => ({
                    minWidth: 48,
                    minHeight: 48,
                    alignSelf: 'flex-start',
                    justifyContent: 'center',
                    paddingHorizontal: spacing.sm,
                    borderRadius: radius.sm,
                    backgroundColor: pressed ? colors.pressed : 'transparent',
                  })}
                >
                  <Text variant="bodySm" tone="primary">Details</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}
      </MotionReveal>
    </Card>
  );
}

export function TrainingPlan({ header }: { header: ReactNode }) {
  const { colors } = useTheme();
  const [selectedExercise, setSelectedExercise] = useState<PlanExercise | null>(null);
  const model = useTrainingPlanModel();
  const { pointer, focusedDay, startDay } = model;
  const plan = model.source === 'none' && !model.days.length ? undefined : { source: model.source, days: model.days };
  const { hasChanged, updatedAt } = model.provenance;
  const profileError = model.errors.find((error) => error.key === 'profile');
  const planError = model.errors.find((error) => error.key === 'plan');
  const progressError = model.errors.find((error) => error.key === 'progress');
  const remainingDays = focusedDay ? model.days.filter((day) => day.id !== focusedDay.id) : model.days;

  return (
    <>
      <Screen archetype="root">
        <View style={{ gap: spacing.lg }}>
          {header}

          <View testID="plan-section-content" style={{ gap: spacing.md }}>
            {profileError ? (
              <ErrorState
                title={profileError.hasData ? "Profile couldn’t refresh" : "Profile didn’t load"}
                message="Retry to check your plan assignment."
                onRetry={profileError.retry}
                retryLabel="Retry profile"
              />
            ) : null}
            {planError ? (
              <ErrorState
                title={planError.hasData ? "Training plan couldn’t refresh" : "Training plan didn’t load"}
                message={planError.hasData ? "Your saved plan is shown below." : "Retry to load your training plan."}
                onRetry={planError.retry}
                retryLabel="Retry training plan"
              />
            ) : null}
            {progressError ? (
              <ErrorState
                title="Training history couldn’t load"
                message="Retry to check which sessions are logged."
                onRetry={progressError.retry}
                retryLabel="Retry training history"
              />
            ) : null}

            {model.phase === 'loading' ? (
              <SkeletonCard lines={4} />
            ) : model.phase === 'error' ? null : model.phase === 'empty' || !pointer ? (
              <Card>
                <EmptyState
                  icon={ClipboardList}
                  title="No workout plan yet"
                  message="Your sessions will appear here when assigned."
                />
              </Card>
            ) : (
              <View style={{ gap: spacing.md }}>
                <View style={{ gap: spacing.xs, paddingVertical: spacing.sm }}>
                  <Text variant="label" tone="muted">
                    {plan?.source === 'template' ? 'Training template' : 'Assigned plan'}
                  </Text>
                  <Text variant="h2">
                    {pointer.level} · {formatTypeLabel(pointer.workoutType)}
                    {pointer.subCategory ? ` · ${formatTypeLabel(pointer.subCategory)}` : ''} ·{' '}
                    {pointer.daysPerWeek}-day
                  </Text>
                  {plan?.source === 'user' ? <CoachBadge caption="Assigned by" /> : null}
                  {plan?.source === 'template' ? (
                    <Text variant="bodySm" tone="muted">
                      Preview these exercises. Your coach can assign a plan tailored to you before you start.
                    </Text>
                  ) : null}
                  {updatedAt && plan?.source === 'user' ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                      <Text variant="bodySm" tone={hasChanged ? 'primary' : 'muted'}>
                        {hasChanged ? 'Coach update' : 'Updated'} {relativeDays(updatedAt)}
                      </Text>
                      {hasChanged ? (
                        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary }} />
                      ) : null}
                    </View>
                  ) : null}
                </View>

                {focusedDay ? (
                  <View testID="plan-current-day">
                    <NextSessionCard
                      day={focusedDay}
                      status={model.statusOf(focusedDay.day_number) as Extract<PlanDayStatus, 'today' | 'active'>}
                      onStart={() => startDay(focusedDay)}
                      onShowDetails={setSelectedExercise}
                    />
                  </View>
                ) : null}

                {remainingDays.length ? remainingDays.map((day) => (
                  <PlanDayCard
                    key={day.id}
                    day={day}
                    status={model.statusOf(day.day_number)}
                    onStart={plan?.source === 'user' ? () => startDay(day) : undefined}
                    onShowDetails={setSelectedExercise}
                  />
                )) : focusedDay ? null : (
                  <Card>
                    <EmptyState
                      icon={ClipboardList}
                      title="No sessions in this plan"
                      message="Check with your coach for the session details."
                    />
                  </Card>
                )}
              </View>
            )}
            {model.notes.training || model.notes.cardio || model.notes.steps ? (
              <Card style={{ gap: spacing.md }}>
                <Text variant="h2">Coach notes</Text>
                {model.notes.training ? <Text variant="bodySm">{model.notes.training}</Text> : null}
                {model.notes.cardio ? (
                  <View style={{ gap: spacing.xs }}>
                    <Text variant="label" tone="muted">Cardio</Text>
                    <Text variant="bodySm">{model.notes.cardio}</Text>
                  </View>
                ) : null}
                {model.notes.steps ? (
                  <View style={{ gap: spacing.xs }}>
                    <Text variant="label" tone="muted">Steps</Text>
                    <Text variant="bodySm">{model.notes.steps}</Text>
                  </View>
                ) : null}
              </Card>
            ) : null}
          </View>
        </View>
      </Screen>

      <ExercisePrescriptionSheet
        visible={selectedExercise !== null}
        exercise={selectedExercise}
        onClose={() => setSelectedExercise(null)}
      />
    </>
  );
}
