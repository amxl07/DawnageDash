import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import type { ComponentType } from 'react';
import { Pressable, View, type TextInputProps } from 'react-native';

import { DesignSheet, Text } from '@/design';
import { NumberStepper, type StepperRow } from '@/design/NumberStepper';
import type { SetField } from './LoggerView';

/** Inventory §1.7 "Set editor sheet": ±2.5 kg, ±1 rep, ±5 s. Weight keeps up to two decimals (1.25 kg plates). */
export const SET_FIELD_ROWS: Record<SetField, StepperRow> = {
  weight: { label: 'Weight', unit: 'kg', step: 2.5, decimals: 2, minDecimals: 0, min: 0, max: 1000 },
  reps: { label: 'Reps', unit: 'reps', step: 1, decimals: 0, min: 0, max: 1000 },
  duration: { label: 'Time', unit: 's', step: 5, decimals: 0, min: 0, max: 86400 },
};

export type SetEditorTarget = { setId: string; field: SetField; setName: string; value: number | null; last: number | null; canRemove: boolean };

function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Text variant="bodyStrong" tone="brandInk">{label}</Text>
    </Pressable>
  );
}

/**
 * Edits one field of one set. "Use this value" commits; "Use BW" stores an empty weight (bodyweight); "Remove this
 * set" is the visible alternative to swiping a row (decision 12). Closing without "Use" changes nothing.
 */
export function SetEditorSheet({ target, onUse, onBodyweight, onRemove, onClose }: {
  target: SetEditorTarget | null;
  onUse: (value: number | null) => void;
  onBodyweight: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const row = target ? SET_FIELD_ROWS[target.field] : null;
  return (
    <DesignSheet visible={target !== null} onClose={onClose} kicker={target?.setName} title={row?.label ?? ''}>
      {target && row ? (
        <NumberStepper
          key={`${target.setId}:${target.field}`}
          row={row}
          value={target.value}
          last={target.last}
          onUse={onUse}
          Input={BottomSheetTextInput as ComponentType<TextInputProps>}
          extra={(
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16 }}>
              {target.field === 'weight' ? <Link label="Use BW" onPress={onBodyweight} /> : null}
              {target.canRemove ? <Link label="Remove this set" onPress={onRemove} /> : null}
            </View>
          )}
        />
      ) : null}
    </DesignSheet>
  );
}
