import { Pressable, View, useWindowDimensions } from 'react-native';

import { Icon, Text, useDesignTheme, type IconName } from '@/design';
import { designRadius } from '@/theme/tokens';
import { SIDE } from './LoggedMealCard';

/** Three alike: none of them is the better answer. */
export function Answers({ about, answers }: { about: string; answers: { label: string; icon: IconName; onPress: () => void }[] }) {
  const { colors, shadow } = useDesignTheme();
  const large = useWindowDimensions().fontScale >= 1.3;
  return (
    <View testID="meal-answers" style={{ flexDirection: large ? 'column' : 'row', gap: 5, paddingHorizontal: SIDE, paddingBottom: SIDE }}>
      {answers.map(({ label, icon, onPress }) => (
        <Pressable
          key={label}
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`${label}, ${about}`}
          style={({ pressed }) => ({
            flex: large ? undefined : 1, minHeight: large ? 48 : 58, borderRadius: designRadius.chip, backgroundColor: colors.sunken, boxShadow: shadow.inset, opacity: pressed ? 0.6 : 1,
            flexDirection: large ? 'row' : 'column', alignItems: 'center', gap: large ? 10 : 4, paddingVertical: 9, paddingHorizontal: large ? 14 : 2,   // so that "Something else" is one line on a phone of 390
          })}
        >
          <Icon name={icon} size={17} color={colors.ink} />
          <Text variant="bodyStrong" style={{ textAlign: large ? 'left' : 'center', flexShrink: 1 }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
