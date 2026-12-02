import { useRef } from 'react';
import { Keyboard, Pressable, View } from 'react-native';
import { Text } from '@/components/ui';
import { HIT_SLOP_MIN, radius, spacing, useTheme } from '@/theme';
import { HealthReviewSheet } from './health-review-sheet';
import { useHealthImport, type HealthImportProps } from './useHealthImport';

/** Mount keyed to account/date. This review does not persist or submit native data. */
export function HealthImport({ editor, accountId, beforeOpen, onApplied, disabled = false }: HealthImportProps) {
  const { colors } = useTheme();
  const { state, review } = useHealthImport({ editor, accountId, beforeOpen, onApplied, disabled });
  const triggerRef = useRef<View>(null);
  return <>
    <Pressable ref={triggerRef} accessibilityRole="button" accessibilityLabel="Import from health app" accessibilityHint="Review weight, steps and food intake before choosing values for this check-in." accessibilityState={{ disabled }} disabled={disabled} onPress={disabled ? undefined : () => { if (review.open()) Keyboard.dismiss(); }} style={({ pressed }) => ({ minWidth: HIT_SLOP_MIN, minHeight: HIT_SLOP_MIN, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, borderRadius: radius.md, backgroundColor: pressed && !disabled ? colors.pressed : 'transparent' })}>
      <Text variant="bodySm" style={{ color: disabled ? colors.mutedForeground : colors.foreground }}>Import from health app</Text>
    </Pressable>
    <HealthReviewSheet state={state} onRead={() => { void review.read(); }} onClose={() => review.close()} onToggle={review.toggle} onApply={() => { review.apply(); }} returnFocusRef={triggerRef} />
  </>;
}
