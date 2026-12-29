import { useQueryClient } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { useNavigation, usePreventRemove } from 'expo-router/react-navigation';
import { useEffect, useRef, useState } from 'react';
import { Alert, type ScrollView, type View } from 'react-native';

import { DesignScreen, StateCard, Text } from '@/design';
import { useAuth } from '@/contexts/AuthContext';
import { useShownCoach } from '@/features/coach/coachContext';
import { LINE } from '@/features/running/v2/parts';
import { useRefreshWhileSeen } from '@/hooks/useRefreshWhileSeen';
import { focusHeader } from '@/lib/focusHeader';
import * as Haptics from '@/lib/haptics';
import { plannedCopy, type Amounts, type DayPlan, type EatenFood } from '../../../../../shared/meal-log';
import { saidIn, withPhotoOfNow } from '../meal-form';
import { dropOldMealDrafts, type MealPlace } from '../mealDraft';
import { keepMeal } from '../mealOutbox';
import { wordsOf } from '../persistMeal';
import { useDayPlan } from '../useDayPlan';
import { useFoodList } from '../useFoodList';
import { useMealEdits } from '../useMealEdits';
import { useMealPhotos } from '../useMealPhotos';
import { readWaitingMeals, useMeals, type Meals, type ShownMeal } from '../useMeals';
import { LoggedMeal, type LoggedMealProps } from './LoggedMeal';
import { MealEditor } from './MealEditor';
import { MealFrame, MealHeading, MealLoading, NUTRITION, useBackToMeals, useMealAddress } from './MealFrame';

const sinceYouBegan = (was: 'logged' | 'changed') => `This meal was ${was} since you began. If you save, what you entered replaces it.`;

/** /(app)/meal?day=…&meal=…: one meal of one day, to log or as it was logged. */
export function MealScreen() {
  const address = useMealAddress();
  const userId = useAuth().user?.id ?? '';
  return address ? <Page key={`${userId} ${address.date} ${address.meal}`} place={{ userId, ...address }} /> : <Redirect href={NUTRITION} />;
}

/** Nothing to see: the food list is read before somebody looks for a food. By itself, so that the screen isn't drawn again while the foods arrive. */
export function FoodsAhead({ wanted }: { wanted: boolean }) {
  useFoodList(wanted);
  return null;
}

/** Waits until it is known what was logged and planned. Until then nobody says that there was nothing. */
function Page({ place }: { place: MealPlace }) {
  const meals = useMeals();
  useRefreshWhileSeen(meals.refresh);
  const read = useDayPlan();
  useEffect(() => { void dropOldMealDrafts(); }, []);
  // One that is being taken back is gone at once. The page shows it as it was, until it is left, or until the meal is there again because it `stays`.
  const [takenBack, setTakenBack] = useState<{ log: ShownMeal; stays: boolean } | null>(null);
  const known = meals.logs.find(({ date, meal_type }) => date === place.date && meal_type === place.meal);
  if (takenBack?.stays && known) setTakenBack(null);
  const log = known ?? takenBack?.log ?? null;
  const back = useBackToMeals();

  if (meals.state === 'loading' || (!log && read.kind === 'loading')) return <MealFrame place={place} />;
  // A logged meal has its own copy of the plan. A new one without its plan would be logged as if there was none.
  if (!log && read.kind === 'error') return <MealFrame place={place}><StateCard icon="food" title={read.title} actionLabel="Try again" onAction={read.onRetry} /></MealFrame>;
  return <Meal place={place} log={log} meals={meals} plan={read.kind === 'known' ? read.plan : null} onTakingBack={(taken, stays) => setTakenBack({ log: taken, stays })} onBack={back} />;
}

