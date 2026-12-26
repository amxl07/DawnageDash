import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLasted } from "@/hooks/useLasted";
import { DIET_LABELS, formatAmount, suggestProtein } from "@/lib/nutrition/summary";
import { readTargets, targetsWarning, type TargetsForm } from "@/lib/nutrition/targets";
import type { ClientDiet, Targets } from "@/lib/nutrition/types";
import { focusFirstError, NumberField } from "./NumberField";

export interface TargetsDialogProps {
  /** null when nobody has chosen any yet: the form starts empty. */
  targets: Targets | null;
  /** For "Suggest"; null hides it. */
  weightKg: number | null;
  onSave: (targets: Targets) => void;
  /** Called once the dialog has gone, so the caller can place the focus. */
  onClose: () => void;
  /** A new plan needs a diet type too. Given, the dialog asks for it; null means not chosen yet. */
  diet?: { value: ClientDiet | null; onChange: (diet: ClientDiet) => void };
}

const DIETS = Object.keys(DIET_LABELS) as ClientDiet[];
const text = (n: number | null | undefined) => (n === null || n === undefined ? "" : formatAmount(n));

/** The day's targets. Calories are required; protein, carbs and fat can be left empty. */
export function TargetsDialog({ targets, weightKg, onSave, onClose, diet }: TargetsDialogProps) {
  const [open, setOpen] = useState(true);
  const [form, setForm] = useState<TargetsForm>({
    calories: text(targets?.calories), protein: text(targets?.protein), carbs: text(targets?.carbs), fats: text(targets?.fats),
  });
  const [checked, setChecked] = useState(false);
  const result = readTargets(form);
  const errors = checked && !result.ok ? result.errors : {};
  const noDiet = diet?.value === null;
  const suggested = suggestProtein(weightKg);
  const said = useLasted(result.ok ? targetsWarning(result.targets) : null);
  const set = (patch: Partial<TargetsForm>) => setForm((f) => ({ ...f, ...patch }));

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setChecked(true);
    if (!result.ok || noDiet) { focusFirstError(e.currentTarget); return; }
    onSave(result.targets);
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent onCloseAutoFocus={(e) => { e.preventDefault(); onClose(); }}>
        <DialogHeader>
          <DialogTitle>Daily targets</DialogTitle>
          <DialogDescription>
            {diet ? "The plan starts from these. Nothing is kept until you save them." : "The plan is compared with these. Changing them doesn't change any food."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="space-y-4">
          {diet ? (
            <div className="space-y-1.5">
              <Label htmlFor="new-plan-diet">Diet type</Label>
              <Select value={diet.value ?? ""} onValueChange={(v) => diet.onChange(v as ClientDiet)}>
                <SelectTrigger id="new-plan-diet" aria-invalid={checked && noDiet} aria-describedby={checked && noDiet ? "new-plan-diet-error" : undefined} className={checked && noDiet ? "border-danger" : undefined}>
                  <SelectValue placeholder="Choose" />
                </SelectTrigger>
                <SelectContent>{DIETS.map((d) => <SelectItem key={d} value={d}>{DIET_LABELS[d]}</SelectItem>)}</SelectContent>
              </Select>
              {checked && noDiet ? <p id="new-plan-diet-error" className="text-xs font-medium text-danger">Choose a diet type, so the diet warnings work.</p> : null}
            </div>
          ) : null}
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
          {/* Its place is kept, so Save doesn't move while the coach types. */}
          <p role="status" className="min-h-[2.5rem] text-sm font-medium text-warning">{said}</p>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Save targets</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
