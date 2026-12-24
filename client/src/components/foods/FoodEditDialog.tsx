/** "Edit food": the add form's fields filled from the row, plus the units editor for admins. Only what changed is saved. */
import { useRef, useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { FoodFields, UnitFields } from "@/components/meal-builder/FoodFields";
import { focusFirstError, NumberField } from "@/components/meal-builder/NumberField";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buildEdit, editForm, emptyUnit, unitMode, type FoodEditForm, type UnitRow } from "@/lib/nutrition/food-edit";
import { baseAmount, flagWords, unitWords, type CheckedList } from "@/lib/nutrition/food-page";
import type { Food } from "@/lib/nutrition/types";
import { isMassUnit } from "@/lib/nutrition/units";
import { cn } from "@/lib/utils";

export interface FoodEditDialogProps {
  /** As it was when the dialog was opened. */
  food: Food;
  admin: boolean;
  list: CheckedList;
  /** Why nothing can be saved right now (the list is being read, or couldn't be), or null. */
  blocked: string | null;
  save: (food: Food, patch: Record<string, unknown>) => Promise<void>;
  onClosed: () => void;
}

export function FoodEditDialog({ food, admin, list, blocked, save, onClosed }: FoodEditDialogProps) {
  const [open, setOpen] = useState(true);
  const [form, setForm] = useState<FoodEditForm>(() => editForm(food));
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const sending = useRef(false);

  const result = buildEdit(food, form, { admin, list });
  const errors: Record<string, string> = checked && !result.ok ? result.errors : {};
  const set = (patch: Partial<FoodEditForm>) => setForm((f) => ({ ...f, ...patch }));
  const mode = unitMode(food, admin);
  const unit = food.serving_unit;
  const noSize = !!food.missing?.includes("serving_size");
  const words = result.ok && result.unverified ? `It will no longer be verified: ${result.unverified}` : flagWords(result.ok ? result.next : food).join(" ");

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setChecked(true);
    if (!result.ok) { focusFirstError(e.currentTarget); return; }
    if (sending.current || blocked) return;
    if (Object.keys(result.patch).length === 0) { setOpen(false); return; }
    sending.current = true;
    setSaving(true);
    setFailure(null);
    try {
      await save(food, result.patch);
      setOpen(false);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Unknown error");
    } finally {
      sending.current = false;
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto" onCloseAutoFocus={(e) => { e.preventDefault(); onClosed(); }}>
        <DialogHeader>
          <DialogTitle className="leading-6 [overflow-wrap:anywhere]">Edit {food.name}</DialogTitle>
          <DialogDescription>Plans already saved keep their numbers.</DialogDescription>
        </DialogHeader>
        {!admin && food.verified ? (
          <p className="rounded-md bg-warning-soft px-3 py-2.5 text-sm text-warning">An admin has checked this food. After your change it needs checking again.</p>
        ) : null}
        <form onSubmit={submit} noValidate className="space-y-4">
          <FoodFields
            form={form} errors={errors} set={set}
            // A food's numbers stay for the amount they were given for: no 100 g or 1 piece choice here.
            base={noSize ? (
              <NumberField label="The numbers below are for" suffix={unit} value={form.size} onChange={(size) => set({ size })} error={errors.size} />
            ) : (
              <p className="text-sm font-medium">The numbers below are for {baseAmount(food.serving_size, unit)}</p>
            )}
            units={mode === "rows" ? <UnitsEditor food={food} rows={form.units} errors={errors} onChange={(units) => set({ units })} />
              : mode === "one" ? (
                <UnitFields form={form} errors={errors} set={set}
                  weightLabel={unit === "ml" ? "Amount in one unit" : isMassUnit(unit) ? "Weight of one unit" : "Weight (optional)"} suffix={unit === "ml" ? "ml" : "g"} />
              ) : (
                <p className="text-sm text-muted-foreground">Units: {unitWords(food)}. They stay as they are; an admin can change them.</p>
              )}
          />
          {words ? <p className="rounded-md bg-warning-soft px-3 py-2.5 text-sm text-warning">{words}</p> : null}
          {blocked && !saving ? <p role="status" className="text-sm text-muted-foreground">{blocked}</p> : null}
          {failure ? <p role="alert" className="rounded-md bg-danger-soft px-3 py-2.5 text-sm text-danger">Couldn't save this food: {failure}</p> : null}
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving} aria-disabled={!!blocked} className={blocked ? "opacity-50" : undefined}>{saving ? "Saving…" : "Save changes"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function UnitsEditor({ food, rows, errors, onChange }: { food: Food; rows: UnitRow[]; errors: Record<string, string>; onChange: (rows: UnitRow[]) => void }) {
  const unit = food.serving_unit;
  const mass = isMassUnit(unit);
  // "pieces", "scoops", "slices": what a unit of a counted food is made of.
  const counted = baseAmount(2, unit).replace(/^2 /, "");
  // Rows are keyed by a number of their own, so removing one doesn't hand its boxes to the next.
  const next = useRef(rows.length);
  const [keys, setKeys] = useState(() => rows.map((_, i) => i));
  const list = useRef<HTMLDivElement>(null);

  const add = () => {
    setKeys((k) => [...k, next.current++]);
    onChange([...rows, emptyUnit()]);
    setTimeout(() => list.current?.querySelector<HTMLElement>("fieldset:last-of-type input")?.focus());
  };
  const remove = (i: number) => {
    setKeys((k) => k.filter((_, at) => at !== i));
    onChange(rows.filter((_, at) => at !== i));
    setTimeout(() => list.current?.querySelector<HTMLElement>("button[data-add-unit]")?.focus());
  };
  const change = (i: number, patch: Partial<UnitRow>) => onChange(rows.map((row, at) => (at === i ? { ...row, ...patch } : row)));

  return (
    <div ref={list} className="space-y-3">
      <p className="text-sm font-medium">Units</p>
      {rows.map((row, i) => (
        <fieldset key={keys[i]} className="space-y-3 rounded-md bg-secondary p-3">
          <legend className="sr-only">Unit {i + 1}</legend>
          <div className="grid grid-cols-2 gap-3">
            {(["label", "plural"] as const).map((field) => (
              <div key={field} className="space-y-1.5">
                <Label htmlFor={`unit-${keys[i]}-${field}`}>{field === "label" ? "Name" : "Plural"}</Label>
                <Input id={`unit-${keys[i]}-${field}`} value={row[field]} onChange={(e) => change(i, { [field]: e.target.value })} autoComplete="off"
                  placeholder={field === "label" ? "katori" : "katoris"} aria-invalid={!!errors[`units.${i}.${field}`]}
                  aria-describedby={errors[`units.${i}.${field}`] ? `unit-${keys[i]}-${field}-error` : undefined} />
                {errors[`units.${i}.${field}`] ? <p id={`unit-${keys[i]}-${field}-error`} className="text-xs font-medium text-danger">{errors[`units.${i}.${field}`]}</p> : null}
              </div>
            ))}
          </div>
          <div className={cn("grid grid-cols-2 gap-3", !mass && "sm:grid-cols-3")}>
            <NumberField label={mass ? `Amount in ${unit}` : `How many ${counted}`} suffix={mass ? unit : "×"} value={row.amount} onChange={(amount) => change(i, { amount })} error={errors[`units.${i}.amount`]} />
            {/* In grams the amount is the weight, and for ml no weight is asked. */}
            {mass ? null : <NumberField label="Weight in g" suffix="g" value={row.grams} onChange={(grams) => change(i, { grams })} error={errors[`units.${i}.grams`]} />}
            <NumberField label="Step (optional)" suffix="×" value={row.step} placeholder="0.5" onChange={(step) => change(i, { step })} error={errors[`units.${i}.step`]} />
          </div>
          <Button type="button" variant="ghost" size="sm" className="min-h-11 text-danger sm:min-h-9" aria-label={`Remove unit ${row.label.trim() || i + 1}`} onClick={() => remove(i)}>
            <Trash2 aria-hidden />Remove
          </Button>
        </fieldset>
      ))}
      <Button type="button" variant="secondary" size="sm" className="min-h-11 sm:min-h-9" data-add-unit onClick={add}>Add a unit</Button>
    </div>
  );
}
