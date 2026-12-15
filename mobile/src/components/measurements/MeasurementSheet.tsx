import { format } from '@/lib/date-fns';
import { useRef } from 'react';
import { TextInput, View } from 'react-native';

import { Button, Input, Sheet, SheetScrollView, StatusPill, Text } from '@/components/ui';
import { useMeasurementEditor } from '@/features/measurements/useMeasurementEditor';
import { parseLocalDate } from '@/lib/dates';
import { MEASUREMENT_FIELDS } from '@/lib/measurement-validation';
import type { BodyMeasurement } from '@/types/db';
import { spacing } from '@/theme';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Row being edited; null = new entry for today. */
  editing: BodyMeasurement | null;
  /** Most recent entry, used to prefill so the user edits deltas. */
  previous: BodyMeasurement | null;
  onSaved: (payoff: string) => void;
};

export function MeasurementSheet({ visible, onClose, editing, previous, onSaved }: Props) {
  const { date, draft, errors, saveError, saving, comparison, hintFor, setField, checkField, save } = useMeasurementEditor({ visible, editing, previous, onSaved, onClose });
  const refs = useRef<Record<string, TextInput | null>>({});

  return (
    <Sheet role="editor"
      visible={visible}
      onClose={onClose}
      title={editing ? `Edit ${format(parseLocalDate(date), 'd MMM yyyy')}` : 'Add measurements'}
    >
      <View style={{ flex: 1 }}>
        <SheetScrollView
          contentContainerStyle={{ padding: spacing.base, gap: spacing.base }}
          keyboardShouldPersistTaps="handled"
        >
          <Text variant="bodySm" tone="muted">
            {editing
              ? 'Entry date cannot be changed.'
              : `${format(parseLocalDate(date), 'd MMM yyyy')}${comparison ? ' · Prefilled from your last entry. Review before saving.' : ''}`}
          </Text>

          {MEASUREMENT_FIELDS.map((f, i) => (
            <Input
              key={f.key}
              ref={(r) => {
                refs.current[f.key] = r;
              }}
              label={`${f.label} (cm)`}
              hint={hintFor(f.key)}
              error={errors[f.key]}
              value={draft[f.key]}
              onChangeText={(text) => setField(f.key, text)}
              onBlur={() => checkField(f.key)}
              keyboardType="decimal-pad"
              returnKeyType={i === MEASUREMENT_FIELDS.length - 1 ? 'done' : 'next'}
              onSubmitEditing={() => {
                const nextField = MEASUREMENT_FIELDS[i + 1];
                if (nextField) refs.current[nextField.key]?.focus();
                else void save();
              }}
              placeholder="0.0"
            />
          ))}

          {saveError ? (
            <Text variant="bodySm" tone="primary" accessibilityLiveRegion="polite">
              {saveError}
            </Text>
          ) : null}
        </SheetScrollView>

        <View style={{ padding: spacing.base, gap: spacing.sm }}>
          {saving || saveError ? (
            <StatusPill
              status={saving ? 'saving' : 'error'}
              label={saveError ? 'Measurement not saved' : 'Saving measurement…'}
            />
          ) : null}
          <Button
            label={saveError ? 'Retry save' : 'Save'}
            onPress={save}
            loading={saving}
          />
        </View>
      </View>
    </Sheet>
  );
}
