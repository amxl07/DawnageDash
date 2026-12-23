import { useEffect, useRef, useState } from "react";
import type { Failure } from "@/components/meal-builder/FailureBar";
import { useSaveMealTemplate } from "@/hooks/useTemplates";
import { useInView } from "@/hooks/useInView";
import { useToast } from "@/hooks/use-toast";
import type { TemplateWork } from "@/hooks/useTemplateDraft";
import { NotChecked, retargetNote, templateValues, sharedBeside, TwoShared, type MealTemplateItem, type SaveResult, type TemplateToSave, type Values } from "@/lib/meal-template-save";
import { samePlan } from "@/lib/nutrition/draft";
import { pairLabel } from "@/lib/nutrition/template-library";
import type { Targets } from "@/lib/nutrition/types";
import { clearKept, readKept, writeKept } from "@/lib/template-draft-store";
import { TimedOut } from "@/lib/time-limit";

/** What has to be decided before a template can be saved or shared. */
export type Question =
  /** Moving a shared template to other calories or another diet type changes what clients see. */
  | { kind: "retarget"; note: string }
  /** The calories and diet type have a shared template already. `copy`: it was a copy being shared, not this template being saved. */
  | { kind: "taken"; by: MealTemplateItem; copy: TemplateToSave | null }
  | { kind: "changed"; now: MealTemplateItem }
  | { kind: "gone" }
  | { kind: "share" }
  | { kind: "delete" };

export interface TemplateSavingProps {
  /** The coach who is signed in. */
  userId: string;
  id: string;
  /** null: shared. */
  coachId: string | null;
  work: TemplateWork;
  /** The shared templates as last read, for telling early that a pair is taken. */
  shared: MealTemplateItem[];
  /** Opens another template in place of this one. */
  onOpen: (id: string) => void;
}

