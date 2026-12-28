import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, Alert, Pressable, View } from 'react-native';

import { DesignSheet, Icon, PillButton, Segmented, Text, useDesignTheme, pressedOnWeb } from '@/design';
import { fieldFont } from '@/design/fieldFont';
import { useAuth } from '@/contexts/AuthContext';
import { format } from '@/lib/date-fns';
import { parseLocalDate } from '@/lib/dates';
import { designRadius, designType } from '@/theme/tokens';
import { targetText, type Pain, type RunningPlan } from '../../../../../shared/running-plan';
import type { RunInput } from '../persistRun';
import { emptyForm, formOf, NOTES_MAX, PAIN_WHERE_MAX, paceOf, readRunForm, runDays, type RunForm, type RunProblems } from '../run-form';
import { newRunId } from '../run-id';
import { saveRun } from '../runOutbox';
import type { RunItem } from '../running-model';
import { inputOf } from '../useRunning';
import { EffortPicker } from './EffortPicker';

/** The run is on the phone before it is sent, so on a weak signal the client needn't wait for the answer. */
const LONGEST_WAIT = 4000;
type TypedField = 'km' | 'minutes' | 'seconds' | 'heartRate' | 'painWhere' | 'notes';
const TYPED: TypedField[] = ['km', 'minutes', 'seconds', 'heartRate', 'painWhere', 'notes'];

const dayName = (date: string, today: string) => `${date === today ? 'Today, ' : ''}${format(parseLocalDate(date), 'EEE d MMM')}`;

