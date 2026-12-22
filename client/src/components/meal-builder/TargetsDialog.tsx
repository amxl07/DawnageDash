import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatAmount, suggestProtein } from "@/lib/nutrition/summary";
import { readTargets, type TargetsForm } from "@/lib/nutrition/targets";
import type { Targets } from "@/lib/nutrition/types";
import { focusFirstError, NumberField } from "./NumberField";

export interface TargetsDialogProps {
  targets: Targets;
  /** For "Suggest"; null hides it. */
  weightKg: number | null;
  onSave: (targets: Targets) => void;
  onClose: () => void;
}

const text = (n: number | null) => (n === null ? "" : formatAmount(n));

/** The day's targets. Calories are required; protein, carbs and fat can be left empty. */
export function TargetsDialog({ targets, weightKg, onSave, onClose }: TargetsDialogProps) {
  const [open, setOpen] = useState(true);
  const [form, setForm] = useState<TargetsForm>({
    calories: text(targets.calories), protein: text(targets.protein), carbs: text(targets.carbs), fats: text(targets.fats),
  });
  const [checked, setChecked] = useState(false);
  const result = readTargets(form);
  const errors = checked && !result.ok ? result.errors : {};
  const suggested = suggestProtein(weightKg);
  const set = (patch: Partial<TargetsForm>) => setForm((f) => ({ ...f, ...patch }));

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setChecked(true);
    if (!result.ok) { focusFirstError(e.currentTarget); return; }
    onSave(result.targets);
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent onCloseAutoFocus={(e) => { e.preventDefault(); onClose(); }}>
        <DialogHeader>
          <DialogTitle>Daily targets</DialogTitle>
          <DialogDescription>The plan is compared with these. Changing them doesn't change any food.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="space-y-4">
          <NumberField label="Calories" suffix="kcal" step={50} value={form.calories} onChange={(calories) => set({ calories })} error={errors.calories} />
          <NumberField
            label="Protein" suffix="g" step={5} value={form.protein} onChange={(protein) => set({ protein })} error={errors.protein} placeholder="No target"
            hint={suggested !== null ? (
              <p className="text-xs text-muted-foreground">
                About 1.8 g per kg of body weight ({formatAmount(weightKg!)} kg).{" "}
                <button type="button" onClick={() => set({ protein: String(suggested) })} className="rounded-sm font-semibold text-brand-ink underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                  Suggest {suggested} g
                </button>
              </p>
            ) : null}
          />
          <div className="grid grid-cols-2 gap-3">
            <NumberField label="Carbs (optional)" suffix="g" step={5} value={form.carbs} onChange={(carbs) => set({ carbs })} error={errors.carbs} placeholder="No target" />
            <NumberField label="Fat (optional)" suffix="g" step={5} value={form.fats} onChange={(fats) => set({ fats })} error={errors.fats} placeholder="No target" />
          </div>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Save targets</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
