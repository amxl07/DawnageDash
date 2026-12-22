import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { convertedMeal, convertSummary, matchingParts, setPartState, startConvert, type ConvertPart } from "@/lib/nutrition/convert";
import { MEAL_LABELS } from "@/lib/nutrition/summary";
import type { Food, LegacyMeal, Meal } from "@/lib/nutrition/types";
import { ConvertPartRow, focusPart } from "./ConvertPartRow";
import { useBuilderFoods } from "./food-context";

export interface LegacyMealConvertProps {
  meal: Meal;
  /** Called with the meal as foods once the dialog has gone. */
  onConvert: (converted: Meal) => void;
}

/** Turns a written meal into foods, part by part (spec §10.10). Nothing changes until every part is confirmed or skipped. */
export function LegacyMealConvert({ meal, onConvert }: LegacyMealConvertProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const converted = useRef<Meal | null>(null);
  const checked = useRef<CheckedParts | null>(null);   // closing the dialog keeps what was checked, for the next time
  const { foods, isLoading, failed, refetch } = useBuilderFoods();
  const label = MEAL_LABELS[meal.key];
  if (!meal.legacy) return null;

  return (
    <>
      <Button ref={button} data-part="convert" size="sm" variant="outline" className="self-start" aria-label={`Convert ${label.toLowerCase()} to items`} onClick={() => setOpen(true)}>
        Convert to items
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="flex max-h-[90vh] max-w-3xl flex-col"
          // A click beside the dialog must not throw away the parts already confirmed.
          onInteractOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => { if ((e.target as HTMLElement).getAttribute?.("aria-expanded") === "true") e.preventDefault(); }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const result = converted.current;
            converted.current = null;
            if (result) onConvert(result); else button.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Convert {label.toLowerCase()} to foods</DialogTitle>
            <DialogDescription>Check each part of the text: confirm the food and its amount, change it, or skip it.</DialogDescription>
          </DialogHeader>
          {failed ? (
            <p role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
              Couldn't load the food list.
              <Button size="sm" variant="outline" onClick={() => void refetch()}>Retry</Button>
            </p>
          ) : isLoading ? <p role="status" className="text-sm text-muted-foreground">Loading the food list…</p> : (
            <ConvertForm
              meal={meal}
              legacy={meal.legacy}
              foods={foods}
              label={label}
              checked={checked}
              onCancel={() => setOpen(false)}
              onApply={(parts) => { converted.current = convertedMeal(meal, parts); setOpen(false); }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The parts as the coach left them, and the text they came from. */
interface CheckedParts { text: string; parts: ConvertPart[] }
interface ConvertFormProps { meal: Meal; legacy: LegacyMeal; foods: Food[]; label: string; checked: MutableRefObject<CheckedParts | null>; onApply: (parts: ConvertPart[]) => void; onCancel: () => void }

function ConvertForm({ meal, legacy, foods, label, checked, onApply, onCancel }: ConvertFormProps) {
  const { diet, allergies, allergiesUnknown } = useBuilderFoods();
  const [parts, setParts] = useState(() => (checked.current?.text === legacy.description ? checked.current.parts : startConvert(legacy, foods)));
  useEffect(() => { checked.current = { text: legacy.description, parts }; }, [checked, legacy.description, parts]);
  const matches = matchingParts(parts, { diet, allergies, allergiesUnknown });
  const sum = convertSummary(legacy, parts);
  const list = useRef<HTMLUListElement>(null);
  const apply = useRef<HTMLButtonElement>(null);
  const goOn = useRef<number | null>(null);

  const change = (index: number, next: ConvertPart) => setParts((all) => all.map((p, i) => (i === index ? next : p)));

  const confirmMatches = () => {
    goOn.current = -1;   // then to the first part that is left
    setParts((all) => all.map((p, i) => (matches.includes(i) ? setPartState(p, "confirmed") : p)));
  };

  // After a part is settled, its buttons are gone: go to the next open part, or to the end.
  useEffect(() => {
    const from = goOn.current;
    if (from === null) return;
    goOn.current = null;
    const open = parts.map((p, i) => (p.state === "open" ? i : -1)).filter((i) => i >= 0);
    const next = open.find((i) => i > from) ?? open[0];
    if (next === undefined) apply.current?.focus();
    else focusPart(list.current?.children[next]);
  }, [parts]);

  return (
    // Confirming moves the focus on, so an Enter held a moment too long must not confirm the next part as well.
    <div className="flex min-h-0 flex-col gap-4 text-sm" onKeyDownCapture={(e) => { if (e.key === "Enter" && e.repeat) { e.preventDefault(); e.stopPropagation(); } }}>
      {parts.length === 0 ? <p className="rounded-md bg-secondary px-4 py-3 text-muted-foreground">Nothing is written here. {label} becomes an empty meal that you can add foods to.</p> : (
        <div className="-mx-2 flex min-h-0 flex-col gap-3 overflow-y-auto px-2 pb-1">
          <ul ref={list} aria-label={`Parts of ${label.toLowerCase()}`} className="flex flex-col gap-2">
            {parts.map((part, index) => (
              <ConvertPartRow
                key={index}
                part={part}
                mealKey={meal.key}
                onChange={(next) => change(index, next)}
                onSettled={(next) => { goOn.current = index; change(index, next); }}
              />
            ))}
          </ul>
          {/* After the last part, so the coach has passed every one of them. */}
          {matches.length > 0 ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <Button size="sm" variant="outline" onClick={confirmMatches}>Confirm {matches.length} {matches.length === 1 ? "match" : "matches"}</Button>
              <span className="text-xs text-muted-foreground">Same name as in the food list, and the amount is from the text.</span>
            </div>
          ) : null}
        </div>
      )}

      <div role="status" className="flex flex-col gap-1 rounded-md bg-background px-4 py-3 tabular-nums shadow-sunken">
        <Line label="As written" value={sum.before} />
        <Line label={sum.ready ? "As foods" : "As foods, so far"} value={sum.after} extra={sum.ready ? sum.difference : null} />
        {sum.warning ? <p className="mt-1 font-semibold text-warning">{sum.warning}</p> : null}
        {sum.skipped.length > 0 ? <p className="mt-1 font-medium text-warning">Leaves the plan: {sum.skipped.join(", ")}.</p> : null}
        {sum.left > 0 ? <p className="mt-1 text-xs text-muted-foreground">{sum.left === 1 ? "1 part is" : `${sum.left} parts are`} still to confirm or skip.</p> : null}
      </div>

      <DialogFooter className="gap-2 sm:space-x-0">
        <Button variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button ref={apply} disabled={!sum.ready} onClick={() => onApply(parts)}>Convert {label.toLowerCase()}</Button>
      </DialogFooter>
    </div>
  );
}

const Line = ({ label, value, extra }: { label: string; value: string; extra?: string | null }) => (
  <p className="flex flex-wrap justify-between gap-x-3">
    <span className="text-muted-foreground">{label}</span>
    <span className="font-semibold text-foreground">{value}{extra ? <span className="font-normal text-muted-foreground"> ({extra})</span> : null}</span>
  </p>
);
