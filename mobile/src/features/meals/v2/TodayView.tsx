import { useRouter } from 'expo-router';
import { useIsFocused, useNavigationState, useRoute } from 'expo-router/react-navigation';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, View } from 'react-native';

import { Skeleton, StateCard, Text } from '@/design';
import { useAuth } from '@/contexts/AuthContext';
import { useShownCoach } from '@/features/coach/coachContext';
import { useHomeDate } from '@/features/home/useHomeDate';
import { LINE } from '@/features/running/v2/parts';
import { announce } from '@/lib/announce';
import { calendarDaysEnding } from '@/lib/dates';
import { newId } from '@/lib/uuid';
import { plannedCopy, type DayPlan, type LoggedMealType } from '../../../../../shared/meal-log';
import { isDayComplete, mealsLogged, mealsOfDay } from '../day-model';
import { saveMeal, subscribeMealDelivery } from '../mealOutbox';
import type { DayPlanRead } from '../useDayPlan';
import { useMealPhotos } from '../useMealPhotos';
import { inputOf, type Meals } from '../useMeals';
import { CheckInOffer } from './CheckInOffer';
import { DAYS_SHOWN, DayStrip } from './DayStrip';
import { DaySummary } from './DaySummary';
import { SECOND_TAP } from './LoggedMealCard';
import { MealCard, type MealAnswerNow } from './MealCard';
import { dayName } from './meal-words';

export type TodayViewProps = {
  plan: DayPlanRead;
  meals: Meals;
  /** The day that was chosen; null follows today. */
  day: string | null;
  onDay: (day: string | null) => void;
  /** A meal of today that was asked for elsewhere, as by "Log" on Home: its card opens. */
  askedMeal: LoggedMealType | null;
  /** That card is there and open, to be brought into view; null when the day has no such meal. */
  onAskedCard: (card: View | null) => void;
  /** The question about the check-in came up below a card, to be brought into view. */
  onQuestion: (question: View) => void;
  /** That question isn't at the top any more, so all the cards came up by its height. */
  onCardsUp: (height: number) => void;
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

/**
 * The meal that the client logged, changed or took back last, by a tap on its card or on its page. Below its card is where they look, so
 * the question about the check-in is there. null once another day is chosen, or Nutrition is opened anew: another tab was chosen before.
 */
function useJustSaid(userId: string, date: string): { date: string; meal: LoggedMealType } | null {
  const [said, setSaid] = useState<{ date: string; meal: LoggedMealType } | null>(null);
  useEffect(() => subscribeMealDelivery((event) => {
    if (event.status === 'queued' && event.said && event.userId === userId) setSaid({ date: event.meal.date, meal: event.meal.meal_type });
  }), [userId]);
  const { key } = useRoute();
  const isChosen = useNavigationState(({ routes, index }) => routes[index].key === key);
  if (!said || (isChosen && said.date === date)) return said;
  setSaid(null);
  return null;
}

type DayProps = { date: string; today: string; plan: DayPlan | null; meals: Meals } & Pick<TodayViewProps, 'askedMeal' | 'onAskedCard' | 'onQuestion' | 'onCardsUp'>;

function Day({ date, today, plan, meals, askedMeal, onAskedCard, onQuestion, onCardsUp }: DayProps) {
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
  // The same goes for the question, when it comes and when it goes. Each move is a new object, and begins the moment anew.
  const [move, setMove] = useState<object | null>(null);
  const hasMoved = useCallback(() => setMove({}), []);
  useEffect(() => {
    if (!move) return;
    const timer = setTimeout(() => setMove(null), SECOND_TAP);
    return () => clearTimeout(timer);
  }, [move]);

  const askedCard = useRef<View>(null);
  useEffect(() => {
    if (!askedMeal) return;
    // A frame later it is open, and the page is long enough to bring it up.
    const frame = requestAnimationFrame(() => onAskedCard(askedCard.current));
    return () => cancelAnimationFrame(frame);
  }, [askedMeal, onAskedCard]);

  const justSaid = useJustSaid(userId, date);
  // One that has left the plan and was taken back has no card any more.
  const above = cards.some(({ meal }) => meal === justSaid?.meal) ? justSaid : null;
  // It may change while the page of a meal covers this one. In a browser this one has no size then, not even a width, and can't be scrolled.
  const isFocused = useIsFocused();
  const heightAtTop = useRef(0);
  useLayoutEffect(() => {
    if (!isFocused || !above || !heightAtTop.current) return;
    onCardsUp(heightAtTop.current);
    heightAtTop.current = 0;
  }, [isFocused, above, onCardsUp]);

  // While the check-ins are read anew it is gone for a moment. So what was shown and read out before isn't shown and read out once more.
  const shownFor = useRef<typeof above>(null);
  const readOut = useRef('');
  const onShown = useCallback((question: View, text: string) => {
    if (shownFor.current !== above) { hasMoved(); onQuestion(question); }
    if (readOut.current !== text) announce(text);
    shownFor.current = above;
    readOut.current = text;
  }, [above, hasMoved, onQuestion]);

  const answer = (meal: LoggedMealType, status: MealAnswerNow) => {
    hasMoved();
    // Without `seen`, because this card shows no meal. If there is one all the same, and it says more than this answer, it stays.
    return saveMeal(userId, {
      id: newId(), user_id: userId, date, meal_type: meal, status, planned: plan && plannedCopy(plan, meal),
      items: null, calories: null, protein: null, carbs: null, fats: null, photo: null, note: null,   // the numbers follow from the answer
    });
  };
  return (
    <>
      {isRead ? <DaySummary logs={logs} plan={plan} />
        : <StateCard kind="local" icon="food" title="Your logged meals couldn’t be loaded" actionLabel={meals.isTrying ? 'Trying again…' : 'Try again'} onAction={meals.refresh} />}
      {isRead && !above ? (
        <View testID="question-at-the-top" pointerEvents={move ? 'none' : 'auto'} onLayout={({ nativeEvent: { layout } }) => { if (layout.width) heightAtTop.current = layout.height; }}>
          <CheckInOffer date={date} today={today} day={cards} onMoved={hasMoved} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 10, marginTop: 4, marginBottom: 9, marginHorizontal: 3 }}>
        <Text variant="section" accessibilityRole="header" style={{ fontSize: 18, lineHeight: 24 }}>{`${dayName(date, today)}’s meals`}</Text>
        {isRead && of !== null ? <Text tone="muted" style={LINE}>{`${logged} of ${of} logged`}</Text> : null}
      </View>
      <View pointerEvents={move ? 'none' : 'auto'}>
        {cards.map((card) => (
          <Fragment key={`${date}-${card.meal}`}>
            {/* A browser puts the reader's focus only on what can hold it. */}
            <View testID={`meal-${card.meal}`} ref={card.meal === askedMeal ? askedCard : undefined} tabIndex={Platform.OS === 'web' ? -1 : undefined}>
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
            {isRead && card.meal === above?.meal ? <CheckInOffer date={date} today={today} day={cards} onMoved={hasMoved} onShown={isFocused ? onShown : undefined} /> : null}
          </Fragment>
        ))}
      </View>
    </>
  );
}
