import type { TemplateWork } from "@/hooks/useTemplateDraft";
import { deleteNote, sharedBeside, type MealTemplateItem } from "@/lib/meal-template-save";
import { dayNutrients } from "@/lib/nutrition/compute";
import { templatePlan } from "@/lib/nutrition/start-plan";
import { formatKcal } from "@/lib/nutrition/summary";
import { pairLabel } from "@/lib/nutrition/template-library";
import type { MealPlanDraft } from "@/lib/nutrition/types";
import { AskDialog } from "./AskDialog";
import type { TemplateSaving } from "./useTemplateSaving";

export interface TemplateQuestionsProps {
  work: TemplateWork;
  /** The shared templates as last read. */
  shared: MealTemplateItem[];
  /** What other coaches can't check about a coach's own foods in it. */
  ownFoods: string | null;
  saving: TemplateSaving;
  /** Asks for other calories: for this template, or for the copy that is being shared. */
  onOtherCalories: (forCopy: boolean) => void;
  onDelete: () => void;
}

const about = (name: string, plan: MealPlanDraft | null) =>
  (plan ? `“${name}”, for ${pairLabel(plan.targets.calories, plan.dietType)}, ${formatKcal(dayNutrients(plan.meals).calories)} kcal in total` : `“${name}”, which can't be read`);

/** The questions around saving, sharing and deleting a template. Closing one changes nothing. */
export function TemplateQuestions({ work, shared, ownFoods, saving, onOtherCalories, onDelete }: TemplateQuestionsProps) {
  const { question, setQuestion, moveNote, name, send, share, replace } = saving;
  const { opened, draft } = work;
  if (!question) return null;
  const onClose = () => setQuestion(null);
  const pair = pairLabel(draft.targets.calories, draft.dietType);

  switch (question.kind) {
    case "retarget":
      return (
        <AskDialog key="retarget" title={`Move “${opened!.name}” to ${pair}?`} onClose={onClose} choices={[{ label: "Save template", main: true, risky: true, onChoose: () => void send(opened) }]}>
          <p>{question.note}</p>
        </AskDialog>
      );
    case "taken": {
      const { by, copy } = question;
      return (
        <AskDialog
          key={`taken-${by.updatedAt}`}
          title={`${pairLabel(by.caloriesTarget, by.dietType)} already has a shared template`}
          onClose={onClose}
          choices={[
            { label: "Choose other calories", onChoose: () => onOtherCalories(copy !== null) },
            { label: `Replace “${by.name}”`, main: true, risky: true, onChoose: () => void replace(by, copy) },
          ]}
        >
          <p>That is “{by.name}”. The app can show clients only one for each calorie target and diet type.</p>
          <p>
            If you replace it, clients who see it now see this plan instead.
            {!copy && opened ? ` “${opened.name}” for ${pairLabel(opened.caloriesTarget, opened.dietType)} stays as it was saved.` : ""}
          </p>
        </AskDialog>
      );
    }
    case "changed": {
      const moves = moveNote(question.now);
      return (
        <AskDialog
          key={`changed-${question.now.updatedAt}`}
          title={`“${question.now.name}” was changed by someone else`}
          cancel="Keep editing"
          onClose={onClose}
          choices={[
            { label: "Open their version", risky: true, onChoose: () => work.follow(question.now, "take over") },
            { label: "Save yours over it", main: true, risky: true, onChoose: () => void send(question.now) },
          ]}
        >
          <p>It was changed after you opened it. Nothing of yours is saved yet.</p>
          <p>Theirs: {about(question.now.name, templatePlan(question.now))}.</p>
          <p>Yours: {about(name, draft)}.</p>
          {moves ? <p>Saving yours over it moves the template to {pair}. {moves}</p> : null}
          <p>Opening their version discards your changes.</p>
        </AskDialog>
      );
    }
    case "gone":
      return (
        <AskDialog key="gone" title={`“${name}” was deleted`} cancel="Keep editing" onClose={onClose} choices={[{ label: "Save it again", main: true, risky: true, onChoose: () => void send(null) }]}>
          <p>Someone deleted it after you opened it. Your version is still here.</p>
        </AskDialog>
      );
    case "share":
      return (
        <AskDialog key="share" title="Share a copy with all coaches?" onClose={onClose} choices={[{ label: "Share a copy", main: true, risky: true, onChoose: () => void share() }]}>
          <p>Every coach can use it as the shared template for {pair}. Clients with that target and no plan of their own see it in the app.</p>
          {ownFoods ? <p>{ownFoods}</p> : null}
          <p>Yours stays as it is.{work.dirty ? " The copy includes your unsaved changes." : ""}</p>
        </AskDialog>
      );
    case "delete":
      return (
        <AskDialog key="delete" title={`Delete “${name}”?`} onClose={onClose} choices={[{ label: "Delete template", main: true, risky: true, onChoose: onDelete }]}>
          <p>{opened ? deleteNote(opened, sharedBeside(opened.id, opened, shared)) : "It was never saved, so nothing of it is left. This can't be undone."}</p>
        </AskDialog>
      );
  }
}
