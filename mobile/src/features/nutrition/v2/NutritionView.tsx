import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { Icon, PageHeading, SectionTitle, Segmented, Skeleton, StateCard, Surface, Text, useDesignTheme } from '@/design';
import { CoachAvatar } from '@/features/coach/CoachAvatar';
import type { Meal } from '@/hooks/usePlans';
import type { Supplement } from '@/lib/supplements';
import { useMotion } from '@/theme';
import { designMotion, designRadius } from '@/theme/tokens';
import { formatAmount, isListedAmount, mealLines, summarizeMeals, type NutrientTotal } from '../nutrition-model';

export type NutritionPage = 'today' | 'plan';
const PAGES: { value: NutritionPage; label: string }[] = [{ value: 'today', label: 'Today' }, { value: 'plan', label: 'Plan' }];

export type NutritionViewProps = {
  /** `${weekday}’S PLAN`, uppercase, local date; on Today its own. */
  kicker: string;
  /** Today beside the plan. Without it the page is the plan alone. */
  pages?: { shown: NutritionPage; onShow: (page: NutritionPage) => void; today: ReactNode };
  state: { kind: 'loading' } | { kind: 'empty' } | { kind: 'error'; title: string; onRetry: () => void }
    | { kind: 'ready'; calories: number | null; dietType: string; meals: Meal[] };
  /** Data is showing but its refresh failed. */
  refreshError: { title: string; onRetry: () => void } | null;
  supplements: { kind: 'none' } | { kind: 'ready'; items: Supplement[] } | { kind: 'invalid'; onRetry: () => void };
  coachNote: string | null;
};

export function NutritionView({ kicker, pages, ...plan }: NutritionViewProps) {
  return (
    <View>
      <PageHeading kicker={kicker} title="Nutrition" />
      {pages ? <Segmented label="Nutrition view" value={pages.shown} options={PAGES} onChange={pages.onShow} /> : null}
      {pages?.shown === 'today' ? pages.today : <PlanPage {...plan} />}
    </View>
  );
}

/** The prototype's Nutrition tab (inventory §1.8), on the meal plan the coach prescribed. */
function PlanPage({ state, refreshError, supplements, coachNote }: Omit<NutritionViewProps, 'kicker' | 'pages'>) {
  return (
    <>
      {refreshError ? <StateCard icon="food" title={refreshError.title} actionLabel="Try again" onAction={refreshError.onRetry} /> : null}
      {state.kind === 'loading' ? <><Skeleton height={160} /><Skeleton height={118} /><Skeleton height={118} /><Skeleton height={118} /></>
        : state.kind === 'error' ? <StateCard icon="food" title={state.title} actionLabel="Try again" onAction={state.onRetry} />
          : state.kind === 'empty' ? <StateCard icon="food" title="No meal plan yet" message="Your meals will appear here when assigned." />
            : <Plan calories={state.calories} dietType={state.dietType} meals={state.meals} />}
      {supplements.kind === 'invalid' ? <StateCard kind="local" icon="list" title="Supplements couldn’t be read" actionLabel="Try again" onAction={supplements.onRetry} /> : null}
      {supplements.kind === 'ready' && supplements.items.length ? <Supplements items={supplements.items} /> : null}
      {coachNote ? (
        <>
          <SectionTitle title="Coach notes" />
          <Surface variant="raised" style={{ padding: 18, flexDirection: 'row', gap: 13, alignItems: 'flex-start' }}>
            <CoachAvatar size="small" opens />
            <Text style={{ flex: 1 }}>{coachNote}</Text>
          </Surface>
        </>
      ) : null}
    </>
  );
}

function Plan({ calories, dietType, meals }: { calories: number | null; dietType: string; meals: Meal[] }) {
  const summary = summarizeMeals(meals, calories ?? Number.NaN);
  return (
    <>
      <Hero calories={calories} dietType={dietType} summary={summary} />
      <SectionTitle title="Your meals" />
      {meals.length ? meals.map((meal) => <MealCard key={meal.meal_type} meal={meal} />) : <Text tone="muted">No meal details listed yet.</Text>}
      {meals.length ? <DailyTotal meals={meals} summary={summary} /> : null}
    </>
  );
}

function Hero({ calories, dietType, summary }: { calories: number | null; dietType: string; summary: ReturnType<typeof summarizeMeals> }) {
  const { colors } = useDesignTheme();
  const listed = isListedAmount(calories);
  const kcal = listed ? formatAmount(calories) : '—';
  return (
    <Surface variant="raised" accessible accessibilityLabel={`Daily target, ${listed ? `${kcal} kcal` : 'not listed'}, ${dietType}`} style={{ padding: 20, flexDirection: 'row', gap: 20, alignItems: 'center' }}>
      {/* A whole ring: it shows a target, not progress (ruling 2). */}
      <View testID="calorie-ring" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 94, height: 94, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={94} height={94} style={{ position: 'absolute' }}>
          <Circle cx={47} cy={47} r={42} stroke={colors.brand} strokeWidth={10} fill="none" />
        </Svg>
        <Text variant="button">{kcal}</Text>
        <Text tone="muted">kcal</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="label" tone="muted">Daily target</Text>
        <Text variant="section">{dietType}</Text>
        <View style={{ flexDirection: 'row', gap: 5, marginTop: 12 }}>
          <MacroTile name="Protein" total={summary.protein} />
          <MacroTile name="Carbs" total={summary.carbs} />
          <MacroTile name="Fats" total={summary.fats} />
        </View>
      </View>
    </Surface>
  );
}

