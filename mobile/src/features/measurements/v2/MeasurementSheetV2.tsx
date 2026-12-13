import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { format } from '@/lib/date-fns';
import { Pressable, View } from 'react-native';

import { DesignSheet, Icon, PillButton, Text, useDesignTheme } from '@/design';
import { parseLocalDate } from '@/lib/dates';
import { MEASUREMENT_FIELDS } from '@/lib/measurement-validation';
import { designRadius, designType } from '@/theme/tokens';
import type { BodyMeasurement } from '@/types/db';
import { useMeasurementEditor } from '../useMeasurementEditor';
import { fieldFont } from '@/design/fieldFont';

/** ±0.1 cm, kept within the 20–250 cm the database accepts; null when the row is empty or not a number yet. */
export function stepMeasurement(text: string, delta: number): string | null {
  const value = Number(text.trim());
  if (!text.trim() || !Number.isFinite(value)) return null;
  return String(Math.min(250, Math.max(20, Math.round((value + delta) * 10) / 10)));
}

/** Inventory §1.11 measurement sheet over `useMeasurementEditor` (Phase 5a Ruling 8): type a value, or −/+ 0.1 cm. */
export function MeasurementSheetV2({ visible, editing, previous, onSaved, onClose }: {
  visible: boolean; editing: BodyMeasurement | null; previous: BodyMeasurement | null; onSaved: (payoff: string) => void; onClose: () => void;
}) {
  const { colors, shadow } = useDesignTheme();
  const editor = useMeasurementEditor({ visible, editing, previous, onSaved, onClose });
  const day = parseLocalDate(editor.date);
  const round = (label: string, icon: 'minus' | 'plus', onPress: () => void, disabled: boolean) => (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.sunken, boxShadow: shadow.inset, opacity: disabled ? 0.4 : 1 }}>
      <Icon name={icon} size={18} />
    </Pressable>
  );
  return (
    <DesignSheet visible={visible} onClose={onClose} title={editing ? `Edit ${format(day, 'd MMM yyyy')}` : 'Add measurements'}>
      <Text tone="muted" style={{ marginTop: -4, marginBottom: 12 }}>
        {editing ? 'Entry date cannot be changed.' : `${format(day, 'EEEE, d MMMM')}${editor.comparison ? ' · Prefilled from your last entry. Review before saving.' : ''}`}
      </Text>
      {MEASUREMENT_FIELDS.map((field, index) => {
        const text = editor.draft[field.key];
        const step = (delta: number) => { const next = stepMeasurement(text, delta); if (next !== null) editor.setField(field.key, next); };
        const stuck = (delta: number) => { const next = stepMeasurement(text, delta); return next === null || Number(next) === Number(text); };
        const error = editor.errors[field.key];
        return (
          <View key={field.key} style={{ minHeight: 62, paddingVertical: 8, borderTopWidth: index ? 1 : 0, borderTopColor: colors.line }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ flex: 1 }}>
                <Text>{field.label}</Text>
                {editor.hintFor(field.key) ? <Text tone="muted">{editor.hintFor(field.key)}</Text> : null}
              </View>
              {round(`Decrease ${field.label}`, 'minus', () => step(-0.1), stuck(-0.1))}
              <View style={{ width: 80, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 }}>
                <BottomSheetTextInput value={text} onChangeText={(value) => editor.setField(field.key, value)} onBlur={() => editor.checkField(field.key)}
                  keyboardType="decimal-pad" placeholder="0.0" placeholderTextColor={colors.muted} accessibilityLabel={`${field.label} (cm)`}
                  style={fieldFont({ ...designType.bodyStrong, fontSize: 14, color: colors.ink, minWidth: 44, minHeight: 44, textAlign: 'right', borderRadius: designRadius.chip })} />
                <Text tone="muted">cm</Text>
              </View>
              {round(`Increase ${field.label}`, 'plus', () => step(0.1), stuck(0.1))}
            </View>
            {error ? <Text tone="danger" accessibilityLiveRegion="polite">{error}</Text> : null}
          </View>
        );
      })}
      {editor.saveError ? <Text tone="danger" accessibilityLiveRegion="polite" style={{ marginTop: 8 }}>{editor.saveError}</Text> : null}
      <View style={{ marginTop: 15 }}>
        <PillButton label={editor.saving ? 'Saving…' : editor.saveError ? 'Retry save' : 'Save measurements'} disabled={editor.saving} onPress={() => void editor.save()} testID="measurement-save" />
      </View>
    </DesignSheet>
  );
}
