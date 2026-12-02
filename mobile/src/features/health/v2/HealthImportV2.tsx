import { Keyboard, Platform, Pressable, View } from 'react-native';

import { DesignSheet, Icon, PillButton, Text, useDesignTheme } from '@/design';
import { HEALTH_ACCESS_EXPLANATION, HEALTH_FIELDS, healthFieldDefinition, healthFieldLabel, type HealthField } from '../health-model';
import type { HealthReviewState } from '../health-review';
import { useHealthImport, type HealthImportProps } from '../useHealthImport';

const displayValue = (field: HealthField, value: number) =>
  `${value.toLocaleString(undefined, { maximumFractionDigits: healthFieldDefinition(field).precision ?? 0 })} ${healthFieldDefinition(field).unit}`;
const time = (date: Date, timeZone?: string) => date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', ...(timeZone ? { timeZone } : {}) });

function TextLink({ label, onPress, disabled, tone = 'brandInk' }: { label: string; onPress: () => void; disabled?: boolean; tone?: 'brandInk' | 'muted' }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled) }}
      style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
      <Text variant="bodyStrong" tone={tone}>{label}</Text>
    </Pressable>
  );
}

/** v1's review (copy, checkbox semantics, replace-or-use wording) in a design sheet (Phase 7 Ruling 2). */
export function HealthReviewSheetV2({ state, onRead, onClose, onToggle, onApply }: {
  state: HealthReviewState; onRead: () => void; onClose: () => void; onToggle: (field: HealthField) => void; onApply: () => void;
}) {
  const { colors, shadow } = useDesignTheme();
  const result = state.result;
  const choicesDisabled = state.stage !== 'result' || !!state.error;
  return (
    <DesignSheet visible={state.stage !== 'closed'} onClose={onClose} title="Review health data">
      <View style={{ gap: 14 }}>
        <Text selectable tone="muted">{`${state.scope?.date ?? ''} · ${state.scope?.timezone ?? ''}`}</Text>
        {state.stage === 'intro' ? (
          <>
            <Text selectable>{HEALTH_ACCESS_EXPLANATION}</Text>
            <Text tone="muted">Allow only the measurements you want, or enter your check-in manually.</Text>
            {!state.error ? <PillButton label="Choose access and read this day" onPress={onRead} testID="health-read" /> : null}
          </>
        ) : null}
        {state.stage === 'loading' ? (
          <View accessibilityLiveRegion="polite" style={{ gap: 6 }}>
            <Text>Reading accessible records…</Text>
            <Text tone="muted">Complete the system access dialog if it appears. You can close this review at any time.</Text>
          </View>
        ) : null}
        {result ? (
          <>
            <View style={{ gap: 6 }}>
              <Text variant="bodyStrong">{result.provider}</Text>
              <Text selectable tone="muted">{`${result.window.partial ? 'Today so far' : 'Recorded totals'} · Read at ${time(result.window.readAt)}`}</Text>
              <Text tone="muted">Totals cover accessible records for this local day and may be incomplete. Compare them with what you actually consumed or did.</Text>
              {result.message ? <Text selectable accessibilityLiveRegion="polite">{result.message}</Text> : null}
            </View>
            <View style={{ borderRadius: 24, backgroundColor: colors.raised, boxShadow: shadow.raised, paddingHorizontal: 16 }}>
              {HEALTH_FIELDS.map((field, index) => {
                const divider = { borderTopWidth: index ? 1 : 0, borderTopColor: colors.line };
                const measurement = result.measurements.find((entry) => entry.field === field);
                const issue = result.issues.find((entry) => entry.field === field);
                if (!measurement) {
                  return issue ? <View key={field} style={{ paddingVertical: 14, gap: 4, ...divider }}><Text>{healthFieldLabel(field)}</Text><Text selectable tone="muted">{issue.message}</Text></View> : null;
                }
                const existing = state.scope?.form[field];
                const replacement = existing !== null && existing !== undefined;
                const action = replacement ? 'Replace' : 'Use';
                const selected = state.selected.includes(field);
                const choice = `${action} ${healthFieldLabel(field)} with ${displayValue(field, measurement.value)}${replacement ? `, current entry ${displayValue(field, existing)}` : ''}`;
                const source = `Source: ${measurement.sources.join(', ')}`;
                const zone = state.scope?.timezone ?? result.window.timezone;
                const observation = measurement.observedAt ? `Observed ${time(measurement.observedAt, zone)} · ${zone}` : null;
                return (
                  <Pressable key={field} onPress={() => onToggle(field)} disabled={choicesDisabled} accessibilityRole="checkbox"
                    accessibilityLabel={`${choice}. ${source}.${observation ? ` ${observation}.` : ''}`} accessibilityState={{ checked: selected, disabled: choicesDisabled }}
                    accessibilityHint={replacement ? 'Explicitly choose whether to replace your existing entry.' : 'Choose whether to add this value to your check-in.'}
                    style={{ paddingVertical: 14, gap: 6, opacity: choicesDisabled ? 0.5 : 1, ...divider }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center',
                        backgroundColor: selected ? colors.ink : colors.sunken, boxShadow: selected ? undefined : shadow.inset }}>
                        {selected ? <Icon name="check" size={15} color={colors.canvas} /> : null}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text variant="bodyStrong">{`${action} ${healthFieldLabel(field)}`}</Text>
                        <Text>{displayValue(field, measurement.value)}</Text>
                      </View>
                    </View>
                    {field === 'morningWeight' ? <Text tone="muted">Morning weight uses an observation before local noon.</Text> : null}
                    {field === 'calorieIntake' ? <Text tone="muted">Food intake, not calories burned.</Text> : null}
                    {replacement ? <Text tone="muted">{`Current entry: ${displayValue(field, existing)}. Select to replace it.`}</Text> : null}
                    <Text selectable tone="muted">{source}</Text>
                    {observation ? <Text selectable tone="muted">{observation}</Text> : null}
                  </Pressable>
                );
              })}
            </View>
            {result.measurements.length ? (
              <>
                <Text tone="muted">Unselected entries stay as they are. You still need to complete and submit your check-in.</Text>
                <PillButton label={`Use ${state.selected.length} selected ${state.selected.length === 1 ? 'value' : 'values'}`} disabled={choicesDisabled || !state.selected.length} onPress={onApply} testID="health-apply" />
              </>
            ) : null}
            {result.retryable || result.issues.some((entry) => entry.kind === 'error' || entry.kind === 'denied')
              ? <PillButton variant="secondary" label="Review access and retry" disabled={choicesDisabled} onPress={onRead} /> : null}
            <View style={{ gap: 4 }}>
              <Text variant="bodyStrong">Manage access</Text>
              <Text selectable tone="muted">{`${Platform.OS === 'ios' ? 'Apple Health → your profile → Apps → Dawnage.' : Platform.OS === 'android' ? 'Health Connect → App permissions → Dawnage.' : 'Manage access in your device’s health app.'} Previously submitted check-ins are managed separately in Dawnage.`}</Text>
            </View>
          </>
        ) : null}
        {state.error ? <Text selectable accessibilityRole="alert" tone="danger">{state.error}</Text> : null}
        <TextLink label="Cancel health import" tone="muted" onPress={onClose} />
      </View>
    </DesignSheet>
  );
}

/** "Import from health app" in the v2 check-in. Mount keyed to account and date. */
export function HealthImportV2(props: HealthImportProps) {
  const { state, review } = useHealthImport(props);
  const disabled = props.disabled ?? false;
  return (
    <>
      <View style={{ alignSelf: 'flex-start' }}>
        <TextLink label="Import from health app" disabled={disabled} onPress={() => { if (review.open()) Keyboard.dismiss(); }} />
      </View>
      <HealthReviewSheetV2 state={state} onRead={() => { void review.read(); }} onClose={() => review.close()} onToggle={review.toggle} onApply={() => { review.apply(); }} />
    </>
  );
}
