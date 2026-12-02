import { Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { SwipeableSlide } from '@/components/logger/SwipeableSlide';
import { Icon, PillButton, ProgressTrack, Surface, Text, useDesignTheme, type IconName } from '@/design';
import { SET_EFFORTS, type SetEffort } from '@/lib/workout-content';
import { designRadius } from '@/theme/tokens';
import type { LoggerSetView } from './loggerModel';

export type SetField = 'weight' | 'reps' | 'duration';
const EFFORT_LABEL: Record<SetEffort, string> = { easy: 'Easy', good: 'Good', hard: 'Hard', max: 'Max' };

export type LoggerViewProps = {
  title: string;
  elapsed: string | null;
  exerciseNumber: number;
  exerciseCount: number;
  doneSets: number;
  totalSets: number;
  exercise: { name: string; target: string | null; lastTime: string | null; timed: boolean; notes: boolean; demo: boolean } | null;
  sets: LoggerSetView[];
  status: { text: string; danger: boolean } | null;
  timer: { label: string; running: boolean } | null;
  canPrev: boolean;
  canNext: boolean;
  onClose: () => void;
  onOverview: () => void;
  onAddExercise: () => void;
  onPrev: () => void;
  onNext: () => void;
  onEdit: (setId: string, field: SetField) => void;
  onCheck: (setId: string) => void;
  onAddSet: () => void;
  onRemoveSet: (setId: string) => void;
  onPlates: () => void;
  onOptions: () => void;
  onNotes: () => void;
  onDemo: () => void;
  onTimer: () => void;
  onFinish: () => void;
};

function Round({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID?: string }) {
  const { colors, shadow } = useDesignTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID={testID}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised, boxShadow: shadow.raised, opacity: pressed ? 0.7 : 1 })}>
      <Icon name={icon} size={20} />
    </Pressable>
  );
}

function Chip({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { colors, shadow } = useDesignTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 13, borderRadius: designRadius.pill, flexDirection: 'row', alignItems: 'center', gap: 6,
        backgroundColor: colors.raised, boxShadow: shadow.raised, opacity: pressed ? 0.7 : 1 })}>
      <Icon name={icon} size={17} />
      <Text variant="bodyStrong">{label}</Text>
    </Pressable>
  );
}

function Link({ label, icon, onPress, testID }: { label: string; icon?: IconName; onPress: () => void; testID?: string }) {
  const { colors } = useDesignTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" testID={testID} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8 }}>
      {icon ? <Icon name={icon} size={18} color={colors.brandInk} /> : null}
      <Text variant="bodyStrong" tone="brandInk">{label}</Text>
    </Pressable>
  );
}

/** One set (inventory §1.7 `.logger-set`): number, weight or time, reps, check; swipe left > 65 pt or the "Remove set" action removes it. */
function SetRow({ set, timed, canRemove, onEdit, onCheck, onRemove }: {
  set: LoggerSetView; timed: boolean; canRemove: boolean; onEdit: (field: SetField) => void; onCheck: () => void; onRemove: () => void;
}) {
  const { colors, shadow } = useDesignTheme();
  const swipe = Gesture.Pan().runOnJS(true).enabled(canRemove).activeOffsetX([-20, 20]).failOffsetY([-12, 12])
    .onEnd((event) => { if (event.translationX < -65) onRemove(); });
  const name = set.warmup ? 'warm-up' : `set ${set.label}`;
  const cell = (field: SetField, value: LoggerSetView['primary']) => (
    <Pressable onPress={() => onEdit(field)} accessibilityRole="button"
      accessibilityLabel={`${field === 'weight' ? 'Weight' : field === 'reps' ? 'Reps' : 'Time'}, ${name}: ${value.placeholder ? 'not entered' : `${value.text} ${value.unit}`}. Edit`}
      style={{ flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 4, paddingTop: 12 }}>
      <Text variant="value" style={{ fontSize: 18, color: value.placeholder ? colors.muted : colors.ink }}>{value.text}</Text>
      <Text tone="muted">{value.unit}</Text>
    </Pressable>
  );
  return (
    <GestureDetector gesture={swipe}>
      <View
        style={{ minHeight: set.current ? 84 : set.completed ? 61 : 68, borderRadius: designRadius.tile, flexDirection: 'row', alignItems: 'center', gap: 4,
          paddingLeft: 10, paddingRight: 8, opacity: set.warmup ? 0.72 : 1,
          backgroundColor: set.current ? colors.soft : set.completed ? colors.raised : colors.sunken,
          boxShadow: set.current ? shadow.inset : undefined, transform: set.completed ? [{ scale: 0.985 }] : undefined }}>
        <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: set.completed ? colors.ink : colors.raised }}>
          <Text variant="bodyStrong" style={{ color: set.completed ? colors.canvas : colors.ink }}>{set.label}</Text>
        </View>
        {cell(timed ? 'duration' : 'weight', set.primary)}
        {set.secondary ? cell('reps', set.secondary) : <View style={{ flex: 1 }} />}
        <Pressable onPress={onCheck} accessibilityRole="button" testID={set.current ? 'logger-check-current' : undefined}
          // On the check, not the row: a container that isn't itself accessible never receives actions on iOS.
          accessibilityActions={canRemove ? [{ name: 'remove', label: 'Remove set' }] : []}
          onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === 'remove') onRemove(); }}
          accessibilityLabel={set.completed ? `Mark ${name} incomplete` : `Complete ${name}`}
          style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
            backgroundColor: set.completed ? colors.ink : 'transparent', borderWidth: set.completed ? 0 : 2, borderColor: colors.ink }}>
          {set.completed ? <Icon name="check" size={22} color={colors.canvas} /> : null}
        </Pressable>
        {set.best ? (
          <View style={{ position: 'absolute', right: 59, top: -6, height: 18, paddingHorizontal: 8, borderRadius: designRadius.pill, backgroundColor: colors.brandFill, justifyContent: 'center' }}>
            <Text style={{ color: colors.onBrandFill, fontSize: 12, lineHeight: 16, fontWeight: '700' }}>Best yet</Text>
          </View>
        ) : null}
      </View>
    </GestureDetector>
  );
}

