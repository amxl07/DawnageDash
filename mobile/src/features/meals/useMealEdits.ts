import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { newId } from '@/lib/uuid';
import type { DayPlan } from '../../../../shared/meal-log';
import { startForm, type MealForm } from './meal-form';
import { clearMealDraft, discardMealDraft, keepMealDraft, readMealDraft, type MealPlace } from './mealDraft';
import { wordsOf } from './persistMeal';
import type { ShownMeal } from './useMeals';

/** The client stops typing for so long before it is written down. */
const PAUSE = 500;

/**
 * What the client enters about one meal. It begins from what was known then, and stays when that changes: `log` is the meal as they saw it,
 * null for a new one, which gets `id`. `from`: what the logged meal said when they began (`wordsOf`), also for a draft that came back later.
 * `photoGone`: the draft had a photo that isn't on this device any more.
 */
export type MealEdits = { log: ShownMeal | null; from: string | null; id: string; start: string; form: MealForm; photoGone: boolean };
const isChanged = ({ start, form }: MealEdits) => JSON.stringify(form) !== start;

/**
 * Keeps what is entered, on the page and as a draft on the phone. null until there is something: for a logged meal until `begin`, for a new
 * one until the first change. A draft that comes back begins by itself. `isReady`: it is known whether there is one.
 */
export function useMealEdits(place: MealPlace, log: ShownMeal | null, plan: DayPlan['meals'][number] | null) {
  const [edits, setEdits] = useState<MealEdits | null>(null);
  const [isReady, setIsReady] = useState(false);
  const latest = useRef<MealEdits | null>(null);
  const [first] = useState({ place, log, plan });

  const put = useCallback((next: MealEdits | null) => { latest.current = next; setEdits(next); }, []);
  const fresh = (): MealEdits => begun(log, plan);

  // One write after another, so that an older one never comes last.
  const writes = useRef(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback((): Promise<void> => {
    const now = latest.current;
    if (timer.current === null || !now) return writes.current;
    clearTimeout(timer.current);
    timer.current = null;
    writes.current = writes.current.then(() => (isChanged(now) ? keepMealDraft(first.place, now.form, now.from) : clearMealDraft(first.place)));
    return writes.current;
  }, [first]);

  useEffect(() => {
    let isHere = true;
    void readMealDraft(first.place, first.log).then((draft) => {
      if (!isHere) return;
      if (draft && !latest.current) put({ ...begun(first.log, first.plan), ...draft });
      setIsReady(true);
    });
    return () => { isHere = false; };
  }, [first, put]);
  useEffect(() => {
    const app = AppState.addEventListener('change', (state) => { if (state !== 'active') void flush(); });
    return () => { app.remove(); void flush(); };
  }, [flush]);

  /** Nothing more is written; `end` is what becomes of the draft. */
  const finish = (end: (form: MealForm | null) => Promise<void>): Promise<void> => {
    const form = latest.current?.form ?? null;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    writes.current = writes.current.then(() => end(form));
    return writes.current;
  };
  return {
    isReady, edits, fresh, flush, isDirty: edits !== null && isChanged(edits),
    begin: () => put(fresh()),
    change: (update: (form: MealForm) => MealForm) => {
      const before = latest.current ?? fresh();
      const form = update(before.form);
      put({ ...before, form, photoGone: before.photoGone && !form.photo });
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), PAUSE);
    },
    /** The meal is on the phone. What was entered stays on the page until `close`. */
    saved: () => finish(() => clearMealDraft(place)),
    /** The photo that was chosen goes too. */
    discard: () => { const done = finish((form) => discardMealDraft(place, form?.photo ?? null)); put(null); return done; },
    /** What isn't written down yet still is: also that everything is again as it was, and so there is no draft. */
    close: () => { void flush(); put(null); },
  };
}

function begun(log: ShownMeal | null, plan: DayPlan['meals'][number] | null): MealEdits {
  const form = startForm(plan, log);
  return { log, from: log && wordsOf(log), id: log?.id ?? newId(), start: JSON.stringify(form), form, photoGone: Boolean(log?.photoGone) };
}
