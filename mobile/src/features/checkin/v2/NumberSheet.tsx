import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import type { ComponentType } from 'react';
import type { TextInputProps } from 'react-native';

import { DesignSheet } from '@/design';
import { NumberStepper } from '@/design/NumberStepper';
import type { NumberRow } from './checkin-questions';

/** The stepper in the v2 sheet (decision 14): drag down, tap outside or Close dismisses without saving. */
export function NumberSheet({ row, value, last, onUse, onClose }: {
  row: NumberRow | null; value: number | null; last: number | null; onUse: (value: number | null) => void; onClose: () => void;
}) {
  return (
    <DesignSheet visible={row !== null} onClose={onClose} kicker="Your numbers" title={row?.label ?? ''}>
      {row ? <NumberStepper key={row.id} row={row} value={value} last={last} onUse={onUse} Input={BottomSheetTextInput as ComponentType<TextInputProps>} /> : null}
    </DesignSheet>
  );
}
