import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { useClientActivity } from "@/components/client/ClientHeader";
import type { useClientMealPlan } from "@/hooks/useClientMealPlan";
import { useMealDraft } from "@/hooks/useMealDraft";
import { useAuth } from "@/contexts/AuthContext";
import { weightWithChange } from "@/lib/client-facts";
import { keptByOthers } from "@/lib/meal-draft-store";
import { clearMeals, replaceMeal } from "@/lib/nutrition/edit";
import { pointerTargets } from "@/lib/nutrition/start-plan";
import { MEAL_LABELS, planStatus } from "@/lib/nutrition/summary";
import type { ClientDiet, Targets } from "@/lib/nutrition/types";
import { shortDate } from "@/lib/short-date";
import { BuilderHeader } from "./BuilderHeader";
import { ClientContextPanel } from "./ClientContextPanel";
import { BuilderFoodsProvider } from "./food-context";
import { clientWords, LeavePrompt } from "./LeavePrompt";
import { LegacyMealConvert } from "./LegacyMealConvert";
import type { ClientPlanProps } from "./MealPlanBuilder";
import { NewerPlanNotice, newerNote } from "./NewerPlanNotice";
import { PlanEditor } from "./PlanEditor";
import { PublishCheck } from "./PublishCheck";
import { StartOverDialog, StartPlanCard, type StartedPlan } from "./StartPlan";
import { UndoBar } from "./UndoBar";
import { useDraftEdits } from "./useDraftEdits";
import { usePublishPlan } from "./usePublishPlan";

export interface ClientPlanEditorProps extends ClientPlanProps {
  plan: ReturnType<typeof useClientMealPlan>;
  /** First name, or null when the client has no name on file. */
  name: string | null;
}

