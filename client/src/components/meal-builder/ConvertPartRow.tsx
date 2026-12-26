import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { StatusChip } from "@/components/dash/StatusChip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { itemNutrients } from "@/lib/nutrition/compute";
import { doubtfulValues } from "@/lib/nutrition/food-checks";
import { changeAmount, changeUnit, chooseFood, partItem, setPartState, type ConvertPart } from "@/lib/nutrition/convert";
import { amountLabel, weightLabel } from "@/lib/nutrition/describe";
import { searchWords } from "@/lib/nutrition/legacy";
import { formatKcal } from "@/lib/nutrition/summary";
import type { MealItem, MealKey } from "@/lib/nutrition/types";
import { refusedQuantity, unitOptions } from "@/lib/nutrition/units";
import { AddFoodField } from "./AddFoodField";
import { PartWarnings, VerifiedMark } from "./FoodMarks";

export interface ConvertPartRowProps {
  part: ConvertPart;
  mealKey: MealKey;
  onChange: (next: ConvertPart) => void;
  /** The part is confirmed or skipped: the coach goes on to the next one. */
  onSettled: (next: ConvertPart) => void;
}

/** Puts the focus where an open part goes on: Confirm when it is complete, else its amount or its search field. */
export function focusPart(row: Element | null | undefined) {
  const target = row?.querySelector<HTMLElement>('[data-part="confirm"]:not(:disabled)') ?? row?.querySelector<HTMLElement>("input");
  target?.focus();
}

/** One part of a written meal: what the text says, and the food it becomes once the coach confirms it. */
export function ConvertPartRow({ part, mealKey, onChange, onSettled }: ConvertPartRowProps) {
  const [searching, setSearching] = useState(false);
  const titleId = useId();
  const row = useRef<HTMLLIElement>(null);
  const reopened = useRef(false);
  const { written, food, state } = part;
  const item = partItem(part);

  // The control that was used has gone, so the focus stays with this part.
  useEffect(() => {
    if (reopened.current) focusPart(row.current);
    reopened.current = false;
  });
  const settle = (to: "confirmed" | "skipped") => { setSearching(false); onSettled(setPartState(part, to)); };
  const reopen = (next: ConvertPart) => { reopened.current = true; setSearching(false); onChange(next); };

  return (
    <li ref={row} aria-labelledby={titleId} data-part-state={state} className="flex flex-col gap-2.5 rounded-md bg-secondary px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span id={titleId} className="break-words font-semibold text-foreground">{written.text}</span>
          {state === "skipped" ? null : <PartWarnings part={written} food={food} />}
        </span>
        {state === "skipped" ? <StatusChip tone="neutral" label="Skipped" dot={false} className="bg-card" /> : null}
        {state === "confirmed" ? <StatusChip tone="success" label="Confirmed" icon={<Check />} /> : null}
      </div>

      {state === "open" && (searching || !food) ? (
        <>
          {food ? null : <p className="text-xs text-muted-foreground">{part.note}</p>}
          <AddFoodField
            mealKey={mealKey}
            label={`Find a food for ${written.text}`}
            placeholder="Search for a food"
            icon="search"
            enterHint="Enter to choose"
            initialText={searching ? "" : searchWords(written.name)}
            autoFocus={searching}
            onPick={({ food: picked, unit, quantity, amountTyped }) => reopen(chooseFood(part, picked, amountTyped ? { unit, quantity } : null))}
          />
          <Actions>
            {searching && food ? <Button size="sm" variant="secondary" className="bg-card" onClick={() => reopen(part)}>Keep {food.name}</Button> : null}
            <Button size="sm" variant="secondary" className="bg-card" aria-label={`Skip ${written.text}`} onClick={() => settle("skipped")}>Skip</Button>
          </Actions>
        </>
      ) : null}

      {state === "open" && food && !searching ? (
        <>
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-foreground">
            {food.name}
            <VerifiedMark food={food} />
          </span>
          {doubtfulValues(food) ? <p className="text-xs font-medium text-warning">This food's values look wrong. Check them before you confirm.</p> : null}
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2.5">
            <Amount part={part} item={item} onChange={onChange} onEnter={() => { if (item) settle("confirmed"); }} />
            <Actions>
              <Button size="sm" data-part="confirm" aria-label={`Confirm ${written.text}`} disabled={!item} onClick={() => settle("confirmed")}>Confirm</Button>
              <Button size="sm" variant="secondary" className="bg-card" aria-label={`Change food for ${written.text}`} onClick={() => { setSearching(true); onChange(setPartState(part, "open")); }}>
                Change food
              </Button>
              <Button size="sm" variant="secondary" className="bg-card" aria-label={`Skip ${written.text}`} onClick={() => settle("skipped")}>Skip</Button>
            </Actions>
          </div>
        </>
      ) : null}

      {state !== "open" ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-muted-foreground">
            {state === "confirmed" && food && item ? <>{food.name}, <Values item={item} withAmount /></> : "It leaves the plan."}
          </span>
          <Button size="sm" variant="secondary" className="bg-card" aria-label={`Change ${written.text}`} onClick={() => reopen(setPartState(part, "open"))}>Change</Button>
        </div>
      ) : null}
    </li>
  );
}

const Actions = ({ children }: { children: ReactNode }) => <div className="flex min-h-10 flex-wrap items-center gap-2">{children}</div>;

function Values({ item, withAmount }: { item: MealItem; withAmount?: boolean }) {
  const weight = weightLabel(item);
  return (
    <span className="tabular-nums">
      {[withAmount ? amountLabel(item) : null, weight ? `= ${weight}` : null].filter(Boolean).join(" ")}
      {withAmount || weight ? " · " : ""}<span className="font-semibold text-foreground">{formatKcal(itemNutrients(item).calories)} kcal</span>
    </span>
  );
}

/** The amount and unit from the text. They stay empty, with the reason, when the text doesn't say them clearly. */
function Amount({ part, item, onChange, onEnter }: { part: ConvertPart; item: MealItem | null; onChange: (next: ConvertPart) => void; onEnter: () => void }) {
  const hintId = useId();
  const food = part.food!;
  const refused = refusedQuantity(part.amount, true);
  const hint = refused ?? (item ? null : [part.note, "Enter the amount and the unit."].filter(Boolean).join(" "));
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          data-part="amount"
          aria-label={`Amount of ${food.name}`}
          aria-invalid={!!refused}
          aria-describedby={hint ? hintId : undefined}
          placeholder="Amount"
          inputMode="decimal"
          autoComplete="off"
          value={part.amount}
          onChange={(e) => onChange(changeAmount(part, e.target.value))}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onEnter(); } }}
          className="h-10 w-24 rounded-full border-0 bg-card text-center font-display font-semibold tabular-nums shadow-raised placeholder:font-sans placeholder:font-normal dark:bg-sunken"
        />
        <Select value={part.unitId ?? ""} onValueChange={(id) => onChange(changeUnit(part, id))}>
          <SelectTrigger aria-label={`Unit for ${food.name}`} className="h-10 w-32 rounded-full border-0 bg-card shadow-raised dark:bg-sunken"><SelectValue placeholder="Unit" /></SelectTrigger>
          <SelectContent>{unitOptions(food).map((u) => <SelectItem key={u.id} value={u.id}>{u.label}</SelectItem>)}</SelectContent>
        </Select>
        {item ? <span className="text-xs text-muted-foreground"><Values item={item} /></span> : null}
      </div>
      {hint ? <p id={hintId} className={`text-xs ${refused ? "font-medium text-danger" : "text-muted-foreground"}`}>{hint}</p> : null}
    </div>
  );
}
