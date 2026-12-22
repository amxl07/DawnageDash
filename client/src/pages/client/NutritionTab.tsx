import { MealPlanBuilder } from "@/components/meal-builder/MealPlanBuilder";
import { SupplementsPlan } from "@/components/SupplementsPlan";
import { TrainingNote } from "@/components/TrainingNote";
import { useAuth } from "@/contexts/AuthContext";
import { userRole } from "@/lib/utils";
import { CopyToClients } from "./CopyToClients";

/** The client's Nutrition tab: the meal plan, supplements and nutrition notes on one page (spec §9). */
export default function NutritionTab() {
  const { user, viewedUserId } = useAuth();
  if (!viewedUserId) return null;   // ClientWorkspace mounts tabs only once the client is set
  const isCoach = userRole(user) === "coach";

  return (
    <div className="space-y-8">
      <MealPlanBuilder mode="client" clientId={viewedUserId} />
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
