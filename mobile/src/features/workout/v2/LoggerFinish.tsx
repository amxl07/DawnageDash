import { Pressable, View } from 'react-native';

import { Icon, PillButton, Surface, Text, useDesignTheme } from '@/design';
import { designRadius } from '@/theme/tokens';

function Close({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors, shadow } = useDesignTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised, boxShadow: shadow.raised }}>
      <Icon name="close" size={20} />
    </Pressable>
  );
}

function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Text variant="bodyStrong" tone="muted">{label}</Text>
    </Pressable>
  );
}

function Check() {
  const { colors } = useDesignTheme();
  return (
    <View style={{ width: 55, height: 55, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink, marginBottom: 23 }}>
      <Icon name="check" size={28} color={colors.canvas} />
    </View>
  );
}

/** Inventory §1.7 "Stage review": each exercise's completed sets, tap to jump back, "Finish anyway". */
export function LoggerReview({ exercises, onJump, onBack, onContinue }: {
  exercises: { name: string; done: number; total: number }[];
  onJump: (index: number) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const { colors } = useDesignTheme();
  const incomplete = exercises.some((exercise) => exercise.done < exercise.total);
  return (
    <View style={{ paddingTop: 20 }}>
      <Close label="Back to the workout" onPress={onBack} />
      <Text variant="kicker" tone="brandInk" style={{ marginTop: 28 }}>Before you finish</Text>
      <Text variant="headline" accessibilityRole="header">Review workout</Text>
      <Text tone="muted" style={{ marginBottom: 20 }}>Check the completed and incomplete work before saving.</Text>
      <Surface variant="raised" style={{ paddingVertical: 7, paddingHorizontal: 16 }}>
        {exercises.map((exercise, index) => {
          const done = exercise.total > 0 && exercise.done >= exercise.total;
          return (
            <Pressable key={`${index}:${exercise.name}`} onPress={() => onJump(index)} accessibilityRole="button"
              accessibilityLabel={`${exercise.name}, ${exercise.done} of ${exercise.total} sets completed. Go to exercise`}
              style={{ minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 11, borderTopWidth: index ? 1 : 0, borderTopColor: colors.line }}>
              <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? colors.ink : colors.sunken }}>
                {done ? <Icon name="check" size={16} color={colors.canvas} /> : <Text variant="bodyStrong">{index + 1}</Text>}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="bodyStrong">{exercise.name}</Text>
                <Text tone="muted">{`${exercise.done} of ${exercise.total} sets completed`}</Text>
              </View>
              <Icon name="arrow" size={18} />
            </Pressable>
          );
        })}
      </Surface>
      <View style={{ marginTop: 16, gap: 4 }}>
        <PillButton label={incomplete ? 'Finish anyway' : 'Finish workout'} onPress={onContinue} testID="logger-review-continue" />
        <Link label="Go back" onPress={onBack} />
      </View>
    </View>
  );
}

export type LoggerSummaryProps = {
  firstName: string | null;
  elapsed: string | null;
  sets: number;
  volume: number;
  best: { name: string; detail: string; gain: string | null } | null;
  incompleteSets: number;
  excludedSets: number;
  effort: number | null;
  sending: boolean;
  error: string | null;
  onEffort: (value: number | null) => void;
  onSave: () => void;
  onSkip: () => void;
  onBack: () => void;
};

/**
 * Inventory §1.7 "Stage summary". "How hard was today?" starts empty (Ruling 4): pick 1–10 and Save, or Skip to
 * save without a rating. Stats show only what was recorded (no time without a start, no volume without loads).
 */
