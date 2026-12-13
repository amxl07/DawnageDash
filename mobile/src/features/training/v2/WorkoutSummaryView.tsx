import { format } from '@/lib/date-fns';
import { View } from 'react-native';

import { Icon, PillButton, SectionTitle, Skeleton, StateCard, SubpageHeading, Surface, Text, useDesignTheme } from '@/design';
import { formatAmount } from '@/features/nutrition/nutrition-model';
import { parseLocalDate } from '@/lib/dates';
import type { LogSummary } from '../history-model';

export type WorkoutSummaryViewProps = {
  state: { kind: 'loading' } | { kind: 'missing' } | { kind: 'error'; onRetry: () => void }
    | { kind: 'ready'; title: string; date: string; summary: LogSummary };
  onBack: () => void;
  onEdit: () => void;
};

function Stat({ value, label }: { value: string; label: string }) {
  const { colors } = useDesignTheme();
  return (
    <View style={{ flex: 1, minHeight: 85, borderRadius: 20, backgroundColor: colors.sunken, alignItems: 'center', justifyContent: 'center', padding: 10 }}>
      <Text variant="value">{value}</Text>
      <Text tone="muted">{label}</Text>
    </View>
  );
}

/** The prototype's workout summary (inventory §1.6). Duration and session effort arrive with Phase 4's data. */
export function WorkoutSummaryView({ state, onBack, onEdit }: WorkoutSummaryViewProps) {
  const { colors } = useDesignTheme();
  const title = state.kind === 'ready' ? state.title : 'Workout';
  return (
    <View>
      <SubpageHeading kicker="WORKOUT SUMMARY" title={title} onBack={onBack} />
      {state.kind === 'loading' ? <><Skeleton height={190} /><Skeleton height={240} radius="list" /></>
        : state.kind === 'error' ? <StateCard icon="training" title="This workout couldn’t load." actionLabel="Try again" onAction={state.onRetry} />
          : state.kind === 'missing' ? <StateCard kind="local" icon="training" title="This workout isn’t available." message="It may have been deleted." actionLabel="Back to history" onAction={onBack} />
            : (
              <>
                <Surface variant="raised" style={{ padding: 20, gap: 6 }}>
                  <Text variant="kicker" tone="brandInk">{`COMPLETED · ${format(parseLocalDate(state.date), 'd MMMM').toUpperCase()}`}</Text>
                  <Text variant="section">{state.title}</Text>
                  {state.summary.text !== null ? <Text style={{ marginTop: 8 }}>{state.summary.text}</Text> : (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                      <Stat value={String(state.summary.sets)} label="Sets done" />
                      <Stat value={formatAmount(state.summary.volume)} label="Volume · kg" />
                    </View>
                  )}
                </Surface>
                {state.summary.exercises.length ? (
                  <>
                    <SectionTitle title="Exercises" />
                    <Surface variant="raised" radius="list" style={{ paddingVertical: 4, paddingHorizontal: 16 }}>
                      {state.summary.exercises.map((exercise, index) => (
                        <View key={`${exercise.name}-${index}`} style={{ minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: index ? 1 : 0, borderTopColor: colors.line }}>
                          <Text tone="muted">{String(index + 1).padStart(2, '0')}</Text>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text variant="list">{exercise.name}</Text>
                            <Text tone="muted">{exercise.total ? `${exercise.done} of ${exercise.total} sets` : 'Sets not recorded'}</Text>
                          </View>
                          {exercise.total > 0 && exercise.done === exercise.total ? <Icon name="check" size={17} color={colors.ink} /> : null}
                        </View>
                      ))}
                    </Surface>
                  </>
                ) : null}
                <View style={{ marginTop: 20 }}><PillButton label="Edit workout" variant="secondary" onPress={onEdit} /></View>
              </>
            )}
    </View>
  );
}
