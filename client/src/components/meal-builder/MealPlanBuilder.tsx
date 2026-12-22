import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { format, isSameYear } from "date-fns";
import { useClientActivity, useClientRow } from "@/components/client/ClientHeader";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useClientMealPlan } from "@/hooks/useClientMealPlan";
import { useMealDraft } from "@/hooks/useMealDraft";
import { firstName, weightWithChange } from "@/lib/client-facts";
import { publishMealPlan } from "@/lib/meal-plan-save";
import { blankDraft, clearMeals } from "@/lib/nutrition/edit";
import { pointerTargets } from "@/lib/nutrition/start-plan";
import { planStatus } from "@/lib/nutrition/summary";
import type { MealPlanDraft } from "@/lib/nutrition/types";
import { BuilderHeader } from "./BuilderHeader";
import { ClientContextPanel } from "./ClientContextPanel";
import { BuilderFoodsProvider } from "./food-context";
import { NoPlanCard } from "./NoPlanCard";
import { PlanEditor } from "./PlanEditor";
import { UndoBar } from "./UndoBar";
import { useDraftEdits } from "./useDraftEdits";

export interface MealPlanBuilderProps {
  mode: "client" | "template";
  /** Client mode: whose plan it is. */
  clientId?: string;
  /** Template mode (Task 12): which template. */
  templateId?: string;
  /** Header buttons that show only when given. They get the plan as it is on screen. */
  onSaveAsTemplate?: (draft: MealPlanDraft) => void;
  onCopyToClients?: (draft: MealPlanDraft) => void;
}

/** The meal plan builder (spec §10). Only client mode is built; template mode arrives with Task 12. */
export function MealPlanBuilder({ mode, clientId, onSaveAsTemplate, onCopyToClients }: MealPlanBuilderProps) {
  if (mode !== "client" || !clientId) return null;
  return <ClientPlan key={clientId} clientId={clientId} onSaveAsTemplate={onSaveAsTemplate} onCopyToClients={onCopyToClients} />;
}

type ClientPlanProps = { clientId: string } & Pick<MealPlanBuilderProps, "onSaveAsTemplate" | "onCopyToClients">;
type Plan = ReturnType<typeof useClientMealPlan>;

/** Waits for the client's plan, so the editor never starts from a half-loaded one. */
function ClientPlan(props: ClientPlanProps) {
  const plan = useClientMealPlan(props.clientId);
  const { data: client } = useClientRow(props.clientId);
  const name = firstName(client?.full_name);
  if (plan.isLoading) return <BuilderSkeleton />;
  if (!plan.isLoaded) {
    return (
      <section role="alert" className="rounded-lg bg-card p-6 text-sm shadow-raised">
        <p className="font-display text-lg font-medium text-foreground">Couldn't load the meal plan</p>
        <p className="mt-1 text-muted-foreground">Check your connection and try again. Any unpublished changes are still kept on this device.</p>
        <Button className="mt-3" size="sm" variant="outline" onClick={() => void plan.refetch()}>Retry</Button>
      </section>
    );
  }
  return <LoadedPlan {...props} plan={plan} name={name} />;
}

function publishFailure(error: unknown, storedLocally: boolean): { message: string; detail: string | null } {
  const { code, message } = error as { code?: string; message?: string };
  return {
    message: storedLocally ? "Couldn't publish. Your changes are kept on this device." : "Couldn't publish. Keep this page open: your changes aren't saved on this device.",
    // The save function's own refusals say what to fix; anything else (a dropped connection) is only noise.
    detail: code === "42501" || code === "22023" ? message ?? null : null,
  };
}

/** React Query tells the screen about cache changes in a timeout. Waiting one keeps "publishing" on until the saved plan is in. */
const cacheSettled = () => new Promise((resolve) => setTimeout(resolve));

const shortDate = (iso: string) => format(new Date(iso), isSameYear(new Date(iso), new Date()) ? "d MMM" : "d MMM yyyy");

