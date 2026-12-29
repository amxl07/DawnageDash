import { useRef, useState } from "react";
import { useSearch } from "wouter";
import { useClientRow } from "@/components/client/ClientHeader";
import { MealPlanBuilder } from "@/components/meal-builder/MealPlanBuilder";
import { MealsLogged } from "@/components/meals/MealsLogged";
import { AssignPlanDialog } from "@/components/meal-templates/AssignPlanDialog";
import { SaveAsTemplateDialog } from "@/components/meal-templates/SaveAsTemplateDialog";
import { SupplementsPlan } from "@/components/SupplementsPlan";
import { TrainingNote } from "@/components/TrainingNote";
import { useAuth } from "@/contexts/AuthContext";
import { firstName } from "@/lib/client-facts";
import { MEALS_LIVE } from "@/lib/meals";
import type { MealPlanDraft } from "@/lib/nutrition/types";
import { userRole } from "@/lib/utils";
import { CopyToClients } from "./CopyToClients";

/** The client's Nutrition tab: what they ate, the meal plan, supplements and nutrition notes on one page (spec §9). */
export default function NutritionTab() {
  const { user, viewedUserId } = useAuth();
  const askedForDay = new URLSearchParams(useSearch()).has("day");
  if (!viewedUserId) return null;   // ClientWorkspace mounts tabs only once the client is set
  const isCoach = userRole(user) === "coach";

  return (
    <div className="space-y-8">
      {MEALS_LIVE || askedForDay ? <MealsLogged clientId={viewedUserId} /> : null}
      <ClientMealPlan clientId={viewedUserId} />
      <section aria-label="Supplements" className="space-y-3">
        <SupplementsPlan userId={viewedUserId} isCoach={isCoach} />
        {isCoach ? <CopyToClients clientId={viewedUserId} what="supplements" /> : null}
      </section>
      <section aria-label="Nutrition notes" className="space-y-3">
        <TrainingNote userId={viewedUserId} noteType="nutrition" title="Nutrition notes" isCoach={isCoach} />
        {isCoach ? <CopyToClients clientId={viewedUserId} what="nutrition_notes" /> : null}
      </section>
    </div>
  );
}

/** The client's plan on the builder, and what can be done with it besides publishing: a template, or the same plan for other clients. */
function ClientMealPlan({ clientId }: { clientId: string }) {
  const { data: client } = useClientRow(clientId);
  const name = firstName(client?.full_name);
  const plan = name ? `${name}'s plan` : "this plan";
  const [use, setUse] = useState<{ as: "template" | "copy"; plan: MealPlanDraft; unpublished: boolean } | null>(null);
  const button = useRef<HTMLElement | null>(null);   // the one that was pressed, which takes the focus back
  const begin = (as: "template" | "copy") => (plan: MealPlanDraft, unpublished = false) => { button.current = document.activeElement as HTMLElement | null; setUse({ as, plan, unpublished }); };
  const done = () => { setUse(null); button.current?.focus(); };
  return (
    <>
      <MealPlanBuilder mode="client" clientId={clientId} onSaveAsTemplate={begin("template")} onCopyToClients={begin("copy")} />
      {use?.as === "template" ? <SaveAsTemplateDialog source={use.plan} clientName={name} onClose={done} /> : null}
      {use?.as === "copy" ? (
        <AssignPlanDialog
          action="Copy"
          what={plan}
          source={use.plan}
          note={use.unpublished ? `This includes changes to ${plan} that aren't published yet.` : null}
          excludeClientId={clientId}
          onClose={done}
        />
      ) : null}
    </>
  );
}
