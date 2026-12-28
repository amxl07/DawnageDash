import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Icon, Surface, Text, useDesignTheme } from '@/design';
import { designRadius } from '@/theme/tokens';

const LINE = { fontSize: 14, lineHeight: 20 } as const;

/** A number or an ID that somebody may want elsewhere, with a button that copies it and says so. */
export function CopyValue({ label, value, action }: { label: string; value: string; action: string }) {
  const { colors } = useDesignTheme();
  const [said, setSaid] = useState<string | null>(null);
  const copy = async () => {
    const copied = await Clipboard.setStringAsync(value).catch(() => false);
    setSaid(copied ? 'Copied' : 'Press and hold it to copy');
  };
  return (
    <Surface variant="raised" radius="input" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingLeft: 14, paddingRight: 8 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text tone="muted" style={LINE}>{label}</Text>
        <Text selectable variant="button" style={{ fontSize: 16, lineHeight: 22 }}>{value}</Text>
        <Text tone="muted" accessibilityLiveRegion="polite" style={[LINE, said ? null : { height: 0 }]}>{said ?? ''}</Text>
      </View>
      <Pressable onPress={() => void copy()} accessibilityRole="button" accessibilityLabel={action}
        style={({ pressed }) => ({ width: 44, height: 44, borderRadius: designRadius.pill, backgroundColor: colors.sunken, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
        <Icon name="copy" size={20} />
      </Pressable>
    </Surface>
  );
}
