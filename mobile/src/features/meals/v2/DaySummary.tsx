import { View, useWindowDimensions } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Icon, ProgressTrack, Surface, Text, useDesignTheme } from '@/design';
import { LINE } from '@/features/running/v2/parts';
import type { DayPlan, MealLog } from '../../../../../shared/meal-log';
import { dayWords, type AmountWords } from './meal-words';

const COACH_SEES = 'Your coach sees your meals.';

/** The day in numbers, the same as on the coach's page: the meals on plan, and what was eaten beside the day's targets. */
export function DaySummary({ logs, plan }: { logs: MealLog[]; plan: DayPlan | null }) {
  const { colors } = useDesignTheme();
  const large = useWindowDimensions().fontScale >= 1.3;
  const { onPlan, logged, calories, protein, notes } = dayWords(logs, plan);
  const amounts = [calories, protein].filter((amount) => amount !== null);
  const spoken = [onPlan ? `${onPlan.count} on plan` : logged, ...amounts.map(({ value, rest }) => `${value} ${rest}`), ...notes].map((each) => `${each}.`);
  return (
    <Surface testID="day-summary" variant="raised" radius="list" accessible role="group" accessibilityLabel={[...spoken, COACH_SEES].join(' ')} style={{ paddingVertical: 12, paddingHorizontal: 14, marginBottom: 14 }}>
      <View style={{ flexDirection: large ? 'column' : 'row', alignItems: large ? 'stretch' : 'center', gap: large ? 12 : 16 }}>
        {onPlan && large ? (
          // The words are too large to stand in the ring.
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Ring share={onPlan.share} size={44} />
            <Text variant="button" style={{ ...LINE, flexShrink: 1 }}>{`${onPlan.count} on plan`}</Text>
          </View>
        ) : null}
        {onPlan && !large ? (
          <View style={{ width: 72, height: 72, alignItems: 'center', justifyContent: 'center' }}>
            <Ring share={onPlan.share} size={72} />
            <Text variant="button" maxFontSizeMultiplier={1.15} style={{ fontSize: 15 }}>{onPlan.count}</Text>
            <Text tone="muted" maxFontSizeMultiplier={1.15} style={{ fontSize: 11, lineHeight: 14 }}>On plan</Text>
          </View>
        ) : null}
        <View style={{ flex: large ? undefined : 1, gap: logged ? 4 : 10 }}>
          {logged ? <Text variant="button" style={LINE}>{logged}</Text> : null}
          {/* Without a target there is no bar: then both stand in one line. */}
          {amounts.length ? (
            <View style={amounts.some(({ share }) => share !== null) ? { gap: 10 } : { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 4 }}>
              {amounts.map((amount) => <Amount key={amount.rest} amount={amount} />)}
            </View>
          ) : null}
          {notes.map((note) => <Text key={note} tone="muted" style={LINE}>{note}</Text>)}
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: colors.line, marginTop: 12, paddingTop: 10 }}>
        <Icon name="eye" size={16} color={colors.muted} />
        <Text tone="muted" style={{ ...LINE, flexShrink: 1 }}>{COACH_SEES}</Text>
      </View>
    </Surface>
  );
}

/** One calm colour, also above the target: a full bar is neither a success nor a warning. */
function Amount({ amount: { value, rest, share } }: { amount: AmountWords }) {
  return (
    <View style={{ gap: 5 }}>
      <Text tone="muted" style={LINE}><Text variant="button" style={LINE}>{value}</Text>{` ${rest}`}</Text>
      {share === null ? null : (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden><ProgressTrack value={share} accessibilityLabel={`${value} ${rest}`} /></View>
      )}
    </View>
  );
}

/** How many of the day's meals are on plan, from the top round. Its number stands in it or beside it. */
function Ring({ share, size }: { share: number; size: number }) {
  const { colors } = useDesignTheme();
  const stroke = size > 60 ? 6 : 5;
  const radius = (size - stroke) / 2;
  const round = 2 * Math.PI * radius;
  const circle = { cx: size / 2, cy: size / 2, r: radius, strokeWidth: stroke, fill: 'none' };
  return (
    <View testID="on-plan-ring" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden style={size > 60 ? { position: 'absolute' } : undefined}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle {...circle} stroke={colors.sunken} />
        {share > 0 ? <Circle {...circle} stroke={colors.success} strokeLinecap="round" strokeDasharray={`${share * round} ${round}`} /> : null}
      </Svg>
    </View>
  );
}