function Meal({ place, log, meals, plan: day, onTakingBack, onBack }: {
  place: MealPlace; log: ShownMeal | null; meals: Meals; plan: DayPlan | null; onTakingBack: LoggedMealProps['onTakingBack']; onBack: () => void;
}) {
  const queryClient = useQueryClient();
  const navigation = useNavigation();
  const coach = useShownCoach().view?.name ?? null;
  const scroll = useRef<ScrollView>(null);
  const plan = day?.meals.find(({ meal_type }) => meal_type === place.meal) ?? null;
  const entry = useMealEdits(place, log, plan);
  const photos = useMealPhotos(log ? [log] : []);
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle');
  const isEditing = entry.edits !== null || !log;
  const now = entry.edits ?? entry.fresh();
  const form = withPhotoOfNow(now.form, log ?? (meals.state === 'ready' ? null : undefined));
  const planned = now.log ? now.log.planned : day && plannedCopy(day, place.meal);

  // By another device, or on Nutrition while a draft was here. Their own save is known here a moment before the editor closes.
  const since = entry.edits && log && state !== 'saving' && wordsOf(log) !== entry.edits.from ? sinceYouBegan(entry.edits.from === null ? 'logged' : 'changed') : null;

  // The page stays, and what is on it is another: a reader starts again from its heading.
  const heading = useRef<View>(null);
  const wasEditing = useRef<boolean | null>(null);
  useEffect(() => {
    if (!entry.isReady) return;
    if (wasEditing.current !== null && wasEditing.current !== isEditing) {
      scroll.current?.scrollTo({ y: 0, animated: false });
      focusHeader(heading.current);
    }
    wasEditing.current = isEditing;
  }, [entry.isReady, isEditing]);

  // Behind the editor is the meal that is logged, if there is one: also when it came only now.
  const isBehind = entry.edits !== null && log !== null;
  usePreventRemove(state !== 'saving' && (entry.isDirty || isBehind), ({ data }) => {
    const leave = () => { if (isBehind) entry.close(); else navigation.dispatch(data.action); };
    if (!entry.isDirty) { leave(); return; }
    Alert.alert(isBehind ? 'Discard your changes?' : 'Discard this meal?', 'What you entered will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => { void entry.discard(); setState('idle'); leave(); } },
    ]);
  });

  const busy = useRef(false);
  const save = async ({ items, amounts }: { items: EatenFood[] | null; amounts: Amounts }) => {
    if (busy.current) return;
    busy.current = true;
    setState('saving');
    try {
      await entry.flush();
      await keepMeal(place.userId, {
        id: now.id, user_id: place.userId, date: place.date, meal_type: place.meal, planned, ...amounts, ...saidIn(form, items),
      }, (log ?? now.log)?.updated_at);
      await entry.saved();
      await readWaitingMeals(queryClient, place.userId);
      entry.close();
      setState('idle');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    } catch {
      setState('failed');
    } finally {
      busy.current = false;
    }
  };

  const title = <MealHeading ref={heading} place={place} log={isEditing ? null : log} isEditing={Boolean(entry.edits?.log)} onBack={onBack} />;
  if (!entry.isReady) return <DesignScreen>{title}<MealLoading /></DesignScreen>;
  return (
    <DesignScreen scrollRef={scroll}>
      {title}
      {meals.state === 'error' ? <StateCard kind="local" icon="food" title="Your logged meals couldn’t be loaded" actionLabel={meals.isTrying ? 'Trying again…' : 'Try again'} onAction={meals.refresh} /> : null}
      {since ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ ...LINE, marginHorizontal: 3, marginBottom: 14 }}>{since}</Text> : null}
      {log && !isEditing ? (
        <LoggedMeal place={place} log={log} answer={meals.answers.get(log.id) ?? null} coach={coach} photo={photos.of(log)} onRetryPhoto={photos.retry} onEdit={entry.begin} onTakingBack={onTakingBack} onBack={onBack} />
      ) : (
        <MealEditor place={place} plan={plan} planned={planned} log={now.log} logs={meals.logs} form={form} onChange={entry.change} photoGone={now.photoGone || (!log && now.form.photo !== form.photo)}
          logPhoto={log && log.photo === form.photo?.path ? photos.of(log) : { kind: 'unavailable' }} onRetryPhoto={photos.retry} keepDraft={entry.flush} saving={state === 'saving'} failed={state === 'failed'} onSave={(meal) => void save(meal)} />
      )}
    </DesignScreen>
  );
}
