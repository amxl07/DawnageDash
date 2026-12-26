import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { replaceFood } from "@/lib/nutrition/scale";
import { replaceSummary } from "@/lib/nutrition/summary";
import type { Food, MealItem, MealKey } from "@/lib/nutrition/types";
import { AddFoodField } from "./AddFoodField";
import { FoodWarnings } from "./FoodMarks";

export interface ReplaceFoodDialogProps {
  item: MealItem;
  mealKey: MealKey;
  onReplace: (next: MealItem) => void;
  /** Called once the dialog has gone; the row takes the focus back here. */
  onClose: () => void;
}

/** Swap a food for another with about the same calories. The protein difference shows before anything changes. */
export function ReplaceFoodDialog({ item, mealKey, onReplace, onClose }: ReplaceFoodDialogProps) {
  const [picked, setPicked] = useState<{ food: Food; next: MealItem } | null>(null);
  const [open, setOpen] = useState(true);
  const confirm = useRef<HTMLButtonElement>(null);
  const summary = picked ? replaceSummary(item, picked.next) : null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto"
        onCloseAutoFocus={(e) => { e.preventDefault(); onClose(); }}
        // While the results are open, Escape belongs to them (AddFoodField closes the list); the next one closes the dialog.
        onEscapeKeyDown={(e) => { if ((e.target as HTMLElement).getAttribute?.("aria-expanded") === "true") e.preventDefault(); }}
      >
        <DialogHeader>
          <DialogTitle>Replace {item.food_name}</DialogTitle>
          <DialogDescription>The new amount keeps the calories as close as it can.</DialogDescription>
        </DialogHeader>
        <AddFoodField
          mealKey={mealKey}
          label={`Find a food to replace ${item.food_name}`}
          placeholder="Search for a food"
          icon="search"
          enterHint="Enter to choose"
          autoFocus
          onPick={({ food, unit }) => {
            setPicked({ food, next: replaceFood(item, food, unit) });
            setTimeout(() => confirm.current?.focus());   // the button is enabled once the choice has rendered
          }}
        />
        {picked && summary ? (
          <div className="space-y-1 rounded-md bg-secondary px-4 py-3 text-sm" role="status">
            <p><span className="text-muted-foreground">{summary.from}</span> → <span className="font-semibold">{summary.to}</span></p>
            <p className="tabular-nums">{summary.calories}</p>
            <p className="font-semibold tabular-nums">{summary.protein}</p>
            {summary.check ? <p className="font-semibold text-warning">{summary.check}</p> : null}
            <p className="flex flex-wrap gap-1.5"><FoodWarnings food={picked.food} /></p>
          </div>
        ) : null}
        <DialogFooter className="gap-2 sm:space-x-0">
          <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
          <Button ref={confirm} disabled={!picked} onClick={() => { if (picked) onReplace(picked.next); setOpen(false); }}>Replace</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
