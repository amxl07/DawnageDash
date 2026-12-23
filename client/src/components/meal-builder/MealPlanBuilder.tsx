import { useClientRow } from "@/components/client/ClientHeader";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useClientMealPlan } from "@/hooks/useClientMealPlan";
import { firstName } from "@/lib/client-facts";
import type { MealPlanDraft } from "@/lib/nutrition/types";
import { TemplateBuilder } from "@/components/meal-templates/TemplateBuilder";
import type { KeptTemplate } from "@/lib/template-draft-store";
import { ClientPlanEditor } from "./ClientPlanEditor";

export interface ClientPlanProps {
  /** Whose plan it is. */
  clientId: string;
  /** Header buttons that show only when given. They get the plan as it is on screen. `unpublished`: it has changes the client doesn't have. */
  onSaveAsTemplate?: (draft: MealPlanDraft) => void;
  onCopyToClients?: (draft: MealPlanDraft, unpublished: boolean) => void;
}
export interface TemplatePlanProps {
  /** A saved template, or one that is only on this device so far. */
  templateId: string;
  onClose: () => void;
  /** Opens another template in place of this one. */
  onOpenTemplate: (id: string) => void;
  /** Starts a template of the coach's own from this one. False when this browser can't keep it. */
  onCopyTemplate: (copy: Pick<KeptTemplate, "name" | "draft">) => boolean;
}
export type MealPlanBuilderProps = ({ mode: "client" } & ClientPlanProps) | ({ mode: "template" } & TemplatePlanProps);

/** The meal plan builder (spec §10): one client's plan, or a meal template. */
export function MealPlanBuilder(props: MealPlanBuilderProps) {
  if (props.mode === "template") return <TemplateBuilder key={props.templateId} templateId={props.templateId} onClose={props.onClose} onOpen={props.onOpenTemplate} onCopy={props.onCopyTemplate} />;
  const { mode: _mode, ...client } = props;
  return <ClientPlan key={client.clientId} {...client} />;
}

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
  return <ClientPlanEditor {...props} plan={plan} name={name} />;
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