/** One client's plan: starting it, editing it on this device, and publishing it. */
export function ClientPlanEditor({ clientId, plan, name, onSaveAsTemplate, onCopyToClients }: ClientPlanEditorProps) {
  const { user } = useAuth();
  const coachId = user!.id;   // the page needs a sign-in; who that is owns the changes kept on this device
  const work = useMealDraft(clientId, coachId, plan);
  const { draft, setDraft, dirty, discard, storedLocally, publishing, sending } = work;
  const { publish, justPublished, failure } = usePublishPlan(clientId, coachId, name, plan.publishedAt, work);
  const newer = work.newer && plan.draft && plan.publishedAt ? { note: newerNote(work.from, plan.publishedAt), published: plan.draft } : null;
  const othersKept = useMemo(() => keptByOthers(clientId, coachId), [clientId, coachId]);
  const edits = useDraftEdits(draft, setDraft);
  const { data: activity } = useClientActivity(clientId);
  const { change } = weightWithChange(activity?.checkIns ?? [], format(new Date(), "yyyy-MM-dd"));
  const [startingOver, setStartingOver] = useState(false);
  const [asking, setAsking] = useState(false);   // the targets of a new plan are being asked for
  // What came with a template or another client's plan, because this client had none: not their own, so starting over replaces it.
  const borrowedTargets = useRef(new Set<Targets>());
  const borrowedDiets = useRef(new Set<ClientDiet>());
  const menuButton = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const justStarted = useRef(false);

  // The choices are gone once a plan has started, so the focus goes to the plan.
  useEffect(() => {
    if (!draft || asking || !justStarted.current) return;
    justStarted.current = false;
    title.current?.focus();
  }, [draft, asking]);

  const remember = ({ plan: started, borrowed }: StartedPlan) => {
    if (borrowed.targets) borrowedTargets.current.add(started.targets);
    if (borrowed.diet) borrowedDiets.current.add(started.dietType); else borrowedDiets.current.clear();
  };
  // The client's own: what the coach has set in this draft, otherwise what is published for them, however it got there.
  const published = plan.pointer && { targets: pointerTargets(plan.pointer), diet: plan.pointer.dietType };
  const client = {
    clientId, name,
    targets: draft && !borrowedTargets.current.has(draft.targets) ? draft.targets : published?.targets ?? null,
    diet: draft && !borrowedDiets.current.has(draft.dietType) ? draft.dietType : published?.diet ?? null,
    planDiet: draft?.dietType ?? published?.diet ?? null,
    weightKg: plan.profile.weightKg,
  };

  const undoBar = edits.undo?.scope === "plan" ? (
    <div className="rounded-lg bg-card p-3 shadow-raised"><UndoBar message={edits.undo.message} onUndo={edits.undoNow} returnTo={menuButton} /></div>
  ) : null;

  const othersNote = othersKept ? (
    <p className="px-5 text-xs text-muted-foreground">Changes by another coach are kept on this device, from {shortDate(othersKept)}. You see them only when you are signed in as that coach.</p>
  ) : null;

  // A plan can land while the coach is choosing targets (they discarded a first plan that was still being sent). The question stays.
  if (!draft || asking) {
    return (
      <div className="flex flex-col gap-4">
        {undoBar}
        {othersNote}
        <StartPlanCard
          {...client}
          pointer={plan.pointer}
          onAsking={(now) => {
            if (asking && !now && draft) justStarted.current = true;
            setAsking(now);
          }}
          onStart={(started) => {
            remember(started);
            justStarted.current = true;
            setAsking(false);
            setDraft(started.plan);
          }}
        />
      </div>
    );
  }

  const discardChanges = () => edits.editWithUndo("plan", "Changes discarded.", discard);
  const hasFoods = draft.meals.some((m) => m.legacy || m.items.length > 0 || m.title);
  return (
    <BuilderFoodsProvider diet={draft.dietType} allergies={plan.profile.allergies} allergiesUnknown={plan.profile.allergiesUnknown}>
      <PublishCheck draft={draft} clientId={clientId} coachId={coachId} name={name} publish={publish}>
        {(checked) => (
          <>
            <div className="flex flex-col gap-4">
              <BuilderHeader
                name={name}
                goal={plan.profile.goal}
                mealCount={draft.meals.length}
                diet={draft.dietType}
                onDietChange={(dietType) => {
                  borrowedDiets.current.clear();   // now the coach has chosen
                  edits.edit((d) => ({ ...d, dietType }));
                }}
                status={planStatus({ dirty, storedLocally, justPublished, publishedOn: plan.publishedAt ? shortDate(plan.publishedAt) : null, name })}
                canPublish={dirty && !newer}
                publishing={publishing}
                onPublish={checked.onPublish}
                failure={failure}
                onSaveAsTemplate={onSaveAsTemplate && (() => onSaveAsTemplate(draft))}
                onCopyToClients={onCopyToClients && (() => onCopyToClients(draft, dirty))}
                onDiscard={dirty ? discardChanges : undefined}
                onStartOver={() => setStartingOver(true)}
                onClear={hasFoods ? () => edits.editWithUndo("plan", "Plan cleared.", () => edits.edit(clearMeals)) : undefined}
                menuRef={menuButton}
                titleRef={title}
              />
              {othersNote}
              {newer ? <NewerPlanNotice {...newer} onKeep={() => { work.keep(); title.current?.focus(); }} onTakePublished={discardChanges} /> : null}
              {undoBar}
              <PlanEditor
                draft={draft}
                edits={edits}
                weightKg={plan.profile.weightKg}
                context={<ClientContextPanel name={name} profile={plan.profile} publishedDiet={plan.pointer?.dietType ?? null} weightChange={change} />}
                legacyAction={(meal) => (
                  <LegacyMealConvert
                    meal={meal}
                    onConvert={(converted) => edits.editWithUndo(meal.key, `${MEAL_LABELS[meal.key]} converted to foods.`, () => edits.edit((d) => replaceMeal(d, converted)))}
                  />
                )}
              />
            </div>
            {startingOver ? (
              <StartOverDialog
                {...client}
                onClose={(started) => {
                  setStartingOver(false);
                  if (!started) { menuButton.current?.focus(); return; }
                  remember(started);
                  edits.editWithUndo("plan", `Started over ${started.how}.`, () => edits.edit(() => started.plan));
                }}
              />
            ) : null}
            <LeavePrompt words={clientWords(name)} dirty={dirty} publishing={publishing} sending={sending} kept={storedLocally} failure={failure} newer={newer?.note ?? null} doubts={checked.doubts} onPublish={checked.publishAnyway} onDiscard={discard} />
          </>
        )}
      </PublishCheck>
    </BuilderFoodsProvider>
  );
}
