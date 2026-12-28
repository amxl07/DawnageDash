import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Icon, pressedOnWeb, Text, useDesignTheme } from '@/design';
import { useMotion } from '@/theme';
import { designRadius } from '@/theme/tokens';

export type WeekChip = { week: number; current: boolean; done: number; planned: number };

const labelOf = ({ week, current, done, planned }: WeekChip) =>
  `Week ${week}${current ? ', this week' : ''}, ${planned ? `${done} of ${planned} ${planned === 1 ? 'run' : 'runs'} done` : 'no runs'}`;

/** One chip for each week, in a row that scrolls. The open one is always in sight. */
export function WeekChips({ weeks, open, onOpen }: { weeks: WeekChip[]; open: number; onOpen: (week: number) => void }) {
  const { colors, shadow } = useDesignTheme();
  const { reduced } = useMotion();
  const row = useRef<ScrollView>(null);
  const places = useRef(new Map<number, number>());
  const show = (week: number, animated: boolean) => {
    const x = places.current.get(week);
    if (x !== undefined) row.current?.scrollTo({ x: Math.max(0, x - 56), animated });
  };
  const showOpen = useRef(() => {});
  showOpen.current = () => show(open, !reduced);
  useEffect(() => { showOpen.current(); }, [open]);
  return (
    <ScrollView ref={row} horizontal showsHorizontalScrollIndicator={false} accessibilityLabel="Weeks of the plan" style={{ marginBottom: 12 }} contentContainerStyle={{ gap: 6, paddingVertical: 2 }}>
      {weeks.map((chip) => {
        const selected = chip.week === open;
        const color = selected ? colors.brandInk : colors.ink;
        return (
          <Pressable
            key={chip.week}
            onPress={() => onOpen(chip.week)}
            // Where it stands is known only once it is laid out; the first time it simply is in sight.
            onLayout={(event) => { places.current.set(chip.week, event.nativeEvent.layout.x); if (selected) show(chip.week, false); }}
            accessibilityRole="button"
            accessibilityLabel={labelOf(chip)}
            accessibilityState={{ selected }}
            {...pressedOnWeb(selected)}
            style={({ pressed }) => ({ minWidth: 48, minHeight: 44, borderRadius: designRadius.pill, borderWidth: 1, borderColor: selected ? colors.brandInk : 'transparent', backgroundColor: selected ? colors.soft : colors.sunken, boxShadow: selected ? undefined : shadow.inset, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 9, opacity: pressed ? 0.7 : 1 })}
          >
            {chip.planned && chip.done === chip.planned ? <View testID="week-done"><Icon name="check" size={13} color={color} /></View> : null}
            <Text variant="button" style={{ color }}>{`W${chip.week}`}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
