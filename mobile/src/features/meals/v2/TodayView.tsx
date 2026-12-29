import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, View } from 'react-native';

import { Skeleton, StateCard, Text } from '@/design';
import { useAuth } from '@/contexts/AuthContext';
import { useShownCoach } from '@/features/coach/coachContext';
import { useHomeDate } from '@/features/home/useHomeDate';
import { LINE } from '@/features/running/v2/parts';
import { calendarDaysEnding } from '@/lib/dates';
import { newId } from '@/lib/uuid';
import { plannedCopy, type DayPlan, type LoggedMealType } from '../../../../../shared/meal-log';
import { isDayComplete, mealsLogged, mealsOfDay } from '../day-model';
import { saveMeal } from '../mealOutbox';
import { useMealPhotos } from '../useMealPhotos';
import { inputOf, type Meals } from '../useMeals';
import { CheckInOffer } from './CheckInOffer';
import { DAYS_SHOWN, DayStrip } from './DayStrip';
import { DaySummary } from './DaySummary';
import { SECOND_TAP } from './LoggedMealCard';
import { MealCard, type MealAnswerNow } from './MealCard';
import { dayName } from './meal-words';

export type TodayViewProps = {
  /** `known` with null is a client without a plan. Until then nothing may say that there is none. */
  plan: { kind: 'loading' } | { kind: 'error'; title: string; onRetry: () => void } | { kind: 'known'; plan: DayPlan | null };
  meals: Meals;
  /** The day that was chosen; null follows today. */
  day: string | null;
  onDay: (day: string | null) => void;
  /** A meal of today that was asked for elsewhere, as by "Log" on Home: its card opens. */
  askedMeal: LoggedMealType | null;
  /** That card is there and open, to be brought into view; null when the day has no such meal. */
  onAskedCard: (card: View | null) => void;
};

/** The meals of today, or of one of the six days before it: what the plan says, and what was eaten. */
export function TodayView({ plan: read, meals, day: chosen, onDay, ...asked }: TodayViewProps) {
  const today = useHomeDate();
  const days = useMemo(() => calendarDaysEnding(today, DAYS_SHOWN), [today]);
  const day = chosen && days.includes(chosen) ? chosen : today;
  const plan = read.kind === 'known' ? read.plan : null;
  const isKnown = read.kind === 'known' && meals.state === 'ready';
  const complete = useMemo(() => new Set(isKnown ? days.filter((date) => isDayComplete(meals.logs.filter((log) => log.date === date), plan)) : []), [isKnown, days, plan, meals.logs]);

  if (read.kind === 'error') return <StateCard icon="food" title={read.title} actionLabel="Try again" onAction={read.onRetry} />;
  return (
    // A little nearer to Today · Plan than the page of the plan: they belong together.
    <View style={{ marginTop: -8 }}>
      <DayStrip today={today} day={day} complete={complete} onChoose={(date) => onDay(date === today ? null : date)} />
      {read.kind === 'loading' || meals.state === 'loading'
        ? <Loading /> : <Day date={day} today={today} plan={plan} meals={meals} {...asked} />}
    </View>
  );
}

/** As high as what comes in its place: the numbers, the heading, and the first cards. */
function Loading() {
  return (
    <View testID="meals-loading" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      <Skeleton height={139} radius="list" />
      <View style={{ height: 39 }} />
      {[159, 67, 67].map((height, index) => <Skeleton key={index} height={height} radius="list" />)}
    </View>
  );
}

type DayProps = { date: string; today: string; plan: DayPlan | null; meals: Meals } & Pick<TodayViewProps, 'askedMeal' | 'onAskedCard'>;

function Day({ date, today, plan, meals, askedMeal, onAskedCard }: DayProps) {
  const router = useRouter();
  const userId = useAuth().user?.id ?? '';
  const coach = useShownCoach().view?.name ?? null;
  const logs = meals.logs.filter((log) => log.date === date);
  const photos = useMealPhotos(logs);
  // When the meals couldn't be read, nobody knows what was logged: no day in numbers, and no meal that comes next.
  const isRead = meals.state === 'ready';
  const cards = mealsOfDay(date, plan, logs, meals.answers, today).map((card) => ({ ...card, next: card.next && isRead }));
  const { logged, of } = mealsLogged(logs, plan);

  // A logged card is shorter, so the cards below it move up. The second tap of a double one would fall on the next meal and could log it too.
  const [isMoving, setIsMoving] = useState(false);
  useEffect(() => {
    if (!isMoving) return;
    const timer = setTimeout(() => setIsMoving(false), SECOND_TAP);
    return () => clearTimeout(timer);
  }, [isMoving]);

  const askedCard = useRef<View>(null);
  useEffect(() => {
    if (!askedMeal) return;
    // A frame later it is open, and the page is long enough to bring it up.
    const frame = requestAnimationFrame(() => onAskedCard(askedCard.current));
    return () => cancelAnimationFrame(frame);
  }, [askedMeal, onAskedCard]);

  const answer = (meal: LoggedMealType, status: MealAnswerNow) => {
    setIsMoving(true);
    return saveMeal(userId, {
      id: newId(), user_id: userId, date, meal_type: meal, status, planned: plan && plannedCopy(plan, meal),
      items: null, calories: null, protein: null, carbs: null, fats: null, photo: null, note: null,   // the numbers follow from the answer
    });
  };
  return (
    <>
      {isRead ? <><DaySummary logs={logs} plan={plan} /><CheckInOffer date={date} today={today} day={cards} /></>
        : <StateCard kind="local" icon="food" title="Your logged meals couldn’t be loaded" actionLabel={meals.isTrying ? 'Trying again…' : 'Try again'} onAction={meals.refresh} />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 10, marginTop: 4, marginBottom: 9, marginHorizontal: 3 }}>
        <Text variant="section" accessibilityRole="header" style={{ fontSize: 18, lineHeight: 24 }}>{`${dayName(date, today)}’s meals`}</Text>
        {isRead && of !== null ? <Text tone="muted" style={LINE}>{`${logged} of ${of} logged`}</Text> : null}
      </View>
      <View pointerEvents={isMoving ? 'none' : 'auto'}>
        {cards.map((card) => (
          // A browser puts the reader's focus only on what can hold it.
          <View key={`${date}-${card.meal}`} testID={`meal-${card.meal}`} ref={card.meal === askedMeal ? askedCard : undefined} tabIndex={Platform.OS === 'web' ? -1 : undefined}>
            <MealCard
              day={card}
              hasPlan={plan !== null}
              photo={card.log ? photos.of(card.log) : { kind: 'none' }}
              coach={coach}
              asked={card.meal === askedMeal}
              onAnswer={(status) => answer(card.meal, status)}
              onOpen={() => router.push({ pathname: '/meal', params: { day: date, meal: card.meal } })}
              onSendAgain={() => { if (card.log) void saveMeal(userId, inputOf(card.log)).catch(() => undefined); }}
              onRetryPhoto={photos.retry}
            />
          </View>
        ))}
      </View>
    </>
  );
}