function MacroTile({ name, total }: { name: string; total: NutrientTotal }) {
  const { colors } = useDesignTheme();
  return (
    <View accessibilityLabel={total.complete ? `${name} ${total.total} grams` : `${name} not listed`} style={{ flex: 1, borderRadius: 13, backgroundColor: colors.sunken, paddingVertical: 8, paddingHorizontal: 5, alignItems: 'center' }}>
      <Text variant="bodyStrong">{total.complete ? `${formatAmount(total.total)} g` : '—'}</Text>
      <Text tone="muted">{name}</Text>
    </View>
  );
}

function MealCard({ meal }: { meal: Meal }) {
  const { colors } = useDesignTheme();
  const { reduced } = useMotion();
  const [expanded, setExpanded] = useState(false);
  const { first, rest } = mealLines(meal.description);
  const kcal = isListedAmount(meal.calories) ? formatAmount(meal.calories) : null;
  const expandable = rest.length > 0;
  const body = (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="label" tone="muted">{meal.meal_type}</Text>
          <Text variant="input" tone={first ? 'ink' : 'muted'} style={{ marginTop: 4 }}>{first ?? 'No meal description listed.'}</Text>
        </View>
        <Text><Text variant="button">{kcal ?? '—'}</Text><Text tone="muted"> kcal</Text></Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 14, flexWrap: 'wrap' }}>
        {([['P', meal.protein], ['C', meal.carbs], ['F', meal.fats]] as const).map(([letter, value]) => (
          <View key={letter} style={{ borderRadius: designRadius.pill, backgroundColor: colors.sunken, paddingVertical: 7, paddingHorizontal: 10 }}>
            <Text tone="muted">{letter} <Text variant="bodyStrong">{isListedAmount(value) ? `${value}g` : '—'}</Text></Text>
          </View>
        ))}
        {expandable ? (
          <Animated.View style={[{ marginLeft: 'auto', transform: [{ rotate: expanded ? '90deg' : '0deg' }] }, reduced ? null : { transitionProperty: 'transform', transitionDuration: designMotion.duration.rise, transitionTimingFunction: designMotion.easing }]}>
            <Icon name="arrow" size={17} color={colors.ink} />
          </Animated.View>
        ) : null}
      </View>
    </>
  );
  return (
    <Surface variant="raised" style={{ marginBottom: 12, overflow: 'hidden' }}>
      {expandable ? (
        <Pressable
          onPress={() => setExpanded((open) => !open)}
          accessibilityRole="button"
          accessibilityLabel={`${meal.meal_type}, ${kcal ? `${kcal} kcal` : 'calories not listed'}`}
          accessibilityHint={expanded ? 'Hide this meal’s items' : 'Show this meal’s items'}
          accessibilityState={{ expanded }}
          style={({ pressed }) => ({ minHeight: 118, padding: 18, opacity: pressed ? 0.8 : 1 })}
        >
          {body}
        </Pressable>
      ) : <View style={{ minHeight: 118, padding: 18 }}>{body}</View>}
      {expanded ? (
        <View style={{ borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 6, paddingHorizontal: 18, paddingBottom: 12 }}>
          {rest.map((line, index) => <View key={`${index}-${line}`} style={{ minHeight: 44, justifyContent: 'center' }}><Text>{line}</Text></View>)}
        </View>
      ) : null}
    </Surface>
  );
}

function DailyTotal({ meals, summary }: { meals: Meal[]; summary: ReturnType<typeof summarizeMeals> }) {
  const totalLine = summary.missingCalories
    ? `Calories missing for ${summary.missingCalories} of ${meals.length} meal${meals.length === 1 ? '' : 's'}`
    : `${formatAmount(summary.calories.total)} kcal${summary.protein.complete ? ` · ${formatAmount(summary.protein.total)} g protein` : ''}`;
  const gap = summary.difference ? `${formatAmount(Math.abs(summary.difference))} kcal ${summary.difference < 0 ? 'below' : 'above'} daily target` : null;
  return (
    <View style={{ paddingVertical: 19, paddingHorizontal: 2, gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <Text tone="muted">Daily total</Text>
        <Text variant="bodyStrong">{totalLine}</Text>
      </View>
      {gap ? <Text tone="muted">{gap}</Text> : null}
    </View>
  );
}

function Supplements({ items }: { items: Supplement[] }) {
  const { colors } = useDesignTheme();
  return (
    <>
      <SectionTitle title="Supplements" />
      <Surface variant="raised" style={{ paddingVertical: 4, paddingHorizontal: 18 }}>
        {items.map((item, index) => (
          <View key={item.id ?? index} style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: index ? 1 : 0, borderTopColor: colors.line }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="list">{item.name}</Text>
              {item.timing ? <Text tone="muted">{item.timing}</Text> : null}
            </View>
            <Text variant="bodyStrong">{item.serving}</Text>
          </View>
        ))}
      </Surface>
    </>
  );
}
