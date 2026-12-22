import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { planForOthers, planNotes, type ClientCheck } from "@/lib/nutrition/assign";
import { DIET_LABELS, formatAmount, formatKcal } from "@/lib/nutrition/summary";
import type { MealPlanDraft } from "@/lib/nutrition/types";
import { AssignCheck } from "./AssignCheck";
import { AssignPick } from "./AssignPick";
import { AssignProgress } from "./AssignProgress";
import { useSendPlans } from "./useSendPlans";

export interface AssignPlanDialogProps {
  /** "Assign" a template, "Copy" a client's plan. */
  action: "Assign" | "Copy";
  /** "“Vegetarian Plan 1600”", "Priya's plan". */
  what: string;
  /** The plan as it is on screen: that is what the clients get. */
  source: MealPlanDraft;
  /** Something about it the coach should know, for example that it isn't saved. */
  note: string | null;
  excludeClientId?: string;
  /** Called once the dialog has gone. */
  onClose: () => void;
}

/** "with its targets (1,750 kcal, 110 g protein) and diet type (Eggetarian)" */
function targetsText({ targets, dietType }: MealPlanDraft): string {
  const parts = [`${formatKcal(targets.calories)} kcal`, ...([["protein", "protein"], ["carbs", "carbs"], ["fats", "fat"]] as const).flatMap(([key, label]) => (targets[key] === null ? [] : [`${formatAmount(targets[key]!)} g ${label}`]))];
  return `with its targets (${parts.join(", ")}) and diet type (${DIET_LABELS[dietType]})`;
}

/** Gives one plan to several clients: choose them, see what it does to each, and then exactly who has it. */
export function AssignPlanDialog({ action, what, source, note, excludeClientId, onClose }: AssignPlanDialogProps) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(true);
  const [step, setStep] = useState<"pick" | "check" | "send">("pick");
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const plan = useMemo(() => planForOthers(source)!, [source]);   // both builders always have a calorie target
  const notes = useMemo(() => [...(note ? [note] : []), ...planNotes(plan)], [note, plan]);
  const sending = useSendPlans(plan);

  const send = (clients: ClientCheck[]) => { setStep("send"); void sending.start(clients); };

  // The list shows each client's current plan, so it is read again after some have changed.
  useEffect(() => () => { void queryClient.invalidateQueries({ queryKey: ["clients-to-assign"] }); }, [queryClient]);

  const close = () => { if (!sending.running) setOpen(false); };
  const title = step === "send" ? (sending.running ? `${action === "Assign" ? "Assigning" : "Copying"} ${what}` : `${action} ${what}: result`)
    : step === "check" ? "Check before you replace anything" : `${action} ${what} to clients`;

  return (
    <Dialog open={open} onOpenChange={(now) => { if (!now) close(); }}>
      <DialogContent
        className="flex max-h-[90vh] max-w-2xl flex-col text-sm"
        onInteractOutside={(e) => e.preventDefault()}   // a click beside it must not throw the choice away
        onCloseAutoFocus={(e) => { e.preventDefault(); onClose(); }}
      >
        <DialogHeader>
          <DialogTitle className="break-words pr-6">{title}</DialogTitle>
          <DialogDescription>
            {step === "send" ? "Each client is saved on their own. One that fails doesn't stop the others." : `Each client gets these meals, ${targetsText(plan)}.`}
          </DialogDescription>
        </DialogHeader>
        {step === "pick" ? <AssignPick chosen={chosen} onChange={setChosen} excludeClientId={excludeClientId} onCancel={close} onNext={() => setStep("check")} />
          : step === "check" ? (
            <AssignCheck action={action} plan={plan} notes={notes} ids={Array.from(chosen)} onLeaveOut={(id) => setChosen((all) => new Set(Array.from(all).filter((x) => x !== id)))} onBack={() => setStep("pick")} onConfirm={send} />
          ) : <AssignProgress sending={sending} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}
