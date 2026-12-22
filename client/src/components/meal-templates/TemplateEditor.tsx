import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BuilderFoodsProvider } from "@/components/meal-builder/food-context";
import { LeavePrompt, type LeaveWords } from "@/components/meal-builder/LeavePrompt";
import { LegacyMealConvert } from "@/components/meal-builder/LegacyMealConvert";
import { PlanEditor } from "@/components/meal-builder/PlanEditor";
import { TargetsDialog } from "@/components/meal-builder/TargetsDialog";
import { UndoBar } from "@/components/meal-builder/UndoBar";
import { useDraftEdits } from "@/components/meal-builder/useDraftEdits";
import { useFoods } from "@/hooks/useFoods";
import { useDeleteMealTemplate, useMealTemplateList } from "@/hooks/useTemplates";
import { useToast } from "@/hooks/use-toast";
import { leavePage } from "@/hooks/useLeaveGuard";
import { useTemplateDraft } from "@/hooks/useTemplateDraft";
import { sharedNote, type MealTemplateItem } from "@/lib/meal-template-save";
import { ownFoodsNote } from "@/lib/nutrition/assign";
import { clearMeals, replaceMeal } from "@/lib/nutrition/edit";
import { MEAL_LABELS } from "@/lib/nutrition/summary";
import { pairLabel, templateStatus } from "@/lib/nutrition/template-library";
import type { Targets } from "@/lib/nutrition/types";
import { clearKept, type KeptTemplate } from "@/lib/template-draft-store";
import { AssignPlanDialog } from "./AssignPlanDialog";
import { TemplateHeader, type TemplateMenuItem } from "./TemplateHeader";
import { TemplateQuestions } from "./TemplateQuestions";
import { useTemplateSaving } from "./useTemplateSaving";

const leaveWords = (name: string, isNew: boolean): LeaveWords => ({
  title: isNew ? "Not saved yet" : "Unsaved changes",
  question: (kept) => `“${name}” ${isNew ? "was never saved" : "has changes that aren't saved"}. ${
    kept ? "Save now, keep for later, or discard?" : "This browser can't keep them, so leaving without saving loses them."}`,
  busyTitle: "Still saving",
  busyQuestion: (kept) => `“${name}” is being saved. Wait for it, or leave now? ${
    kept ? "If it fails, a message tells you, and the changes stay on this device." : "This browser can't keep the changes: if you leave and it fails, they are lost."}`,
  publish: "Save now",
  publishing: "Saving…",
  done: "Template saved",
});

export interface TemplateEditorProps {
  /** The coach who is signed in: the changes kept on this device are theirs. */
  userId: string;
  start: KeptTemplate;
  /** The row as it is now, when it isn't the one the kept changes started from any more. null: it was deleted. undefined: nothing is different. */
  newer?: MealTemplateItem | null;
  /** The coach may share templates with everyone. */
  canShare: boolean;
  onClose: () => void;
  onOpen: (id: string) => void;
  onCopy: (copy: Pick<KeptTemplate, "name" | "draft">) => void;
}

