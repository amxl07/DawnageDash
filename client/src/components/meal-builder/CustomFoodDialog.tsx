import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buildCustomFood, emptyCustomFood, type CustomFoodErrors, type CustomFoodForm } from "@/lib/nutrition/custom-food";
import { foodsNamed } from "@/lib/nutrition/legacy";
import type { Food } from "@/lib/nutrition/types";
import type { useFoods } from "@/hooks/useFoods";
import { BasisChoice, FoodFields, UnitFields } from "./FoodFields";
import { focusFirstError } from "./NumberField";

export interface CustomFoodDialogProps {
  /** The food list's own, so the dialog works in the builder and on the Food list page. */
  addCustomFood: ReturnType<typeof useFoods>["addCustomFood"];
  /** The food list, to say when it already has a food of this name. */
  foods: Food[];
  /** Filled in from the search field. */
  initialName: string;
  onSaved: (food: Food) => void;
  /** Called once the dialog has gone, so the caller can place the focus. */
  onClose: (saved: boolean) => void;
}

/** Adds a food to the coach's own list. It stays marked "unverified" until an admin has checked it. */
export function CustomFoodDialog({ addCustomFood, foods, initialName, onSaved, onClose }: CustomFoodDialogProps) {
  const [open, setOpen] = useState(true);
  const [form, setForm] = useState<CustomFoodForm>(() => emptyCustomFood(initialName));
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const saved = useRef(false);

  const result = buildCustomFood(form);
  const twin = form.name.trim() ? foodsNamed(form.name, foods).find((f) => !f.hidden) : undefined;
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
          <FoodFields
            form={form} errors={errors} set={set}
            base={<BasisChoice value={form.basis} onChange={(basis) => set({ basis })} />}
            units={<UnitFields form={form} errors={errors} set={set} weightLabel={form.basis === "piece" ? "Weight (optional)" : "Weight of one unit"} />}
          />
          {result.ok && result.warning ? <p className="rounded-md bg-warning-soft px-3 py-2.5 text-sm text-warning">{result.warning}</p> : null}
          {twin && !saving ? <p className="rounded-md bg-warning-soft px-3 py-2.5 text-sm text-warning">“{twin.name}” is already in the food list.</p> : null}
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