/** Decision 6: the active workout logger (inventory §1.7 "Stage active"). Props only; the screen owns state. */
export function LoggerView(props: LoggerViewProps) {
  const { colors } = useDesignTheme();
  const { exercise } = props;
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Round icon="close" label="Close workout logger" onPress={props.onClose} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text variant="bodyStrong" numberOfLines={1}>{props.title || 'Workout'}</Text>
          {props.elapsed ? <Text tone="muted" accessibilityLabel={`Time so far ${props.elapsed}`}>{props.elapsed}</Text> : null}
        </View>
        <Round icon="list" label="Open workout overview" onPress={props.onOverview} testID="workout-overview" />
      </View>
      {props.status ? <Text tone={props.status.danger ? 'danger' : 'muted'} accessibilityLiveRegion="polite" style={{ textAlign: 'center', marginTop: 8 }}>{props.status.text}</Text> : null}
      {exercise ? (
        <>
          <View style={{ marginTop: 18, marginBottom: 21, marginHorizontal: 2 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
              <Text tone="muted">{`Exercise ${props.exerciseNumber} of ${props.exerciseCount}`}</Text>
              <Text variant="bodyStrong">{`${props.doneSets}/${props.totalSets} sets`}</Text>
            </View>
            <ProgressTrack value={props.exerciseCount ? props.exerciseNumber / props.exerciseCount : 0} accessibilityLabel={`Exercise ${props.exerciseNumber} of ${props.exerciseCount}`} />
          </View>
          <SwipeableSlide canPrev={props.canPrev} canNext={props.canNext} onPrev={props.onPrev} onNext={props.onNext}>
            <View>
              <View style={{ position: 'absolute', top: 0, right: 0, width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.sunken }}>
                <Text tone="muted">{String(props.exerciseNumber).padStart(2, '0')}</Text>
              </View>
              <Text variant="headline" accessibilityRole="header" style={{ fontSize: 27, lineHeight: 33, marginRight: 45 }}>{exercise.name}</Text>
              {exercise.target ? <Text style={{ marginTop: 4 }}>{exercise.target}</Text> : null}
              <Text tone="muted">{exercise.lastTime ? `Last time: ${exercise.lastTime}` : 'First time logging this exercise'}</Text>
              {exercise.notes || exercise.demo ? (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 15 }}>
                  {exercise.notes ? <Chip icon="clipboard" label="Coach notes" onPress={props.onNotes} /> : null}
                  {exercise.demo ? <Chip icon="play" label="Demo" onPress={props.onDemo} /> : null}
                </View>
              ) : null}
              <View style={{ gap: 8, marginTop: 19 }}>
                {props.sets.map((set) => (
                  <SetRow key={set.id} set={set} timed={exercise.timed} canRemove={props.sets.length > 1}
                    onEdit={(field) => props.onEdit(set.id, field)} onCheck={() => props.onCheck(set.id)} onRemove={() => props.onRemoveSet(set.id)} />
                ))}
              </View>
            </View>
          </SwipeableSlide>
          {props.timer ? (
            <Pressable onPress={props.onTimer} accessibilityRole="button"
              style={{ marginTop: 10, minHeight: 56, borderRadius: designRadius.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
                backgroundColor: props.timer.running ? colors.brandFill : colors.ink }}>
              <Icon name={props.timer.running ? 'check' : 'play'} size={18} color={props.timer.running ? colors.onBrandFill : colors.canvas} />
              <Text variant="button" style={{ color: props.timer.running ? colors.onBrandFill : colors.canvas }}>{props.timer.label}</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={props.onAddSet} accessibilityRole="button" testID="workout-add-set"
            style={{ marginTop: 10, minHeight: 50, borderRadius: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: colors.raised }}>
            <Icon name="plus" size={18} />
            <Text variant="bodyStrong">Add set</Text>
          </Pressable>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, marginVertical: 12 }}>
            {!exercise.timed ? <Link icon="calculator" label="Plates" onPress={props.onPlates} /> : null}
            <Link icon="list" label="Options" onPress={props.onOptions} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {props.canPrev ? <Link label="Previous exercise" onPress={props.onPrev} /> : <View />}
            {props.canNext ? <Link label="Next exercise" onPress={props.onNext} /> : <View />}
          </View>
          <Link label="Finish workout" onPress={props.onFinish} testID="logger-finish-visible" />
        </>
      ) : (
        <Surface variant="raised" style={{ padding: 22, marginTop: 24, gap: 14 }}>
          <Text tone="muted">No assigned workout is available yet. Add an exercise to start your session.</Text>
          <PillButton label="Add your first exercise" onPress={props.onAddExercise} testID="workout-empty-add" />
        </Surface>
      )}
    </View>
  );
}

