import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type KeyboardEvent } from "react";
import { Lock, LockOpen, X } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLasted } from "@/hooks/useLasted";
import { cn } from "@/lib/utils";
import { amountDoubt } from "@/lib/nutrition/amount-check";
import { foodChanged, itemNutrients } from "@/lib/nutrition/compute";
import { amountLabel, weightLabel } from "@/lib/nutrition/describe";
import { toggleLock } from "@/lib/nutrition/edit";
import { refreshItem } from "@/lib/nutrition/scale";
import { formatKcal, macroLine } from "@/lib/nutrition/summary";
import type { MealItem, MealKey } from "@/lib/nutrition/types";
import { convertQuantity, itemUnitOptions } from "@/lib/nutrition/units";
import { useBuilderFoods } from "./food-context";
import { FoodWarnings, VerifiedMark } from "./FoodMarks";
import { ItemMenu, type MealTarget } from "./ItemMenu";
import { QuantityField } from "./QuantityField";
import { ReplaceFoodDialog } from "./ReplaceFoodDialog";
import { ROW_KEYS_ID } from "./RowKeysHint";

const iconButton =
  "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none lg:w-8 xl:w-9 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring";

export interface ItemRowProps {
  item: MealItem;
  mealKey: MealKey;
  /** The day's calories: what one food may reach depends on them. */
  dayTarget: number;
  /** The other meals, for "Duplicate to another meal". */
  otherMeals: MealTarget[];
  onChange: (fn: (item: MealItem) => MealItem) => void;
  /** `by` says where the coach was, so focus lands on the matching control of the next row. */
  onRemove: (by: "button" | "keyboard") => void;
  onDuplicate: (to: MealKey) => void;
  onEnter: () => void;
  /** For a food that was just added: why it didn't start with the amount that was typed. */
  startNote?: string | null;
}

/**
 * One food in a meal. Tab goes quantity, unit, next row. The row's other controls (lock, ⋯, remove) are reached from the
 * unit with → and ←, so Tab stays quick.
 */
export const ItemRow = forwardRef<HTMLDivElement, ItemRowProps>(function ItemRow({ item, mealKey, dayTarget, otherMeals, onChange, onRemove, onDuplicate, onEnter, startNote }, ref) {
  const { byId, isLoading, failed } = useBuilderFoods();
  const [replacing, setReplacing] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => row.current!);
  const focusQuantity = () => row.current?.querySelector<HTMLElement>("[data-part=quantity]")?.focus();
  const refreshed = useRef(false);
  // After "Refresh numbers" the link is gone and the amount may be new: focus it once it is on the page.
  useEffect(() => {
    if (refreshed.current) focusQuantity();
    refreshed.current = false;
  });
  const food = byId.get(item.food_id);
  const gone = !food && !isLoading && !failed;
  const units = itemUnitOptions(item, food);
  const nutrients = itemNutrients(item);
  const weight = weightLabel(item);
  const locked = !!item.locked;
  const doubtful = useLasted(item.quantity) === item.quantity && amountDoubt(item, dayTarget) !== null;

  const onArrow = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.key !== "ArrowRight" && e.key !== "ArrowLeft") || !(e.target as HTMLElement).hasAttribute("data-row-stop")) return;
    const stops = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[data-row-stop]"));
    const next = stops[stops.indexOf(e.target as HTMLElement) + (e.key === "ArrowRight" ? 1 : -1)];
    if (next) {
      e.preventDefault();
      next.focus();
    }
  };

  return (
    <div
      ref={row}
      role="group"
      aria-label={item.food_name}
      onKeyDown={onArrow}
      data-testid="meal-item"
      className="flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-md bg-secondary py-2 pl-4 pr-2"
    >
      <div className="flex min-w-0 grow-[999] basis-[160px] flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-semibold text-foreground">
          {item.food_name}
          {food ? <VerifiedMark food={food} /> : null}
          {food?.hidden ? <span className="text-xs font-medium text-muted-foreground">no longer in the search</span> : null}
          <FoodWarnings food={food ?? { name: item.food_name, aliases: [], diet_tag: null }} />
        </span>
        {/* In the place of the macros, so the row keeps its height. */}
        {doubtful ? <span className="text-xs font-semibold text-warning">Check the amount</span> : <span className="text-xs tabular-nums text-muted-foreground">{macroLine(nutrients, 1)}</span>}
        {food && foodChanged(item, food) ? (
          <span className="text-xs text-muted-foreground">
            Food values updated ·{" "}
            <button
              type="button"
              onClick={() => {
                refreshed.current = true;
                onChange((it) => refreshItem(it, food));
              }}
              className="rounded-sm font-semibold text-brand-ink underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              Refresh numbers
            </button>
          </span>
        ) : null}
      </div>

      <div className="flex grow flex-wrap items-center gap-x-2 gap-y-2">
        <QuantityField
          item={item}
          valueText={amountLabel(item)}
          describedBy={ROW_KEYS_ID}
          startNote={startNote}
          onChange={(quantity) => onChange((it) => ({ ...it, quantity }))}
          onEnter={onEnter}
          onDeleteEmpty={() => onRemove("keyboard")}
        />
        <Select
          value={item.unit}
          onValueChange={(id) => {
            const to = units.find((u) => u.id === id);
            if (to) onChange((it) => convertQuantity(it, to));
          }}
        >
          <SelectTrigger
            data-row-stop
            data-row-keys
            aria-label={`Unit for ${item.food_name}`}
            aria-describedby={ROW_KEYS_ID}
            className="h-10 w-[108px] shrink-0 scroll-mb-20 rounded-full border-0 bg-card pl-3.5 pr-3 shadow-raised dark:bg-sunken xl:w-[116px]"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {units.map((u) => <SelectItem key={u.id} value={u.id}>{u.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <span className="min-w-[54px] shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground">{weight ? `= ${weight}` : ""}</span>
        <span className="ml-auto min-w-[62px] shrink-0 whitespace-nowrap text-right font-display font-semibold tabular-nums text-foreground" data-testid="item-kcal">
          {formatKcal(nutrients.calories)}<span className="font-sans text-xs font-normal text-muted-foreground"> kcal</span>
        </span>
        <span className="flex shrink-0">
          <button
            type="button"
            tabIndex={-1}
            data-row-stop
            aria-pressed={locked}
            aria-label={`Lock amount of ${item.food_name}`}
            title="Lock: Scale to target won't change it"
            onClick={() => onChange(toggleLock)}
            className={cn(iconButton, locked && "bg-foreground text-background hover:bg-foreground")}
          >
            {locked ? <Lock className="h-4 w-4" aria-hidden /> : <LockOpen className="h-4 w-4" aria-hidden />}
          </button>
          <ItemMenu
            foodName={item.food_name}
            locked={locked}
            meals={otherMeals}
            onReplace={() => setReplacing(true)}
            onDuplicate={onDuplicate}
            onToggleLock={() => onChange(toggleLock)}
            onRemove={() => onRemove("button")}
            className={iconButton}
          />
          <button
            type="button"
            tabIndex={-1}
            data-row-stop
            data-part="remove"
            aria-label={`Remove ${item.food_name}`}
            onClick={() => onRemove("button")}
            className={iconButton}
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </span>
      </div>
      {gone ? (
        <p className="basis-full text-xs font-medium text-warning">Not in the food list, so it can't be checked against the diet and allergies.</p>
      ) : null}
      {replacing ? (
        <ReplaceFoodDialog item={item} mealKey={mealKey} onReplace={(next) => onChange(() => next)} onClose={() => { setReplacing(false); focusQuantity(); }} />
      ) : null}
    </div>
  );
});