export function LoggerSummary(props: LoggerSummaryProps) {
  const { colors, shadow } = useDesignTheme();
  const stat = (label: string, value: string, unit?: string) => (
    <View key={label} accessible accessibilityLabel={`${label}: ${value}${unit ? ` ${unit}` : ''}`} style={{ flex: 1, minWidth: 0 }}>
      <Text variant="value">{value}</Text>
      <Text tone="muted">{unit ? `${label} · ${unit}` : label}</Text>
    </View>
  );
  return (
    <View style={{ paddingTop: 20 }}>
      <Close label="Back to the workout" onPress={props.onBack} />
      <View style={{ marginTop: 28 }}>
        <Check />
        <Text variant="kicker" tone="brandInk">Session complete</Text>
        <Text variant="greeting" accessibilityRole="header" style={{ fontSize: 34, lineHeight: 39, letterSpacing: -0.8 }}>
          {props.firstName ? `Strong work,\n${props.firstName}.` : 'Strong work.'}
        </Text>
      </View>
      <Surface variant="raised" style={{ flexDirection: 'row', gap: 12, padding: 18, marginTop: 22 }} testID="workout-summary-metrics">
        {props.elapsed ? stat('Time', props.elapsed) : null}
        {stat('Completed sets', String(props.sets))}
        {props.volume > 0 ? stat('Volume', props.volume.toLocaleString('en-US'), 'kg') : null}
      </Surface>
      {props.best ? (
        <Surface variant="raised" style={{ flexDirection: 'row', gap: 12, padding: 15, marginTop: 12 }}>
          <Icon name="chart" size={20} color={colors.brandInk} />
          <View style={{ flex: 1 }}>
            <Text variant="kicker" tone="brandInk">This session’s best</Text>
            <Text variant="bodyStrong">{`${props.best.name} · ${props.best.detail}`}</Text>
            {props.best.gain ? <Text tone="muted">{props.best.gain}</Text> : null}
          </View>
        </Surface>
      ) : null}
      {props.incompleteSets > 0 ? <Text tone="muted" style={{ marginTop: 12 }}>{`${props.incompleteSets} ${props.incompleteSets === 1 ? 'set is' : 'sets are'} still incomplete. You can go back to enter ${props.incompleteSets === 1 ? 'it' : 'them'} or save this session as recorded.`}</Text> : null}
      {props.excludedSets > 0 ? <Text tone="danger" style={{ marginTop: 8 }}>{`${props.excludedSets} completed ${props.excludedSets === 1 ? 'set has' : 'sets have'} values that cannot be included in volume. Review their weight and repetitions.`}</Text> : null}
      <View style={{ marginTop: 25, marginBottom: 20 }}>
        <Text variant="bodyStrong" style={{ fontSize: 16, lineHeight: 22, marginBottom: 10 }}>How hard was today?</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="How hard was today, 1 to 10"
          style={{ flexDirection: 'row', gap: 3, padding: 5, borderRadius: designRadius.pill, backgroundColor: colors.sunken, boxShadow: shadow.inset }}>
          {Array.from({ length: 10 }, (_, index) => index + 1).map((value) => {
            const selected = props.effort === value;
            return (
              <Pressable key={value} onPress={() => props.onEffort(selected ? null : value)} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={String(value)}
                hitSlop={{ top: 7, bottom: 7 }}
                style={{ flex: 1, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? colors.ink : 'transparent' }}>
                <Text style={{ color: selected ? colors.canvas : colors.ink }}>{value}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
          <Text tone="muted">Comfortable</Text>
          <Text tone="muted">Max effort</Text>
        </View>
      </View>
      {props.error ? <Text tone="danger" accessibilityLiveRegion="polite" style={{ marginBottom: 10 }}>{props.error}</Text> : null}
      <PillButton label={props.sending ? 'Saving…' : 'Save workout'} disabled={props.sending || props.effort === null} onPress={props.onSave} testID="confirm-save-workout" />
      <Link label="Skip and save" onPress={props.sending ? () => undefined : props.onSkip} />
    </View>
  );
}

/** Inventory §1.7 "Stage saved": queued, refused (blocked, v1 copy), or synced later in the background. */
export function LoggerSaved({ status, dayLabel, summary, time, error, onDone, onRetry, onEdit }: {
  status: 'queued' | 'blocked' | 'synced';
  dayLabel: string;
  summary: string;
  time: string | null;
  error: string | null;
  onDone: () => void;
  onRetry: () => void;
  onEdit: () => void;
}) {
  const blocked = status === 'blocked';
  return (
    <View style={{ paddingTop: 110, alignItems: 'center' }} testID="workout-receipt-reveal">
      <Check />
      <Text variant="headline" accessibilityRole="header" style={{ fontSize: 28, lineHeight: 34, textAlign: 'center', marginTop: 4, marginBottom: 7 }}>
        {blocked ? 'Couldn’t sync workout' : status === 'synced' ? 'Workout saved and synced' : 'Saved on this device'}
      </Text>
      <Text tone="muted" style={{ textAlign: 'center' }}>
        {blocked ? 'Your recorded work is kept on this device. Review the issue below, then retry.' : status === 'synced' ? 'Your coach can now see today’s session.' : 'It will sync when you are back online.'}
      </Text>
      <Surface variant="raised" style={{ alignSelf: 'stretch', padding: 20, marginTop: 26, marginBottom: 17 }}>
        <Text variant="kicker" tone="brandInk">{dayLabel}</Text>
        <Text variant="bodyStrong" style={{ fontSize: 15, lineHeight: 21 }}>{summary}</Text>
        {time ? <Text tone="muted">{`${time} total time`}</Text> : null}
      </Surface>
      {error ? <Text tone="danger" accessibilityLiveRegion="polite" style={{ alignSelf: 'stretch', marginBottom: 12 }}>{error}</Text> : null}
      <View style={{ alignSelf: 'stretch', gap: 4 }}>
        {blocked ? <PillButton label="Retry save" onPress={onRetry} testID="confirm-save-workout" /> : <PillButton label="Back to Training" onPress={onDone} />}
        <Link label="Return to editing" onPress={onEdit} />
      </View>
    </View>
  );
}