export type LoggerDockProps = {
  /** Effort chips for the set just completed (decision 7, Ruling 3). */
  effort: { setLabel: string; value: SetEffort | null } | null;
  rest: { clock: string; paused: boolean; ready: boolean; nextSet: string | null } | null;
  undo: boolean;
  onEffort: (effort: SetEffort) => void;
  onRestToggle: () => void;
  onRestLess: () => void;
  onRestMore: () => void;
  onRestSkip: () => void;
  onUndo: () => void;
};

/**
 * The floating dock (inventory §1.7 rest dock, effort chips, undo toast). Unlike the prototype, the effort chips
 * live inside the dock, so they never cover "Add set", and they show after every completed set even without rest.
 */
export function LoggerDock(props: LoggerDockProps) {
  const { colors, shadow } = useDesignTheme();
  if (!props.effort && !props.rest && !props.undo) return null;
  const small = (label: string, onPress: () => void, accessibilityLabel = label) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => ({ minHeight: 44, minWidth: 44, paddingHorizontal: 8, borderRadius: designRadius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.sunken, opacity: pressed ? 0.7 : 1 })}>
      <Text variant="bodyStrong">{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ gap: 8 }}>
      {props.undo ? (
        <View accessibilityLiveRegion="polite" style={{ alignSelf: 'center', minHeight: 48, borderRadius: designRadius.pill, flexDirection: 'row', alignItems: 'center', gap: 18, paddingLeft: 17, paddingRight: 6, backgroundColor: colors.ink }}>
          <Text style={{ color: colors.canvas }}>Set removed</Text>
          <Pressable onPress={props.onUndo} accessibilityRole="button" accessibilityLabel="Undo remove set"
            style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: designRadius.pill, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.raised }}>
            <Icon name="undo" size={16} />
            <Text variant="bodyStrong">Undo</Text>
          </Pressable>
        </View>
      ) : null}
      {props.effort || props.rest ? (
        <Surface variant="raised" style={{ borderRadius: 27, padding: 10, gap: 10, boxShadow: shadow.raised }}>
          {props.effort ? (
            <View accessibilityRole="radiogroup" accessibilityLabel={`Effort for ${props.effort.setLabel}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <Text tone="muted">Effort</Text>
              {SET_EFFORTS.map((effort) => {
                const selected = props.effort?.value === effort;
                return (
                  <Pressable key={effort} onPress={() => props.onEffort(effort)} accessibilityRole="radio" accessibilityLabel={EFFORT_LABEL[effort]} accessibilityState={{ selected }}
                    style={{ flex: 1, minHeight: 44, borderRadius: designRadius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? colors.ink : colors.sunken }}>
                    <Text style={{ color: selected ? colors.canvas : colors.ink }}>{EFFORT_LABEL[effort]}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          {props.rest ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Pressable onPress={props.onRestToggle} accessibilityRole="button" accessibilityLabel={props.rest.paused ? 'Resume rest' : 'Pause rest'}
                style={{ width: 50, height: 50, borderRadius: 25, borderWidth: 6, borderColor: props.rest.ready ? colors.brand : colors.line,
                  backgroundColor: props.rest.ready ? colors.brand : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={props.rest.ready ? 'check' : props.rest.paused ? 'play' : 'clock'} size={18} color={props.rest.ready ? colors.onBrandFill : colors.ink} />
              </Pressable>
              <View style={{ flex: 1, paddingLeft: 6 }} accessible accessibilityLiveRegion="polite"
                accessibilityLabel={props.rest.ready ? `Time for ${props.rest.nextSet ?? 'the next set'}` : `Rest ${props.rest.paused ? 'paused' : ''} ${props.rest.clock}`}>
                <Text variant="kicker" tone="brandInk">{props.rest.ready ? `Time for ${props.rest.nextSet ?? 'the next set'}` : props.rest.paused ? 'Paused' : 'Rest'}</Text>
                <Text variant="value" style={{ fontSize: 26, lineHeight: 29 }}>{props.rest.clock}</Text>
              </View>
              {!props.rest.ready ? <>{small('−15 s', props.onRestLess, 'Shorten rest by 15 seconds')}{small('+15 s', props.onRestMore, 'Extend rest by 15 seconds')}</> : null}
              {small(props.rest.ready ? 'Close' : 'Skip', props.onRestSkip, props.rest.ready ? 'Close rest' : 'Skip rest')}
            </View>
          ) : null}
        </Surface>
      ) : null}
    </View>
  );
}
