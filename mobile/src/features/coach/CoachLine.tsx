import { useRef } from 'react';
import { Pressable, View } from 'react-native';

import { Icon, Text, useDesignTheme } from '@/design';
import { CoachAvatar } from './CoachAvatar';
import { useOpenCoach, useShownCoach } from './coachContext';

const LINE = { minHeight: 44, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 10 } as const;

/** Home's line about the coach. Without one it isn't there; with only a name it is text; with a profile it opens it. */
export function CoachLine() {
  const { colors } = useDesignTheme();
  const { view } = useShownCoach();
  const button = useRef<View>(null);
  const open = useOpenCoach(button);
  if (!view?.name) return null;
  const line = (
    <>
      <CoachAvatar size="small" />
      <Text tone="muted" style={{ flexShrink: 1, minWidth: 0 }}>{'Your coach  '}<Text variant="bodyStrong">{view.name}</Text></Text>
    </>
  );
  if (!open) return <View style={LINE}>{line}</View>;
  return (
    <Pressable ref={button} onPress={open} accessibilityRole="button" accessibilityLabel={`Your coach ${view.name}. Open their profile`} style={({ pressed }) => ({ ...LINE, opacity: pressed ? 0.7 : 1 })}>
      {line}
      <View testID="coach-line-arrow" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Icon name="arrow" size={16} color={colors.muted} /></View>
    </Pressable>
  );
}
