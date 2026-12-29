import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { useLayoutEffect, useRef, type ComponentRef } from 'react';
import { Platform, TextInput, useWindowDimensions } from 'react-native';

import { useDesignTheme } from '@/design';
import { fieldFont } from '@/design/fieldFont';
import { designRadius, designType } from '@/theme/tokens';
import { changedWithin, limitWhenFull, NOTE_MAX } from '../meal-form';

/** What the client writes to the coach about a meal. In a sheet it has to be the sheet's own field, or the keyboard covers it. */
export function NoteField({ label, value, onChange, inSheet = false }: { label: string; value: string; onChange: (value: string) => void; inSheet?: boolean }) {
  const { colors, shadow } = useDesignTheme();
  const { width } = useWindowDimensions();
  const Field = inSheet ? BottomSheetTextInput : TextInput;
  const field = useRef<ComponentRef<typeof BottomSheetTextInput> & ComponentRef<typeof TextInput>>(null);
  // A phone's field grows with what is in it. A browser's stays as high as it is, and large text needs more.
  useLayoutEffect(() => {
    const node = field.current as unknown as { style: { height: string }; scrollHeight: number } | null;
    if (Platform.OS !== 'web' || !node) return;
    node.style.height = 'auto';
    node.style.height = `${node.scrollHeight}px`;
  }, [value, width]);
  return (
    <Field ref={field} value={value} onChangeText={(text) => onChange(changedWithin(NOTE_MAX, value, text))} maxLength={limitWhenFull(NOTE_MAX, value)} accessibilityLabel={label} multiline textAlignVertical="top" maxFontSizeMultiplier={1.6}
      style={fieldFont([designType.input, { minHeight: 84, borderRadius: designRadius.input, backgroundColor: colors.sunken, boxShadow: shadow.inset, paddingVertical: 14, paddingHorizontal: 15, fontSize: 15, lineHeight: 21, color: colors.ink }])} />
  );
}
