import { useCallback, useEffect, useState } from "react";
import type { MealKey, MealPlanDraft } from "@/lib/nutrition/types";

export const UNDO_SECONDS = 10;

export interface UndoState {
  /** Where the change was made, so the bar shows next to it: the whole day, the plan menu, or one meal. */
  scope: "day" | "plan" | MealKey;
  message: string;
  before: MealPlanDraft;
}

export interface DraftEdits {
  /** An ordinary edit. It ends any undo on offer, so undoing can never throw the edit away. */
  edit: (fn: (draft: MealPlanDraft) => MealPlanDraft) => void;
  /** Runs a change that touches many foods, with 10 seconds to take it back. */
  editWithUndo: (scope: UndoState["scope"], message: string, change: () => void) => void;
  undo: UndoState | null;
  undoNow: () => void;
}

type SetDraft = (next: MealPlanDraft | null | ((current: MealPlanDraft | null) => MealPlanDraft | null)) => void;

/** The two ways the builder changes a draft, on top of useMealDraft's draft and setDraft. */
export function useDraftEdits(draft: MealPlanDraft | null, setDraft: SetDraft): DraftEdits {
  const [undo, setUndo] = useState<UndoState | null>(null);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), UNDO_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [undo]);

  const edit = useCallback<DraftEdits["edit"]>((fn) => {
    setUndo(null);
    setDraft((d) => d && fn(d));
  }, [setDraft]);

  const editWithUndo = useCallback<DraftEdits["editWithUndo"]>((scope, message, change) => {
    change();
    if (draft) setUndo({ scope, message, before: draft });
  }, [draft]);

  const undoNow = useCallback(() => {
    if (undo) setDraft(undo.before);
    setUndo(null);
  }, [undo, setDraft]);

  return { edit, editWithUndo, undo, undoNow };
}
