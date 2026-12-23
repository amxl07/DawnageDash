import { useMemo, useState, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { useDeleteMealTemplate, useMealTemplate, useMealTemplateList, useTemplatePermissions } from "@/hooks/useTemplates";
import { useToast } from "@/hooks/use-toast";
import { deleteNote, sharedBeside, type MealTemplateItem } from "@/lib/meal-template-save";
import { templatePlan } from "@/lib/nutrition/start-plan";
import { clearKept, readKept, type KeptTemplate } from "@/lib/template-draft-store";
import { AskDialog } from "./AskDialog";
import { PermissionNotice } from "./PermissionNotice";
import { TemplateEditor } from "./TemplateEditor";
import { TemplateView } from "./TemplateView";

export interface TemplateBuilderProps {
  templateId: string;
  onClose: () => void;
  onOpen: (id: string) => void;
  /** Starts a template of the coach's own from this one. False when this browser can't keep it. */
  onCopy: (copy: Pick<KeptTemplate, "name" | "draft">) => boolean;
}

const same = (a: MealTemplateItem, b: MealTemplateItem) => a.name === b.name && a.caloriesTarget === b.caloriesTarget && a.dietType === b.dietType && a.content === b.content;

/** Opens a template: always as it is saved now, with the changes this coach still has on this device. */
export function TemplateBuilder({ templateId, onClose, onOpen, onCopy }: TemplateBuilderProps) {
  const { user } = useAuth();
  const { canEditGlobal, isLoading: checking, isUnknown, refetch: checkAgain } = useTemplatePermissions();
  // A template that was never saved is only on this device: there is nothing to wait for.
  const userId = user!.id;   // the page needs a sign-in; who that is owns the changes kept on this device
  const kept = useMemo(() => readKept(userId, templateId), [userId, templateId]);
  const isNew = kept !== null && kept.opened === null;
  const { data: now, isError, isFetching, refetch } = useMealTemplate(templateId);
  const [loaded, setLoaded] = useState<{ row: MealTemplateItem | null } | null>(null);   // the first answer; a later read must not swap the editor's start
  if (!loaded && now !== undefined && !isFetching) setLoaded({ row: now });

  if (!loaded && !isNew) {
    return isError && !loaded ? (
      <section role="alert" className="rounded-lg bg-card p-6 text-sm shadow-raised">
        <p className="font-display text-lg font-medium text-foreground">Couldn't load the template</p>
        <p className="mt-1 text-muted-foreground">Check your connection and try again. Any unsaved changes are still kept on this device.</p>
        <div className="mt-3 flex gap-2">
          <Button size="sm" variant="secondary" onClick={onClose}>All templates</Button>
          <Button size="sm" variant="outline" disabled={isFetching} onClick={() => void refetch()}>Retry</Button>
        </div>
      </section>
    ) : <TemplateSkeleton />;
  }

  const row = loaded?.row ?? null;
  const coachId = row ? row.coachId : kept?.coachId ?? null;
  if (coachId === null && checking) return <TemplateSkeleton />;
  const canEdit = coachId === null ? canEditGlobal : coachId === userId;
  const plan = row && templatePlan(row);

  if (kept && canEdit) {
    const newer = isNew ? undefined : row === null ? null : same(row, kept.opened!) ? undefined : row;
    return <TemplateEditor userId={userId} start={kept} newer={newer} canShare={canEditGlobal} onClose={onClose} onOpen={onOpen} onCopy={onCopy} />;
  }
  // The changes this coach made are still there, whatever became of the template or of the permission (I9).
  const unknown = coachId === null && isUnknown;
  const copyKept = () => { if (kept && onCopy({ name: kept.name, draft: kept.draft })) clearKept(userId, templateId); };
  const notice = !canEdit && (unknown || kept) ? <PermissionNotice answer={unknown ? "unknown" : "no"} kept={kept !== null} onRetry={() => void checkAgain()} onCopy={copyKept} /> : null;
  if (!row && kept) {
    return <Problem title={isNew ? `“${kept.name}” isn't saved yet` : `“${kept.name}” was deleted`} text={isNew ? "It is only on this device." : "Someone deleted it after you started your changes."} notice={notice} onClose={onClose} />;
  }
  if (!row) return <Problem title="This template doesn't exist any more" text="Someone deleted it." onClose={onClose} />;
  if (!plan) return <Unreadable row={row} canDelete={canEdit} onClose={onClose} />;
  return canEdit
    ? <TemplateEditor userId={userId} start={{ id: row.id, name: row.name, coachId: row.coachId, draft: plan, opened: row }} canShare={canEditGlobal} onClose={onClose} onOpen={onOpen} onCopy={onCopy} />
    : <TemplateView template={row} plan={plan} notice={notice} onClose={onClose} onCopy={onCopy} />;
}

function Problem({ title, text, notice, onClose, children }: { title: string; text: string; notice?: ReactNode; onClose: () => void; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <Button variant="ghost" size="sm" className="-ml-2 self-start" onClick={onClose} autoFocus><ArrowLeft aria-hidden />All templates</Button>
      {notice}
      <section className="rounded-lg bg-card p-6 text-sm shadow-raised">
        <h2 className="font-display text-lg font-medium text-foreground">{title}</h2>
        <p className="mt-1 text-muted-foreground">{text}</p>
        {children}
      </section>
    </div>
  );
}

function Unreadable({ row, canDelete, onClose }: { row: MealTemplateItem; canDelete: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const remove = useDeleteMealTemplate();
  const shared = useMealTemplateList("global").data ?? [];
  const [asking, setAsking] = useState(false);
  const deleteIt = async () => {
    try { await remove.mutateAsync(row.id); toast({ title: "Template deleted" }); onClose(); } catch { toast({ variant: "destructive", title: "Couldn't delete the template." }); }
  };
  return (
    <Problem title={`“${row.name}” can't be read`} text="Its content isn't a meal plan, so it can't be opened, changed or assigned." onClose={onClose}>
      {canDelete ? <Button className="mt-3" size="sm" variant="outline" disabled={remove.isPending} onClick={() => setAsking(true)}>Delete template</Button> : null}
      {asking ? (
        <AskDialog title={`Delete “${row.name}”?`} onClose={() => setAsking(false)} choices={[{ label: "Delete template", main: true, risky: true, onChoose: () => void deleteIt() }]}>
          <p>{deleteNote(row, sharedBeside(row.id, row, shared))}</p>
        </AskDialog>
      ) : null}
    </Problem>
  );
}

function TemplateSkeleton() {
  return (
    <div role="status" aria-label="Loading the template" className="flex flex-col gap-4">
      <Skeleton className="h-24 rounded-lg bg-card" />
      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 grow-[999] basis-[520px] flex-col gap-4 max-sm:basis-full">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-64 rounded-lg bg-card" />)}
        </div>
        <Skeleton className="h-96 grow basis-[280px] rounded-lg bg-card xl:basis-[320px]" />
      </div>
    </div>
  );
}
