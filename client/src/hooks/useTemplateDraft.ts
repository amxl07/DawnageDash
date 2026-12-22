import { useCallback, useEffect, useMemo, useState } from "react";
import type { MealTemplateItem } from "@/lib/meal-template-save";
import { samePlan } from "@/lib/nutrition/draft";
import { templatePlan } from "@/lib/nutrition/start-plan";
import type { MealPlanDraft } from "@/lib/nutrition/types";
import { clearKept, writeKept, type KeptTemplate } from "@/lib/template-draft-store";

type Next<T> = T | ((current: T) => T);

/**
 * The coach's working copy of a template: its name and its plan. Changes are kept in this browser until they are saved or discarded,
 * so closing the tab or pressing Back loses nothing. `userId`: the coach who is signed in, whose changes they are.
 * - opened: the saved row the changes are compared with, and what a save expects to find. null for a template that was never saved.
 * - dirty: it differs from `opened`, or was never saved.
 * - storedLocally: false when the browser couldn't keep the changes.
 */
export function useTemplateDraft(userId: string, start: KeptTemplate) {
  const [name, setName] = useState(start.name);
  const [draft, setDraftState] = useState<MealPlanDraft>(start.draft);
  const [opened, setOpened] = useState<MealTemplateItem | null>(start.opened);
  const [thrownAway, setThrownAway] = useState(false);
  const [storedLocally, setStoredLocally] = useState(true);
  const { id, coachId } = start;

  const saved = useMemo(() => opened && templatePlan(opened), [opened]);
  const dirty = !thrownAway && (opened === null || name.trim() !== opened.name || !samePlan(draft, saved));

  useEffect(() => {
    if (!dirty) { clearKept(userId, id); setStoredLocally(true); return; }
    setStoredLocally(writeKept(userId, { id, name, coachId, draft, opened }));
  }, [userId, id, coachId, name, draft, opened, dirty]);

  // The builder's edits can hand over null where a client may have no plan; a template always has one.
  const setDraft = useCallback((next: Next<MealPlanDraft | null>) => {
    setDraftState((d) => (typeof next === "function" ? next(d) : next) ?? d);
  }, []);

  return {
    name, setName, draft, setDraft, opened, dirty, storedLocally,
    /** From now on it is compared with this row: it was just saved, or someone else's version was opened in its place. */
    follow: useCallback((row: MealTemplateItem, take: "keep edits" | "take over") => {
      setOpened(row);
      const plan = take === "take over" ? templatePlan(row) : null;
      if (plan) { setName(row.name); setDraftState(plan); }
    }, []),
    /** Back to the saved template. One that was never saved is gone. */
    discard: useCallback(() => {
      clearKept(userId, id);
      if (opened && saved) { setName(opened.name); setDraftState(saved); } else setThrownAway(true);
    }, [userId, id, opened, saved]),
  };
}
export type TemplateWork = ReturnType<typeof useTemplateDraft>;