/** One template on the builder: its own targets and diet type, and nothing about any client. */
export function TemplateEditor({ userId, start, newer, canShare, onClose, onOpen, onCopy }: TemplateEditorProps) {
  const { id, coachId } = start;
  const { toast } = useToast();
  const work = useTemplateDraft(userId, start);
  const { draft, opened, dirty, storedLocally } = work;
  const edits = useDraftEdits(draft, work.setDraft);
  const shared = useMealTemplateList("global").data ?? [];
  const saving = useTemplateSaving({ userId, id, coachId, work, shared, onOpen });
  const { name, twin, question, setQuestion, setFailure } = saving;
  const { foods } = useFoods();
  const ownFoods = useMemo(() => ownFoodsNote(draft, foods), [draft, foods]);
  const remove = useDeleteMealTemplate();
  const [assigning, setAssigning] = useState(false);
  const [asking, setAsking] = useState<"this" | "copy" | null>(null);   // for whose calories: this template's, or the copy's to share
  const [outdated, setOutdated] = useState(newer);
  const menuButton = useRef<HTMLButtonElement>(null);
  const assignButton = useRef<HTMLButtonElement>(null);
  const nameField = useRef<HTMLTextAreaElement>(null);
  const calories = useRef<Targets | null>(null);   // chosen for the copy, which goes out once the dialog has gone
  const nameBefore = useRef<string | null>(null);   // brought back by Undo, together with the plan

  // A new template starts at its name. Otherwise the card that was pressed is gone, and the focus goes to the page's way back.
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (start.opened) back.current?.focus(); else nameField.current?.select(); }, []);

  const undoable = (message: string, change: () => void) => { nameBefore.current = work.name; edits.editWithUndo("plan", message, change); };
  const undo = () => { if (nameBefore.current !== null) work.setName(nameBefore.current); edits.undoNow(); };

  const deleteIt = async () => {
    if (opened) {
      try { await remove.mutateAsync(id); } catch (error) {
        const known = error instanceof Error && error.message.startsWith("You don't");
        setFailure({ message: "Couldn't delete the template.", detail: known ? (error as Error).message : null, retry: () => void deleteIt() });
        return;
      }
    }
    work.discard();
    clearKept(userId, id);
    toast({ title: opened ? "Template deleted" : "Template discarded" });
    onClose();
  };

  const hasFoods = draft.meals.some((m) => m.legacy || m.items.length > 0 || m.title);
  const menu: TemplateMenuItem[] = [
    { label: "Discard unsaved changes", disabled: !dirty || !opened, onSelect: () => undoable("Changes discarded.", work.discard) },
    { label: "Clear plan", disabled: !hasFoods, onSelect: () => undoable("Plan cleared.", () => edits.edit(clearMeals)) },
    coachId === null
      ? { label: "Copy to your templates", opens: true, onSelect: () => leavePage(() => onCopy({ name, draft })) }
      : { label: "Share a copy with all coaches", disabled: !canShare, opens: true, onSelect: () => setQuestion({ kind: "share" }) },
    { label: "Delete template", opens: true, onSelect: () => setQuestion({ kind: "delete" }) },
  ];

  return (
    <BuilderFoodsProvider diet={draft.dietType} allergies={null}>
      <div className="flex flex-col gap-4">
        <Button ref={back} variant="ghost" size="sm" className="-mb-1 -ml-2 self-start" onClick={() => leavePage(onClose)}><ArrowLeft aria-hidden />All templates</Button>
        <TemplateHeader
          name={work.name}
          defaultName={pairLabel(draft.targets.calories, draft.dietType)}
          onName={work.setName}
          shared={coachId === null}
          status={templateStatus({ dirty, storedLocally, justSaved: saving.justSaved, opened })}
          diet={draft.dietType}
          onDiet={(dietType) => edits.edit((d) => ({ ...d, dietType }))}
          note={[sharedNote(coachId, opened, draft), coachId === null ? ownFoods : null].filter(Boolean).join(" ") || null}
          warning={twin ? `“${twin.name}” is already the shared template for ${pairLabel(twin.caloriesTarget, twin.dietType)}. Choose other calories, or replace it when you save.` : null}
          saving={saving.saving}
          canSave={dirty}
          onSave={() => void saving.save()}
          failure={saving.failure}
          onRetry={() => saving.failure?.retry()}
          onAssign={() => setAssigning(true)}
          menu={menu}
          menuRef={menuButton}
          nameRef={nameField}
          assignRef={assignButton}
        />
        {outdated !== undefined ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warning-soft py-2.5 pl-5 pr-3 text-sm font-medium text-warning">
            {outdated ? "Someone changed this template after you started these changes." : "Someone deleted this template after you started these changes."}
            <Button size="sm" variant="outline" onClick={() => { setOutdated(undefined); setQuestion(outdated ? { kind: "changed", now: outdated } : { kind: "gone" }); }}>Compare</Button>
          </div>
        ) : null}
        {edits.undo?.scope === "plan" ? (
          <div className="rounded-lg bg-card p-3 shadow-raised"><UndoBar message={edits.undo.message} onUndo={undo} returnTo={menuButton} /></div>
        ) : null}
        <PlanEditor
          draft={draft}
          edits={edits}
          weightKg={null}
          legacyAction={(meal) => (
            <LegacyMealConvert
              meal={meal}
              onConvert={(converted) => edits.editWithUndo(meal.key, `${MEAL_LABELS[meal.key]} converted to foods.`, () => edits.edit((d) => replaceMeal(d, converted)))}
            />
          )}
        />
      </div>

      <TemplateQuestions work={work} shared={shared} ownFoods={ownFoods} saving={saving} onOtherCalories={(forCopy) => setAsking(forCopy ? "copy" : "this")} onDelete={() => void deleteIt()} />
      {asking ? (
        <TargetsDialog
          targets={draft.targets}
          weightKg={null}
          onSave={(targets) => { if (asking === "copy") calories.current = targets; else edits.edit((d) => ({ ...d, targets })); }}
          onClose={() => {
            const targets = calories.current;
            calories.current = null;
            setAsking(null);
            menuButton.current?.focus();
            if (targets) void saving.share(saving.copyToShare(targets));
          }}
        />
      ) : null}
      {assigning ? (
        <AssignPlanDialog
          action="Assign"
          what={`“${name}”`}
          source={draft}
          note={dirty ? "This includes changes to the template that aren't saved yet." : null}
          onClose={() => { setAssigning(false); assignButton.current?.focus(); }}
        />
      ) : null}
      {/* A question about saving takes the place of the question about leaving: the coach stays to answer it. */}
      {question ? null : (
        <LeavePrompt
          words={leaveWords(name, opened === null)}
          dirty={dirty}
          publishing={saving.saving}
          sending={saving.sending}
          kept={storedLocally}
          failure={saving.failure}
          onPublish={saving.save}
          onDiscard={work.discard}
        />
      )}
    </BuilderFoodsProvider>
  );
}
