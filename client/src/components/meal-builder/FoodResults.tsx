import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { roundNutrients, itemNutrients } from "@/lib/nutrition/compute";
import { amountLabel } from "@/lib/nutrition/describe";
import { sourceLabel } from "@/lib/nutrition/food-source";
import type { FoodMatch } from "@/lib/nutrition/search";
import { formatKcal } from "@/lib/nutrition/summary";
import type { UsualFood } from "@/lib/nutrition/usage";
import { itemFromFood } from "@/lib/nutrition/units";
import { FoodWarnings, UnverifiedMark } from "./FoodMarks";

/** What a line in the open list does when picked. */
export type FoodOption =
  | { kind: "food"; match: FoodMatch }
  | { kind: "usual"; usual: UsualFood }
  | { kind: "all" }
  | { kind: "custom"; text: string };

export interface FoodResultsProps {
  id: string;
  options: FoodOption[];
  /** Index of the highlighted option, -1 for none. */
  active: number;
  onActive: (index: number) => void;
  onPick: (option: FoodOption) => void;
  /** Shown on the highlighted food: "Enter to add". */
  enterHint: string;
}

const optionId = (id: string, index: number) => `${id}-${index}`;
export const activeOptionId = (id: string, active: number) => (active >= 0 ? optionId(id, active) : undefined);

/** The list under a search field. It takes its own space, so it pushes the page down instead of covering it. */
export function FoodResults({ id, options, active, onActive, onPick, enterHint }: FoodResultsProps) {
  const chips = options[0]?.kind === "usual";
  const list = useRef<HTMLDivElement>(null);
  // A field near the bottom of the screen opens its list below the fold: bring it into view, then follow the arrow keys.
  useEffect(() => { list.current?.scrollIntoView({ block: "nearest" }); }, []);
  useEffect(() => {
    const el = list.current?.children[active];
    if (el && !el.matches(":hover")) el.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <div
      ref={list}
      id={id}
      role="listbox"
      aria-label={chips ? "Foods you use often here" : "Matching foods"}
      className={cn(chips ? "flex flex-wrap gap-2" : "flex max-h-[26rem] flex-col gap-0.5 overflow-y-auto")}
    >
      {options.map((option, index) => {
        const isActive = index === active;
        return (
          <div
            key={index}
            id={optionId(id, index)}
            role="option"
            aria-selected={isActive}
            onMouseDown={(e) => e.preventDefault()}   // keep the focus in the search field
            onMouseMove={(e) => {
              // Browsers also send a "move" when the list appears under a still mouse. That must not change what Enter adds.
              if ((e.movementX !== 0 || e.movementY !== 0) && !isActive && !chips) onActive(index);
            }}
            onClick={() => onPick(option)}
            className={cn(
              "cursor-pointer text-foreground",
              option.kind === "usual"
                ? cn("flex min-h-9 items-center gap-1.5 rounded-full bg-secondary px-3.5 text-sm font-medium hover:bg-brand-soft", isActive && "bg-brand-soft ring-2 ring-ring")
                : cn("flex min-h-11 flex-wrap items-center justify-between gap-x-2.5 rounded-sm px-3.5 py-2", isActive && "bg-brand-soft"),
            )}
          >
            <OptionBody option={option} hint={isActive ? enterHint : null} />
          </div>
        );
      })}
    </div>
  );
}

function OptionBody({ option, hint }: { option: FoodOption; hint: string | null }) {
  if (option.kind === "all") return <span className="font-semibold text-brand-ink">Show all foods</span>;
  if (option.kind === "custom") return <span className="font-semibold text-brand-ink">Add “{option.text}” as a custom food</span>;
  if (option.kind === "usual") {
    const { food, unit, quantity } = option.usual;
    return <>{food.name}<span className="text-xs font-normal text-muted-foreground">{amountLabel(itemFromFood(food, unit, quantity))}</span><FoodWarnings food={food} /></>;
  }
  const { food, unit, quantity, note } = option.match;
  const item = itemFromFood(food, unit, quantity);
  const n = roundNutrients(itemNutrients(item));
  const source = sourceLabel(food);
  return (
    <>
      <span className="flex min-w-0 flex-col">
        <span className="flex flex-wrap items-center gap-x-1.5 font-semibold">
          {food.name}
          {source ? <span className="text-xs font-medium text-muted-foreground"><span className="sr-only">Source: </span>{source}</span> : null}
          {food.verified
            ? <span className="text-xs font-medium text-success">verified</span>
            : <UnverifiedMark food={food} />}
          <FoodWarnings food={food} />
        </span>
        <span className="text-xs text-muted-foreground">
          {amountLabel(item)} · {formatKcal(n.calories)} kcal · P {n.protein.toFixed(1)} g
          {note ? <> · <span className="rounded-full bg-warning-soft px-1.5 font-medium text-warning">typed amount not used</span></> : null}
        </span>
      </span>
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </>
  );
}
