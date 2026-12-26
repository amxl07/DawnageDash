import { useState } from "react";
import { MealPlanBuilder } from "@/components/meal-builder/MealPlanBuilder";
import { TargetsDialog } from "@/components/meal-builder/TargetsDialog";
import { useAuth } from "@/contexts/AuthContext";
import { useTemplatePermissions } from "@/hooks/useTemplates";
import { useToast } from "@/hooks/use-toast";
import { blankDraft } from "@/lib/nutrition/edit";
import { pairLabel } from "@/lib/nutrition/template-library";
import type { ClientDiet, MealPlanDraft } from "@/lib/nutrition/types";
import { writeKept } from "@/lib/template-draft-store";
import { userRole } from "@/lib/utils";
import { PermissionNotice } from "./PermissionNotice";
import { PlansToCheck } from "./PlansToCheck";
import { TemplateLibrary, type TemplateScope } from "./TemplateLibrary";

export interface MealTemplatesTabProps {
  scope: TemplateScope;
  onScope: (scope: TemplateScope) => void;
  /** The coach whose templates are shown: the signed-in one, or the one an admin is viewing. */
  coachId: string | null;
}

/** Templates → Meals: the library, and one template on the builder. */
export function MealTemplatesTab({ scope, onScope, coachId }: MealTemplatesTabProps) {
  const { user } = useAuth();
  const { canEditGlobal, canCreateOwn, isUnknown, refetch } = useTemplatePermissions();
  const { toast } = useToast();
  const [open, setOpen] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ diet: ClientDiet | null } | null>(null);
  // Row security lets a coach write only their own templates, so an admin viewing a coach can look at theirs but not add any.
  const canCreate = scope === "global" ? canEditGlobal : canCreateOwn && coachId === user?.id;

  const show = (id: string) => { setLast(id); setOpen(id); };
  /** A new template is on this device until it is saved: a shared one that is still empty must not reach anyone's phone. */
  const begin = (name: string, draft: MealPlanDraft, owner: string | null): boolean => {
    const id = crypto.randomUUID();
    if (!user || !writeKept(user.id, { id, name, coachId: owner, draft, opened: null })) {
      toast({ variant: "destructive", title: "This browser can't keep a new template", description: "Its storage is full or turned off." });
      return false;
    }
    show(id);
    return true;
  };

  if (open) {
    return (
      <MealPlanBuilder
        key={open}
        mode="template"
        templateId={open}
        onClose={() => setOpen(null)}
        onOpenTemplate={show}
        onCopyTemplate={({ name, draft }) => { onScope("mine"); return begin(`${name.slice(0, 92)} (copy)`, draft, user?.id ?? null); }}
      />
    );
  }
  return (
    <>
      {/* An admin who isn't looking at one coach sees every client's plan. */}
      <PlansToCheck coachId={userRole(user) === "admin" && coachId === user?.id ? null : coachId} />
      {scope === "global" && isUnknown ? <div className="mb-4"><PermissionNotice answer="unknown" kept={false} onRetry={() => void refetch()} /></div> : null}
      <TemplateLibrary scope={scope} onScope={onScope} coachId={coachId} canCreate={canCreate} onNew={() => setAsking({ diet: null })} onOpen={show} returnTo={last} />
      {asking ? (
        <TargetsDialog
          targets={null}
          weightKg={null}
          diet={{ value: asking.diet, onChange: (diet) => setAsking({ diet }) }}
          onSave={(targets) => begin(pairLabel(targets.calories, asking.diet!), blankDraft(asking.diet!, targets), scope === "global" ? null : user?.id ?? null)}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </>
  );
}
