import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { checkInNumbers } from '@/features/meals/checkin-numbers';
import { mealsOfDay } from '@/features/meals/day-model';
import { useDayPlan } from '@/features/meals/useDayPlan';
import { DAYS_READ, useMeals } from '@/features/meals/useMeals';
import { kcalWords } from '@/features/meals/v2/meal-words';
import { calendarDaysEnding, localDateString } from '@/lib/dates';
import type { CheckInEditor } from '../useCheckInEditor';
import { CHECK_IN_NUMBERS } from './checkin-questions';
import { MEAL_FIELDS, valuesFrom, type MealField, type MealValues } from './meal-values';

/** What was logged on this day; null while that isn't known, and for a day that is older than the meals the app reads. */
function useMealNumbers(date: string): { complete: boolean; meals: number; values: MealValues } | null {
  const read = useDayPlan();
  const meals = useMeals();
  const plan = read.kind === 'known' ? read.plan : undefined;
  const logs = meals.state === 'ready' ? meals.logs : undefined;
  return useMemo(() => {
    const today = localDateString();
    if (plan === undefined || !logs || !calendarDaysEnding(today, DAYS_READ).includes(date)) return null;
    const numbers = checkInNumbers(mealsOfDay(date, plan, logs, new Map(), today));
    return { complete: numbers.complete, meals: numbers.meals, values: valuesFrom(numbers) };
  }, [date, plan, logs]);
}

/** One visit to one day. `mayFill`: null until "Your numbers" was opened or the check-in was sent. `touched`: what the client set or emptied there. */
type Visit = { date: string; mayFill: boolean | null; touched: Set<string> };
const newVisit = (date: string): Visit => ({ date, mayFill: null, touched: new Set() });

/**
 * Calories and macros from the day's logged meals. They go into fields that are empty: by themselves when "Your numbers" opens for a day that
 * has none yet and all its meals are known, else when the client taps the button. A check-in that was sent is never changed by itself.
 * `isOpen`: "Your numbers" is on the screen. `asked`: the client came from Nutrition to add them to a check-in that was sent, or to put them in
 * place of its old ones. `onDone`: that is over.
 */
export function useNumbersFromMeals(editor: CheckInEditor, { isOpen, asked, onDone }: { isOpen: boolean; asked: 'add' | 'replace' | null; onDone: () => void }) {
  const { date, form, loadState, updateForm, getSnapshot } = editor;
  const numbers = useMealNumbers(date);
  const [filled, setFilled] = useState<{ date: string; values: MealValues }>({ date, values: {} });
  const visit = useRef(newVisit(date));
  if (visit.current.date !== date) visit.current = newVisit(date);
  const askedFor = useRef(asked ? date : null);
  const mayReplace = asked === 'replace';
  const wasSent = Boolean(editor.existing || editor.receipt) || editor.isSubmitting || editor.deliveryState === 'blocked';

  const fill = useCallback((except: ReadonlySet<string>, replace = false) => {
    visit.current.mayFill = false;
    const now = getSnapshot();
    const values = Object.fromEntries(Object.entries(numbers?.values ?? {}).filter(([field]) => (replace || now[field as MealField] === null) && !except.has(field)));
    updateForm((previous) => ({ ...previous, ...values }));
    setFilled((before) => ({ date, values: before.date === date ? { ...before.values, ...values } : values }));
  }, [numbers, date, getSnapshot, updateForm]);

  // Before the page is drawn, so that no empty field and no button is seen first.
  useLayoutEffect(() => {
    if (loadState !== 'ready') return;
    const { current } = visit;
    // Looked at each time, not only when "Your numbers" opens: the page stays after sending, and can be opened again to edit.
    if (wasSent) current.mayFill = false;
    else if (isOpen && current.mayFill === null) current.mayFill = CHECK_IN_NUMBERS.every(({ id }) => form[id] === null);
    if (!numbers) return;
    const isAsked = askedFor.current === date;
    if (isAsked) {
      askedFor.current = null;
      onDone();
    } else if (!isOpen || !current.mayFill) return;
    if (numbers.complete) fill(current.touched, isAsked && mayReplace);
  }, [loadState, isOpen, wasSent, form, numbers, date, mayReplace, fill, onDone]);

  const marks = filled.date === date ? filled.values : {};
  const calories = numbers?.values.calorieIntake;
  return {
    /** The fields that were filled from the meals and still say the same as they do. */
    fromMeals: new Set(MEAL_FIELDS.filter((field) => marks[field] === form[field] && numbers?.values[field] === form[field])),
    offer: numbers && calories !== undefined && form.calorieIntake === null
      ? { label: `Use ${kcalWords(calories)} from ${numbers.meals} meal${numbers.meals === 1 ? '' : 's'}`, onPress: () => fill(new Set()) } : null,
    /** The client set or emptied this field: from now on it is theirs. */
    touch: (field: string) => {
      visit.current.touched.add(field);
      setFilled(({ date: of, values }) => ({ date: of, values: Object.fromEntries(Object.entries(values).filter(([each]) => each !== field)) }));
    },
    /** The client sends the check-in as it stands: meals that are read only now aren't added to it any more, also not when the page is loaded anew. */
    beforeSending: () => {
      if (askedFor.current !== date) return;
      askedFor.current = null;
      onDone();
    },
    /** The day begins again, without what was filled or touched. */
    startAgain: () => {
      visit.current = newVisit(date);
      askedFor.current = null;
      setFilled({ date, values: {} });
    },
  };
}
