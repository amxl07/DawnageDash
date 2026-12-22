import { useMemo, useState } from "react";
import { StatusChip } from "@/components/dash/StatusChip";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { templateChoices, type TemplateChoice } from "@/lib/nutrition/start-plan";
import { DIET_LABELS, formatKcal } from "@/lib/nutrition/summary";
import type { ClientDiet, MealPlanDraft } from "@/lib/nutrition/types";
import { PlanTotals } from "./PlanTotals";
import type { StartTemplates } from "./useStartTemplates";

const DIETS = Object.keys(DIET_LABELS) as ClientDiet[];
/** The closest few come first; the rest are one click away, unless it is only a couple more. */
const FIRST = 6;

export interface TemplatePickerProps {
  source: StartTemplates;
  /** First name, or null when the client has no name on file. */
  name: string | null;
  /** The client's own calories, null when they have no target yet. */
  target: number | null;
  /** The diet to start the filter with; null shows every diet. */
  diet: ClientDiet | null;
  onPick: (plan: MealPlanDraft, templateName: string) => void;
}

/** Templates of one diet, the closest to the client's calories first. */
export function TemplatePicker({ source, name, target, diet, onPick }: TemplatePickerProps) {
  const [filter, setFilter] = useState<ClientDiet | "all">(diet ?? "all");
  const [showAll, setShowAll] = useState(false);
  const { templates, failed, refetch } = source;
  const choices = useMemo(
    () => templateChoices(templates ?? [], target).filter((c) => filter === "all" || c.diet === null || c.diet === filter),
    [templates, target, filter],
  );

  const cut = !showAll && choices.length > FIRST + 2;

  if (failed) {
    return (
      <p role="alert" className="flex flex-wrap items-center gap-3 text-danger">
        Couldn't load the templates.
        <Button size="sm" variant="outline" onClick={() => void refetch()}>Retry</Button>
      </p>
    );
  }
  if (!templates) {
    return <div role="status" aria-label="Loading templates" className="flex flex-col gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 rounded-md bg-secondary" />)}</div>;
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Select value={filter} onValueChange={(v) => { setFilter(v as ClientDiet | "all"); setShowAll(false); }}>
          <SelectTrigger aria-label="Diet type of the templates" className="h-9 w-auto gap-2 rounded-full border-0 bg-secondary px-4 py-0 font-medium shadow-none">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All diet types</SelectItem>
            {DIETS.map((d) => <SelectItem key={d} value={d}>{DIET_LABELS[d]}</SelectItem>)}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          {target === null ? "Fewest calories first." : `Closest to ${name ? `${name}'s` : "the client's"} ${formatKcal(target)} kcal first.`}
        </p>
      </div>
      {choices.length === 0 ? <p className="rounded-md bg-secondary px-4 py-3 text-muted-foreground">No templates for this diet type.</p> : (
        <ul aria-label="Templates" className="flex flex-col gap-2">
          {choices.slice(0, cut ? FIRST : undefined).map((c) => <TemplateRow key={c.id} choice={c} showDiet={filter === "all"} onPick={onPick} />)}
        </ul>
      )}
      {cut ? (
        <Button variant="ghost" size="sm" className="self-start text-brand-ink" onClick={() => setShowAll(true)}>Show all {choices.length} templates</Button>
      ) : null}
    </div>
  );
}

function TemplateRow({ choice, showDiet, onPick }: { choice: TemplateChoice; showDiet: boolean; onPick: TemplatePickerProps["onPick"] }) {
  const { name, shared, diet, plan, totals, fromTarget } = choice;
  const details = [showDiet && diet ? DIET_LABELS[diet] : null, fromTarget].filter(Boolean).join(" · ");
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md bg-secondary py-2.5 pl-4 pr-2.5">
      <div className="flex min-w-0 grow-[999] basis-[200px] flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="break-words font-semibold text-foreground">{name}</span>
          <StatusChip tone={shared ? "neutral" : "brand"} label={shared ? "Shared" : "Yours"} dot={false} className={shared ? "bg-card" : undefined} />
        </span>
        {plan
          ? details ? <span className="text-xs text-muted-foreground">{details}</span> : null
          : <span className="text-xs font-medium text-danger">Can't be read, so it can't be used.</span>}
      </div>
      {plan && totals ? (
        <div className="flex grow flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <PlanTotals totals={totals} />
          <Button size="sm" variant="outline" aria-label={`Use ${name}`} onClick={() => onPick(plan, name)}>Use</Button>
        </div>
      ) : null}
    </li>
  );
}
