/** The fields of a food, for "Add a custom food" and for editing one. */
import type { ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CustomFoodForm } from "@/lib/nutrition/custom-food";
import { DIET_OPTIONS } from "@/lib/nutrition/food-page";
import type { DietTag } from "@/lib/nutrition/types";
import { NumberField } from "./NumberField";

const NUMBERS = [["calories", "Calories", "kcal"], ["protein", "Protein", "g"], ["carbs", "Carbs", "g"], ["fats", "Fat", "g"]] as const;

interface FieldsProps {
  form: CustomFoodForm;
  errors: Partial<Record<keyof CustomFoodForm, string>>;
  set: (patch: Partial<CustomFoodForm>) => void;
}

function TextError({ id, children }: { id: string; children?: string }) {
  return children ? <p id={id} className="text-xs font-medium text-danger">{children}</p> : null;
}

/** Name, what the numbers are for (`base`), the numbers, the diet, and the units. */
export function FoodFields({ form, errors, set, base, units }: FieldsProps & { base: ReactNode; units: ReactNode }) {
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor="custom-food-name">Name</Label>
        <Input id="custom-food-name" value={form.name} onChange={(e) => set({ name: e.target.value })} aria-invalid={!!errors.name} aria-describedby={errors.name ? "custom-food-name-error" : undefined} autoComplete="off" />
        <TextError id="custom-food-name-error">{errors.name}</TextError>
      </div>
      {base}
      <div className="grid grid-cols-2 gap-3">
        {NUMBERS.map(([key, label, suffix]) => (
          <NumberField key={key} label={label} suffix={suffix} value={form[key]} onChange={(v) => set({ [key]: v })} error={errors[key]} />
        ))}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="custom-food-diet">Diet</Label>
        <Select value={form.diet} onValueChange={(diet) => set({ diet: diet as DietTag })}>
          <SelectTrigger id="custom-food-diet" aria-invalid={!!errors.diet} aria-describedby={errors.diet ? "custom-food-diet-error" : undefined}><SelectValue placeholder="Choose" /></SelectTrigger>
          <SelectContent>{DIET_OPTIONS.map((d) => <SelectItem key={d.id} value={d.id}>{d.label}</SelectItem>)}</SelectContent>
        </Select>
        <TextError id="custom-food-diet-error">{errors.diet}</TextError>
      </div>
      {units}
    </>
  );
}

export function BasisChoice({ value, onChange }: { value: CustomFoodForm["basis"]; onChange: (basis: CustomFoodForm["basis"]) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">The numbers below are for</legend>
      <RadioGroup value={value} onValueChange={(basis) => onChange(basis as CustomFoodForm["basis"])} className="flex gap-5">
        <Label className="flex items-center gap-2"><RadioGroupItem value="100g" />100 g</Label>
        <Label className="flex items-center gap-2"><RadioGroupItem value="piece" />1 piece</Label>
      </RadioGroup>
    </fieldset>
  );
}

/** One household unit: its name, and its weight (or, for a food measured in ml, how much it holds). */
export function UnitFields({ form, errors, set, weightLabel, suffix = "g" }: FieldsProps & { weightLabel: string; suffix?: string }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="space-y-1.5">
        <Label htmlFor="custom-food-unit">Unit (optional)</Label>
        <Input id="custom-food-unit" value={form.unitLabel} placeholder="cup" onChange={(e) => set({ unitLabel: e.target.value })} aria-invalid={!!errors.unitLabel} aria-describedby={errors.unitLabel ? "custom-food-unit-error" : undefined} autoComplete="off" />
        <TextError id="custom-food-unit-error">{errors.unitLabel}</TextError>
      </div>
      <NumberField label={weightLabel} suffix={suffix} value={form.unitGrams} onChange={(unitGrams) => set({ unitGrams })} error={errors.unitGrams} />
    </div>
  );
}