function LoadedPlan({ clientId, plan, name, onSaveAsTemplate, onCopyToClients }: ClientPlanProps & { plan: Plan; name: string | null }) {
  const queryClient = useQueryClient();
  const {
    draft, setDraft, dirty, discard, markPublished, storedLocally, publishing, publishStarted, publishEnded,
  } = useMealDraft(clientId, plan.draft);
  const edits = useDraftEdits(draft, setDraft);
  const { data: activity } = useClientActivity(clientId);
  const { change } = weightWithChange(activity?.checkIns ?? [], format(new Date(), "yyyy-MM-dd"));
  const [justPublished, setJustPublished] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);
  const [startedBlank, setStartedBlank] = useState(false);

  // A failure is about the changes that couldn't be sent, and the targets dialog about the blank plan just started. Once those
  // are gone, neither must greet the next edit.
  useEffect(() => {
    if (dirty) return;
    setFailed(null);
    setStartedBlank(false);
  }, [dirty, failed]);

  const publish = async () => {
    if (!draft || publishing) return;
    publishStarted(draft);
    try {
      await publishMealPlan(clientId, draft, queryClient);
      await cacheSettled();
      markPublished(draft);
      setJustPublished(true);
      setFailed(null);
    } catch (error) {
      setFailed(error);
    } finally {
      publishEnded();
    }
  };

  const undoBar = edits.undo?.scope === "plan"
    ? <div className="rounded-lg bg-card p-3 shadow-raised"><UndoBar message={edits.undo.message} onUndo={edits.undoNow} /></div> : null;

  if (!draft) {
    return (
      <div className="flex flex-col gap-4">
        {undoBar}
        <NoPlanCard name={name} onStartBlank={() => { setStartedBlank(true); setDraft(blankDraft(plan.pointer?.dietType ?? "Vegetarian", plan.pointer ? pointerTargets(plan.pointer) : { calories: 1800, protein: null, carbs: null, fats: null })); }} />
      </div>
    );
  }

  const hasFoods = draft.meals.some((m) => m.legacy || m.items.length > 0 || m.title);
  return (
    <BuilderFoodsProvider diet={draft.dietType} allergies={plan.profile.allergies}>
      <div className="flex flex-col gap-4">
        <BuilderHeader
          name={name}
          goal={plan.profile.goal}
          mealCount={draft.meals.length}
          diet={draft.dietType}
          onDietChange={(dietType) => edits.edit((d) => ({ ...d, dietType }))}
          status={planStatus({ dirty, storedLocally, justPublished, publishedOn: plan.publishedAt ? shortDate(plan.publishedAt) : null, name })}
          canPublish={dirty}
          publishing={publishing}
          onPublish={publish}
          failure={failed ? publishFailure(failed, storedLocally) : null}
          onSaveAsTemplate={onSaveAsTemplate && (() => onSaveAsTemplate(draft))}
          onCopyToClients={onCopyToClients && (() => onCopyToClients(draft))}
          onDiscard={dirty ? () => edits.editWithUndo("plan", "Changes discarded.", discard) : undefined}
          onClear={hasFoods ? () => edits.editWithUndo("plan", "Plan cleared.", () => edits.edit(clearMeals)) : undefined}
        />
        {undoBar}
        <PlanEditor
          draft={draft}
          edits={edits}
          weightKg={plan.profile.weightKg}
          startWithTargets={startedBlank}
          context={<ClientContextPanel name={name} profile={plan.profile} publishedDiet={plan.pointer?.dietType ?? null} weightChange={change} />}
        />
      </div>
    </BuilderFoodsProvider>
  );
}

function BuilderSkeleton() {
  return (
    <div role="status" aria-label="Loading the meal plan" className="flex flex-col gap-4">
      <Skeleton className="h-24 rounded-lg bg-card" />
      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 grow-[999] basis-[520px] flex-col gap-4 max-sm:basis-full">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-64 rounded-lg bg-card" />)}
        </div>
        <div className="flex grow basis-[280px] flex-col gap-4 xl:basis-[320px]">
          <Skeleton className="h-96 rounded-lg bg-card" />
          <Skeleton className="h-72 rounded-lg bg-card" />
        </div>
      </div>
    </div>
  );
}
