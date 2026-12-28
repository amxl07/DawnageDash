import { Pressable, View } from 'react-native';

import { Icon, PillButton, SectionTitle, StateCard, SubpageHeading, Surface, Text, useDesignTheme } from '@/design';
import { CoachAvatar } from '@/features/coach/CoachAvatar';
import type { PlanExercise } from '@/hooks/usePlans';
import { designRadius } from '@/theme/tokens';
import { exerciseTargetLabel, warmupLabel, type DayCardState } from '../plan-labels';

export type TrainingDayViewProps = {
  /** null when the day number isn't in the plan any more (the coach changed it, or an old link). */
  day: { title: string; notes: string | null; exercises: PlanExercise[]; state: DayCardState } | null;
  coachName: string | null;
  onBack: () => void;
  onShowExercise: (exercise: PlanExercise) => void;
};

const firstName = (name: string | null) => name?.trim().split(/\s+/)[0] ?? null;
export const noteKicker = (coachName: string | null, plural = false) => `${firstName(coachName)?.toUpperCase() ?? 'COACH'}’S ${plural ? 'NOTES' : 'NOTE'}`;

/** The prototype's day detail (inventory §1.6): the coach's note, then the exercises. */
export function TrainingDayView({ day, coachName, onBack, onShowExercise }: TrainingDayViewProps) {
  const { colors } = useDesignTheme();
  return (
    <View>
      <SubpageHeading kicker="YOUR PLAN" title={day?.title ?? 'Session'} onBack={onBack} />
      {!day ? (
        <StateCard kind="local" icon="training" title="This session isn’t in your plan anymore." message="Your coach may have changed your plan." actionLabel="Back to plan" onAction={onBack} />
      ) : (
        <>
          {day.notes ? (
            <Surface variant="raised" style={{ padding: 18, flexDirection: 'row', gap: 13, alignItems: 'flex-start' }}>
              <CoachAvatar size="small" opens />
              <View style={{ flex: 1 }}>
                <Text variant="kicker" tone="brandInk">{noteKicker(coachName)}</Text>
                <Text>{day.notes}</Text>
              </View>
            </Surface>
          ) : null}
          <SectionTitle title="Exercises" />
          {day.exercises.length ? (
            <Surface variant="raised" radius="list" style={{ overflow: 'hidden' }}>
              {day.exercises.map((exercise, index) => {
                const warmups = warmupLabel(exercise);
                const target = `${exerciseTargetLabel(exercise)}${warmups ? ` · ${warmups}` : ''}`;
                return (
                  <Pressable
                    key={exercise.id ?? `${exercise.name}-${index}`}
                    onPress={() => onShowExercise(exercise)}
                    accessibilityRole="button"
                    accessibilityLabel={`${exercise.name}, ${target}`}
                    style={({ pressed }) => ({ minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 11, paddingHorizontal: 14, borderTopWidth: index ? 1 : 0, borderTopColor: colors.line, opacity: pressed ? 0.8 : 1 })}
                  >
                    <View style={{ width: 38, height: 38, borderRadius: designRadius.pill, backgroundColor: colors.sunken, alignItems: 'center', justifyContent: 'center' }}>
                      <Text variant="bodyStrong" tone="muted">{String(index + 1).padStart(2, '0')}</Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text variant="list">{exercise.name}</Text>
                      <Text tone="muted">{target}</Text>
                    </View>
                    <Icon name="arrow" size={17} color={colors.ink} />
                  </Pressable>
                );
              })}
            </Surface>
          ) : <Text tone="muted">No exercises listed for this session.</Text>}
        </>
      )}
    </View>
  );
}

/** The sticky footer: start, continue or repeat the session. Template days are a preview, so they have none. */
export function TrainingDayFooter({ state, onStart }: { state: DayCardState; onStart: () => void }) {
  if (state === 'preview') return null;
  const label = state === 'active' ? 'Continue session' : state === 'done' ? 'Repeat session' : 'Start session';
  return <PillButton label={label} onPress={onStart} />;
}
