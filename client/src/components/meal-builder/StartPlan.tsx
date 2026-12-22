import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { blankDraft } from "@/lib/nutrition/edit";
import type { MealPointer } from "@/lib/nutrition/plan-io";
import { phoneNote, planFromSource } from "@/lib/nutrition/start-plan";
import type { ClientDiet, MealPlanDraft, Targets } from "@/lib/nutrition/types";
import { StartPlanChooser } from "./StartPlanChooser";
import { TargetsDialog } from "./TargetsDialog";
import { useStartTemplates, type StartTemplates } from "./useStartTemplates";

export interface StartedPlan {
  plan: MealPlanDraft;
  /** "from Vegetarian Plan 1600", "from Priya's plan", "with a blank plan". */
  how: string;
  /** What the client had none of, so the source's was taken. Nobody has chosen it for them. */
  borrowed: { targets: boolean; diet: boolean };
}

export interface StartPlanProps {
  clientId: string;
  /** First name, or null when the client has no name on file. */
  name: string | null;
  /** The client's own targets and diet type, null when nobody has set them. */
  targets: Targets | null;
  diet: ClientDiet | null;
  /** The diet of the plan on screen, also when it came with a template: its templates show first. */
  planDiet: ClientDiet | null;
  weightKg: number | null;
}

/** The chooser, and the targets and diet type when the plan can't start without them (T11-18). */
function StartChoices({ templates, onStart, onAsking, ...client }: StartPlanProps & { templates: StartTemplates; onStart: (started: StartedPlan) => void; onAsking?: (asking: boolean) => void }) {
  const { targets, diet, weightKg } = client;
  const blankButton = useRef<HTMLButtonElement>(null);
  /** What the targets are needed for: a blank plan (no source), or a source that has none. */
  const [asking, setAsking] = useState<{ source: MealPlanDraft | null; how: string; diet: ClientDiet | null } | null>(null);

  useEffect(() => { onAsking?.(asking !== null); }, [asking !== null]);

  const pick = (source: MealPlanDraft, from: string) => {
    const how = `from ${from}`;
    const plan = planFromSource(source, { targets, diet });
    if (plan) onStart({ plan, how, borrowed: { targets: targets === null, diet: diet === null } });
    else setAsking({ source, how, diet: diet ?? source.dietType });
  };
  const startWith = (chosen: Targets) => {
    if (!asking?.diet) return;
    const plan = asking.source ? planFromSource(asking.source, { targets: chosen, diet: asking.diet }) : blankDraft(asking.diet, chosen);
    if (plan) onStart({ plan, how: asking.how, borrowed: { targets: false, diet: false } });
  };

  return (
    <>
      <StartPlanChooser
        {...client}
        templates={templates}
        onPick={pick}
        onBlank={() => setAsking({ source: null, how: "with a blank plan", diet })}
        blankRef={blankButton}
      />
      {asking ? (
        <TargetsDialog
          targets={targets}
          weightKg={weightKg}
          diet={{ value: asking.diet, onChange: (value) => setAsking({ ...asking, diet: value }) }}
          onSave={startWith}
          onClose={() => { setAsking(null); blankButton.current?.focus(); }}
        />
      ) : null}
    </>
  );
}

/** Shown while a client has no meal plan: what they see in the app now, and the three ways to start one. */
export function StartPlanCard({ pointer, onStart, onAsking, ...client }: StartPlanProps & {
  pointer: MealPointer | null;
  onStart: (started: StartedPlan) => void;
  /** The targets are being asked for, so the card must stay until they are saved or cancelled. */
  onAsking: (asking: boolean) => void;
}) {
  const templates = useStartTemplates();
  const note = phoneNote(pointer, templates.templates, client.name);
  return (
    <section aria-labelledby="no-plan-title" className="flex flex-col gap-4 rounded-lg bg-card p-5 text-sm shadow-raised md:p-6">
      <div className="flex flex-col gap-1.5">
        <h2 id="no-plan-title" className="font-display text-[22px] font-medium leading-7 text-foreground">No meal plan yet</h2>
        {note ? <p className="font-medium text-foreground">{note}</p> : null}
        <p className="text-muted-foreground">
          Start from a template, from another client's plan, or blank. {client.name ?? "Your client"} sees it in the app once you publish it.
        </p>
      </div>
      <StartChoices {...client} templates={templates} onStart={onStart} onAsking={onAsking} />
    </section>
  );
}

/** "Start over from a template": the same choices, over the plan on screen. Closing it without choosing changes nothing. */
export function StartOverDialog({ onClose, ...client }: StartPlanProps & { /** Called once the dialog has gone, with the new plan if one was chosen. */ onClose: (started: StartedPlan | null) => void }) {
  const templates = useStartTemplates();
  const [open, setOpen] = useState(true);
  const chosen = useRef<StartedPlan | null>(null);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto" onCloseAutoFocus={(e) => { e.preventDefault(); onClose(chosen.current); }}>
        <DialogHeader>
          <DialogTitle>Start over</DialogTitle>
          <DialogDescription>Your choice replaces the plan on screen. You can undo it for 10 seconds, and nothing is published.</DialogDescription>
        </DialogHeader>
        <StartChoices {...client} templates={templates} onStart={(started) => { chosen.current = started; setOpen(false); }} />
      </DialogContent>
    </Dialog>
  );
}
