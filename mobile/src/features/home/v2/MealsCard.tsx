import { View } from 'react-native';

import { Icon, Surface, Text, useDesignTheme } from '@/design';
import { isDayComplete, mealsLogged, mealsOfDay } from '@/features/meals/day-model';
import type { ShownMeal } from '@/features/meals/useMeals';
import { mealName, planLines, standingWords } from '@/features/meals/v2/meal-words';
import { LINE, RunButton } from '@/features/running/v2/parts';
import { dayFacts, type DayPlan, type LoggedMealType } from '../../../../../shared/meal-log';

type MealDot = { name: string; standing: string; look: 'on-plan' | 'logged' | 'open' };
export type HomeMeals = {
  /** "3 of 5 meals logged · 2 on plan" */
  line: string;
  dots: MealDot[];
  next: { meal: LoggedMealType; line: string | undefined } | null;
};

const dotOf = (meal: LoggedMealType, log: ShownMeal | null): MealDot => {
  const standing = log && standingWords(log);
  return { name: mealName(meal), standing: standing?.label ?? (log ? 'Logged' : 'Not logged'), look: !log ? 'open' : standing?.tone === 'success' ? 'on-plan' : 'logged' };
};

/** Today's meals for Home, counted as Nutrition counts them. Once all are logged, only the line stays. */
export function homeMeals(today: string, plan: DayPlan, allLogs: ShownMeal[]): HomeMeals {
  const logs = allLogs.filter((log) => log.date === today);
  const { logged, of } = mealsLogged(logs, plan);
  const line = `${logged} of ${of} meals logged · ${dayFacts(logs).onPlan} on plan`;
  if (isDayComplete(logs, plan)) return { line, dots: [], next: null };
  const day = mealsOfDay(today, plan, logs, new Map(), today).filter(({ meal }) => meal !== 'Extra');
  const next = day.find((each) => each.next);
  return {
    line,
    // On the day the coach gives the plan more or fewer meals, the line can still count by the one before. The dots don't say something else.
    dots: day.length === of ? day.map(({ meal, log }) => dotOf(meal, log)) : [],
    next: next ? { meal: next.meal, line: planLines(next.plan)[0] } : null,
  };
}

/** The client's meals of today, and a way to log the next one. */
export function MealsCard({ line, dots, next, onLog }: HomeMeals & { onLog: (meal: LoggedMealType) => void }) {
  const { colors } = useDesignTheme();
  return (
    <Surface testID="home-meals" variant="raised" radius="list" style={{ paddingVertical: 16, paddingHorizontal: 16, marginBottom: 12, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Surface variant="sunken" radius="pill" style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}><Icon name="food" size={20} /></Surface>
        <View style={{ flex: 1 }}>
          <Text variant="section" accessibilityRole="header" style={{ fontSize: 18, lineHeight: 24 }}>Meals</Text>
          <Text tone="muted" style={LINE}>{line}</Text>
        </View>
      </View>
      {dots.length ? (
        <View accessible accessibilityRole="image" accessibilityLabel={dots.map(({ name, standing }) => `${name}: ${standing}.`).join(' ')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {dots.map(({ name, look }) => {
            const color = look === 'on-plan' ? colors.success : colors.muted;
            return <View key={name} testID="meal-dot" style={{ width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: color, backgroundColor: look === 'open' ? 'transparent' : color }} />;
          })}
        </View>
      ) : null}
      {next ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12 }}>
          <Text numberOfLines={2} style={{ ...LINE, flex: 1 }}>
            <Text variant="button" style={LINE}>{mealName(next.meal)}</Text>{next.line ? ` · ${next.line}` : ''}
          </Text>
          <RunButton large label="Log" about={mealName(next.meal)} onPress={() => onLog(next.meal)} />
        </View>
      ) : null}
    </Surface>
  );
}
