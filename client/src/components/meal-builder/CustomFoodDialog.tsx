import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildCustomFood, emptyCustomFood, type CustomFoodErrors, type CustomFoodForm } from "@/lib/nutrition/custom-food";
import type { DietTag, Food } from "@/lib/nutrition/types";
import { useBuilderFoods } from "./food-context";
import { focusFirstError, NumberField } from "./NumberField";

const DIETS: { id: DietTag; label: string }[] = [
  { id: "veg", label: "Vegetarian" }, { id: "vegan", label: "Vegan" }, { id: "egg", label: "Contains egg" }, { id: "non_veg", label: "Non-vegetarian" },
];
const NUMBERS = [["calories", "Calories", "kcal"], ["protein", "Protein", "g"], ["carbs", "Carbs", "g"], ["fats", "Fat", "g"]] as const;

export interface CustomFoodDialogProps {
  /** Filled in from the search field. */
  initialName: string;
  onSaved: (food: Food) => void;
  /** Called once the dialog has gone, so the caller can place the focus. */
  onClose: (saved: boolean) => void;
}

/** Adds a food to the coach's own list. It stays marked "unverified" until an admin has checked it. */
export function CustomFoodDialog({ initialName, onSaved, onClose }: CustomFoodDialogProps) {
  const { addCustomFood } = useBuilderFoods();
  const [open, setOpen] = useState(true);
  const [form, setForm] = useState<CustomFoodForm>(() => emptyCustomFood(initialName));
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const saved = useRef(false);

  const result = buildCustomFood(form);
  const errors: CustomFoodErrors = checked && !result.ok ? result.errors : {};
  const set = (patch: Partial<CustomFoodForm>) => setForm((f) => ({ ...f, ...patch }));

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setChecked(true);
    if (!result.ok) { focusFirstError(e.currentTarget); return; }
    if (saving) return;
    setSaving(true);
    setFailure(null);
    try {
      onSaved(await addCustomFood(result.input));
      saved.current = true;
      setOpen(false);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Unknown error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto" onCloseAutoFocus={(e) => { e.preventDefault(); onClose(saved.current); }}>
        <DialogHeader>
          <DialogTitle>Add a custom food</DialogTitle>
          <DialogDescription>It goes to your own food list, marked unverified until an admin has checked it.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="custom-food-name">Name</Label>
            <Input id="custom-food-name" value={form.name} onChange={(e) => set({ name: e.target.value })} aria-invalid={!!errors.name} aria-describedby={errors.name ? "custom-food-name-error" : undefined} autoComplete="off" />
            {errors.name ? <p id="custom-food-name-error" className="text-xs font-medium text-danger">{errors.name}</p> : null}
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">The numbers below are for</legend>
            <RadioGroup value={form.basis} onValueChange={(basis) => set({ basis: basis as CustomFoodForm["basis"] })} className="flex gap-5">
              <Label className="flex items-center gap-2"><RadioGroupItem value="100g" />100 g</Label>
              <Label className="flex items-center gap-2"><RadioGroupItem value="piece" />1 piece</Label>
            </RadioGroup>
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            {NUMBERS.map(([key, label, suffix]) => (
              <NumberField key={key} label={label} suffix={suffix} value={form[key]} onChange={(v) => set({ [key]: v })} error={errors[key]} />
            ))}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="custom-food-diet">Diet</Label>
            <Select value={form.diet} onValueChange={(diet) => set({ diet: diet as DietTag })}>
              <SelectTrigger id="custom-food-diet" aria-invalid={!!errors.diet} aria-describedby={errors.diet ? "custom-food-diet-error" : undefined}><SelectValue placeholder="Choose" /></SelectTrigger>
              <SelectContent>{DIETS.map((d) => <SelectItem key={d.id} value={d.id}>{d.label}</SelectItem>)}</SelectContent>
            </Select>
            {errors.diet ? <p id="custom-food-diet-error" className="text-xs font-medium text-danger">{errors.diet}</p> : null}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="custom-food-unit">Unit (optional)</Label>
              <Input id="custom-food-unit" value={form.unitLabel} placeholder="katori" onChange={(e) => set({ unitLabel: e.target.value })} aria-invalid={!!errors.unitLabel} aria-describedby={errors.unitLabel ? "custom-food-unit-error" : undefined} autoComplete="off" />
              {errors.unitLabel ? <p id="custom-food-unit-error" className="text-xs font-medium text-danger">{errors.unitLabel}</p> : null}
            </div>
            <NumberField label={form.basis === "piece" ? "Weight (optional)" : "Weight of one unit"} suffix="g" value={form.unitGrams} onChange={(unitGrams) => set({ unitGrams })} error={errors.unitGrams} />
          </div>
          {result.ok && result.warning ? <p className="rounded-md bg-warning-soft px-3 py-2.5 text-sm text-warning">{result.warning}</p> : null}
          {failure ? <p role="alert" className="rounded-md bg-danger-soft px-3 py-2.5 text-sm text-danger">Couldn't save this food: {failure}</p> : null}
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Add food"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