/** Saving a template, sharing a copy of it, and every way in which that can need an answer first. */
export function useTemplateSaving({ userId, id, coachId, work, shared, onOpen }: TemplateSavingProps) {
  const { toast } = useToast();
  const mutation = useSaveMealTemplate();
  const [question, setQuestion] = useState<Question | null>(null);
  const [failure, setFailure] = useState<(Failure & { retry: () => void }) | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const inView = useInView();

  const { draft, opened, dirty } = work;
  const pair = { calories: draft.targets.calories, dietType: draft.dietType };
  const name = work.name.trim() || pairLabel(pair.calories, pair.dietType);
  const plan = { ...draft, targets: { ...draft.targets, calories: Math.round(draft.targets.calories) } };

  /** The save of this template that is on its way, and the row it will be compared with next. Outside the state: a waiting save needs both at once. */
  const running = useRef<Promise<boolean> | null>(null);
  const last = useRef(opened);
  useEffect(() => { last.current = opened; }, [opened]);

  /** Retry comes later than the save it repeats, so it takes what is on screen by then, not what was there when the save was made. */
  const latest = useRef<{ save: () => Promise<boolean>; share: (copy: TemplateToSave) => Promise<void>; replace: (by: MealTemplateItem, copy: TemplateToSave | null) => Promise<void> } | null>(null);

  // A failure is about changes that couldn't be saved. Once those are gone, it has nothing to say.
  useEffect(() => { if (!dirty) setFailure(null); }, [dirty]);

  /** What was sent without a clear answer, for each template. A row that has it now is this coach's own, not someone else's change. */
  const tried = useRef(new Map<string, Values[]>());

  const attempt = async (template: TemplateToSave, from: MealTemplateItem | null, retry: () => void): Promise<SaveResult | null> => {
    setFailure(null);
    const before = tried.current.get(template.id) ?? [];
    try {
      const result = await mutation.mutateAsync({ template, opened: from, tried: before });
      if (result.ok) tried.current.delete(template.id);   // a refused save can leave the row where an earlier try put it
      return result;
    } catch (error) {
      tried.current.set(template.id, [...before, templateValues(template)]);
      const kept = readKept(userId, id) ? "Your changes are kept on this device." : "Keep this page open: your changes aren't kept on this device.";
      const landed = error instanceof TwoShared || error instanceof NotChecked;   // saved, and still not right: the message says how
      const message = landed ? (error as Error).message : `${error instanceof TimedOut ? "Couldn't confirm that the template was saved." : "Couldn't save the template."} ${kept}`;
      if (inView()) setFailure({ message, detail: null, retry }); else toast({ variant: "destructive", title: landed ? `“${template.name}” needs another look.` : `Couldn't save “${template.name}”.`, description: message, duration: Infinity });
      return null;
    }
  };

  /** What a refused save asks. Nothing was saved, and nothing is lost: the changes stay where they are. */
  const ask = (result: Exclude<SaveResult, { ok: true }>, copy: TemplateToSave | null) => {
    if (!inView()) {
      toast({ variant: "destructive", title: `“${name}” wasn't saved.`, description: "Something about it was changed by someone else. Your changes are kept on this device: open the template to go on.", duration: Infinity });
    } else if (result.why === "refused") {
      setFailure({ message: "You don't have permission to change this template.", detail: null, retry: () => void latest.current?.save() });
    } else if (result.why === "taken") setQuestion({ kind: "taken", by: result.by, copy });
    else if (result.why === "changed") setQuestion({ kind: "changed", now: result.now });
    else setQuestion({ kind: "gone" });
  };

  /** Saves over `from`, the row this coach has seen last. True once it is saved. */
  const send = (from: MealTemplateItem | null): Promise<boolean> => {
    const mine = sendNow(from).finally(() => { if (running.current === mine) running.current = null; });
    running.current = mine;
    return mine;
  };

  const sendNow = async (from: MealTemplateItem | null): Promise<boolean> => {
    const result = await attempt({ id, name, plan, coachId }, from, () => void latest.current?.save());
    if (!result) return false;
    if (!result.ok) { ask(result, null); return false; }
    // Also when this page has gone: what is kept on the device must know about the save.
    const kept = readKept(userId, id);
    if (kept && kept.name.trim() === work.name.trim() && samePlan(kept.draft, draft)) clearKept(userId, id);
    else if (kept) writeKept(userId, { ...kept, opened: result.saved });
    if (!work.name.trim()) work.setName(name);
    last.current = result.saved;
    work.follow(result.saved, "keep edits");
    setJustSaved(true);
    return true;
  };

  const twin = coachId === null && !(opened && opened.caloriesTarget === plan.targets.calories && opened.dietType === plan.dietType) ? sharedBeside(id, { caloriesTarget: plan.targets.calories, dietType: plan.dietType }, shared)[0] ?? null : null;
  /** What moving the row `from` to what is on screen does to clients. null when it doesn't move. */
  const moveNote = (from: MealTemplateItem) => retargetNote(from, pair, sharedBeside(id, from, shared));

  const sent = mutation.isPending ? mutation.variables?.template : undefined;
  /** What is on screen is exactly what is on its way. */
  const sending = !!sent && sent.id === id && sent.name === name && samePlan(sent.plan, plan);

  /** Saves what is on screen, and says whether it is saved. When it is already on its way, that is the answer to wait for. When the pair is known to be taken, saving asks about that, so the note about moving would only be in the way. */
  const save = async (): Promise<boolean> => {
    if (running.current) {
      const landed = await running.current;
      if (sending || !landed) return landed;
    }
    const note = last.current && !twin ? moveNote(last.current) : null;
    if (note) { setQuestion({ kind: "retarget", note }); return false; }
    return send(last.current);
  };

  const copyToShare = (targets: Targets): TemplateToSave => ({ id: crypto.randomUUID(), name, plan: { ...plan, targets }, coachId: null });

  /** The same copy again on Retry: one whose answer got lost must not come back as a second. */
  const share = async (copy: TemplateToSave = copyToShare(plan.targets)) => {
    const result = await attempt(copy, null, () => void latest.current?.share(copy));
    if (!result) return;
    if (result.ok) toast({ title: "Shared with all coaches", description: `“${name}” is now the shared template for ${pairLabel(copy.plan.targets.calories, copy.plan.dietType)}.` });
    else ask(result, copy);
  };

  /**
   * Puts this plan in the place of the shared template that has its calories and diet type. That row changes, and no other. A Retry
   * comes back here: when the plan has other calories or another diet type by then, the coach never agreed to replace anything
   * with that, so it is a save like any other (T12-18).
   */
  const replace = async (by: MealTemplateItem, copy: TemplateToSave | null) => {
    if (!copy && !(by.caloriesTarget === plan.targets.calories && by.dietType === plan.dietType)) { await save(); return; }
    const result = await attempt({ id: by.id, name, plan: copy?.plan ?? plan, coachId: null }, by, () => void latest.current?.replace(by, copy));
    if (!result) return;
    if (!result.ok) {
      if (result.why === "refused") { ask(result, copy); return; }
      // Someone changed, moved or deleted it since the question. Start again: that finds out who has the calories and diet type now.
      if (copy) await latest.current?.share(copy); else await latest.current?.save();
      return;
    }
    toast({ title: `“${by.name}” replaced`, description: `“${result.saved.name}” is now the shared template for ${pairLabel(result.saved.caloriesTarget, result.saved.dietType)}.` });
    if (copy) return;
    work.discard();                // the template it came from stays as it was saved
    onOpen(by.id);
  };

  latest.current = { save, share, replace };
  return { name, twin, saving: mutation.isPending, sending, justSaved, failure, setFailure, question, setQuestion, moveNote, save, send, copyToShare, share, replace };
}
export type TemplateSaving = ReturnType<typeof useTemplateSaving>;