/** Logs a run, or edits a logged one. A new `key` for each opening: what is typed lives as long as the component. */
export function LogRunSheet({ visible, plan, item, number, today, onClose, onSaved }: {
  visible: boolean; plan: RunningPlan; item: RunItem; number: number | null; today: string; onClose: () => void; onSaved: () => void;
}) {
  const { colors, shadow } = useDesignTheme();
  const { user } = useAuth();
  // The run as it was when the client opened this. The coach may change it, or take it out, while they type.
  const [opened] = useState(() => ({ item, id: newRunId(), form: item.log ? formOf(item.log) : emptyForm(plan, item.week, item.run.day, today) }));
  const { log, run, week } = opened.item;
  const planned = log?.planned ?? run;
  const [form, setForm] = useState<RunForm>(opened.form);
  const [problems, setProblems] = useState<RunProblems>({});
  const [choosesDay, setChoosesDay] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const rightPace = useRef<string | null>(null);
  const inputs = useRef<Partial<Record<TypedField, ComponentRef<typeof BottomSheetTextInput> | null>>>({});

  const changed = JSON.stringify(form) !== JSON.stringify(opened.form);
  const change = (next: Partial<RunForm>) => {
    setForm((before) => ({ ...before, ...next }));
    setProblems((before) => Object.fromEntries(Object.entries(before).filter(([field]) => !(field in next))));
  };

  const close = () => {
    // Once it is being saved it is on the phone.
    if (!changed || saving) { onClose(); return; }
    Alert.alert(log ? 'Discard your changes?' : 'Discard this run?', 'What you typed will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: onClose },
    ]);
  };

  const save = async () => {
    if (busy.current || !user) return;
    const read = readRunForm(form);
    if (!read.ok) {
      setProblems(read.problems);
      AccessibilityInfo.announceForAccessibility(Object.values(read.problems).join(' '));
      const first = TYPED.find((field) => read.problems[field]);
      if (first) inputs.current[first]?.focus();
      return;
    }
    setProblems({});
    const { distance_km, duration_seconds } = read.values;
    const pace = `${distance_km}:${duration_seconds}`;
    if (read.odd && rightPace.current !== pace) {
      Alert.alert('Check distance or time', `That makes ${paceOf(form)}, which is unusual for a run.`, [
        { text: 'Change it', style: 'cancel' },
        { text: 'It’s right, save', onPress: () => { rightPace.current = pace; void save(); } },
      ]);
      return;
    }
    const input: RunInput = log ? { ...inputOf(log), ...read.values } : { id: opened.id, user_id: user.id, plan_id: plan.id, run_id: run.id, week_number: week, planned: run, ...read.values };
    busy.current = true;
    setSaving(true);
    setFailed(false);
    let waiting: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([saveRun(user.id, input, log?.updated_at), new Promise((resolve) => { waiting = setTimeout(resolve, LONGEST_WAIT); })]);
      onSaved();
    } catch {
      setFailed(true);
    } finally {
      clearTimeout(waiting);
      busy.current = false;
      setSaving(false);
    }
  };

  const problem = (field: keyof RunForm) => (problems[field] ? <Text tone="danger" accessibilityRole="alert" style={{ marginTop: 6, marginHorizontal: 3 }}>{problems[field]}</Text> : null);
  const input = (field: TypedField, label: string, { unit, long, ...props }: { unit?: string; long?: boolean; large?: boolean; placeholder?: string; keyboardType?: 'decimal-pad' | 'number-pad'; maxLength?: number }) => (
    <View style={{ justifyContent: 'center' }}>
      <BottomSheetTextInput
        ref={(node) => { inputs.current[field] = node; }}
        value={form[field]}
        onChangeText={(text) => change({ [field]: text })}
        accessibilityLabel={label}
        placeholder={props.placeholder}
        placeholderTextColor={colors.muted}
        keyboardType={props.keyboardType}
        maxLength={props.maxLength}
        multiline={long}
        textAlignVertical={long ? 'top' : 'center'}
        maxFontSizeMultiplier={1.6}
        style={fieldFont([props.large ? { ...designType.value, lineHeight: undefined } : designType.input, {
          minWidth: 0, minHeight: long ? 84 : 56, borderRadius: designRadius.input, borderWidth: 1, borderColor: problems[field] ? colors.danger : 'transparent', backgroundColor: colors.sunken, boxShadow: shadow.inset,
          paddingVertical: long ? 14 : 0, paddingLeft: 15, paddingRight: unit ? 52 : 15, fontSize: props.large ? 21 : 15, color: colors.ink,
        }])}
      />
      {unit ? <Text tone="muted" maxFontSizeMultiplier={1.3} style={{ position: 'absolute', right: 15, pointerEvents: 'none' }}>{unit}</Text> : null}
    </View>
  );
  const pace = paceOf(form);
  const days = runDays(plan, week, today);
  const title = `${log ? 'Edit' : 'Log'} ${number ? `Run ${number}` : 'run'}`;

  return (
    <DesignSheet visible={visible} onClose={close} dismissible={!changed || saving} kicker={`${planned.type} · ${targetText(planned)}`} title={title}>
      <Pressable
        onPress={() => setChoosesDay(!choosesDay)}
        accessibilityRole="button"
        accessibilityLabel={`Day of the run: ${dayName(form.date, today)}`}
        aria-expanded={choosesDay}
        style={({ pressed }) => ({ alignSelf: 'flex-start', minHeight: 44, borderRadius: designRadius.pill, backgroundColor: colors.raised, boxShadow: shadow.raised, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, opacity: pressed ? 0.7 : 1 })}
      >
        <Icon name="calendar" size={16} color={colors.muted} />
        <Text variant="button">{dayName(form.date, today)}</Text>
        <View style={{ transform: [{ rotate: choosesDay ? '-90deg' : '90deg' }] }}><Icon name="arrow" size={15} color={colors.muted} /></View>
      </Pressable>
      {choosesDay ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          {days.map((date) => {
            const selected = date === form.date;
            return (
              <Pressable key={date} onPress={() => { change({ date }); setChoosesDay(false); }} accessibilityRole="button" accessibilityLabel={dayName(date, today)} accessibilityState={{ selected }} {...pressedOnWeb(selected)}
                style={({ pressed }) => ({ minHeight: 44, borderRadius: designRadius.pill, borderWidth: 1, borderColor: selected ? colors.brandInk : 'transparent', backgroundColor: selected ? colors.soft : colors.sunken, justifyContent: 'center', paddingHorizontal: 14, opacity: pressed ? 0.7 : 1 })}>
                <Text variant={selected ? 'bodyStrong' : 'body'} tone={selected ? 'brandInk' : 'ink'}>{dayName(date, today)}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <Field label="Distance">{input('km', 'Distance in kilometres', { unit: 'km', large: true, keyboardType: 'decimal-pad', maxLength: 7 })}{problem('km')}</Field>
      <Field label="Time">
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>{input('minutes', 'Minutes', { unit: 'min', large: true, keyboardType: 'number-pad', maxLength: 3 })}</View>
          <View style={{ flex: 1 }}>{input('seconds', 'Seconds', { unit: 'sec', large: true, keyboardType: 'number-pad', maxLength: 2 })}</View>
        </View>
        {problem('minutes')}{problem('seconds')}
      </Field>
      <View accessible accessibilityLabel={`Average pace: ${pace ?? 'not yet known'}`} style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 6, marginTop: 10, marginHorizontal: 3 }}>
        <Text tone="muted">Average pace</Text>
        <Text variant="bodyStrong">{pace ?? '–'}</Text>
      </View>
      <Field label="Average heart rate" optional>{input('heartRate', 'Average heart rate, optional', { unit: 'bpm', keyboardType: 'number-pad', maxLength: 3 })}{problem('heartRate')}</Field>
      <Field label="How hard was it?"><EffortPicker value={form.effort} target={planned.effort} onChange={(effort) => change({ effort })} />{problem('effort')}</Field>
      <Field label="Any pain?">
        <Segmented label="Any pain?" value={form.pain === 'none' ? 'none' : 'yes'} options={[{ value: 'none', label: 'No' }, { value: 'yes', label: 'Yes' }]} onChange={(pain) => change({ pain })} />
        {form.pain === 'none' ? null : (
          <View style={{ marginTop: -8 }}>
            <Segmented<Exclude<Pain, 'none'> | 'yes'> label="How bad was it?" value={form.pain} options={[{ value: 'mild', label: 'Mild' }, { value: 'moderate', label: 'Moderate' }, { value: 'severe', label: 'Severe' }]} onChange={(pain) => change({ pain })} />
            <View style={{ marginTop: -12 }}>{problem('pain')}</View>
            <View style={{ marginTop: 8 }}>{input('painWhere', 'Where did it hurt? Optional', { placeholder: 'Where? (optional)', maxLength: PAIN_WHERE_MAX })}{problem('painWhere')}</View>
          </View>
        )}
      </Field>
      <Field label="Notes" optional tight={form.pain === 'none'}>{input('notes', 'Notes, optional', { placeholder: 'Anything to add?', long: true, maxLength: NOTES_MAX })}{problem('notes')}</Field>

      <View style={{ marginTop: 20, gap: 10 }}>
        {Object.keys(problems).length ? <Text tone="danger" accessibilityRole="alert" style={{ textAlign: 'center' }}>Check what is marked above.</Text> : null}
        {failed ? <Text tone="danger" accessibilityRole="alert" style={{ textAlign: 'center' }}>This run couldn’t be saved on your phone. Try again.</Text> : null}
        <PillButton variant="brand" label={saving ? 'Saving…' : 'Save run'} disabled={saving} onPress={() => void save()} testID="run-save" />
      </View>
    </DesignSheet>
  );
}

function Field({ label, optional = false, tight = false, children }: { label: string; optional?: boolean; tight?: boolean; children: ReactNode }) {
  return (
    <View style={{ marginTop: tight ? 0 : 18 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginHorizontal: 3, marginBottom: 8 }}>
        <Text variant="button">{label}</Text>
        {optional ? <Text tone="muted" style={{ fontSize: 14 }}>(optional)</Text> : null}
      </View>
      {children}
    </View>
  );
}
