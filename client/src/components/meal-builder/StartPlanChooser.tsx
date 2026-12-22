import { useState, type Ref } from "react";
import { SegmentedTabs } from "@/components/dash/SegmentedTabs";
import { Button } from "@/components/ui/button";
import { keptNote } from "@/lib/nutrition/start-plan";
import type { ClientDiet, MealPlanDraft, Targets } from "@/lib/nutrition/types";
import { CopyClientPicker } from "./CopyClientPicker";
import { TemplatePicker } from "./TemplatePicker";
import type { StartTemplates } from "./useStartTemplates";

const FROM = [{ id: "template", label: "From a template" }, { id: "client", label: "From another client" }];

export interface StartPlanChooserProps {
  clientId: string;
  /** First name, or null when the client has no name on file. */
  name: string | null;
  /** The client's own targets and diet type, null when nobody has set them. */
  targets: Targets | null;
  diet: ClientDiet | null;
  /** The diet whose templates show first. */
  planDiet: ClientDiet | null;
  templates: StartTemplates;
  /** `from` names the source: "Vegetarian Plan 1600", "Priya's plan". */
  onPick: (source: MealPlanDraft, from: string) => void;
  onBlank: () => void;
  /** Takes the focus back when the targets for a blank plan are cancelled. */
  blankRef?: Ref<HTMLButtonElement>;
}

/** The three ways to start a plan (spec §10.8). Choosing one makes a draft on this device; it never publishes. */
export function StartPlanChooser({ clientId, name, targets, diet, planDiet, templates, onPick, onBlank, blankRef }: StartPlanChooserProps) {
  const [from, setFrom] = useState("template");
  const kept = keptNote({ targets, diet }, name);
  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs ariaLabel="Start from" items={FROM} value={from} onChange={setFrom} />
        <Button ref={blankRef} variant="secondary" onClick={onBlank}>Start blank</Button>
      </div>
      {kept ? <p className="text-muted-foreground">{kept}</p> : null}
      <div role="tabpanel" aria-label={FROM.find((f) => f.id === from)!.label}>
        {from === "template"
          ? <TemplatePicker source={templates} name={name} target={targets?.calories ?? null} diet={planDiet} onPick={onPick} />
          : <CopyClientPicker clientId={clientId} onPick={(plan, who) => onPick(plan, `${who}'s plan`)} />}
      </div>
    </div>
  );
}
