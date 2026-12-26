import { useEffect, useRef, useState, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "@/hooks/use-toast";
import { mealNutrients } from "@/lib/nutrition/compute";
import { addItem, changeItem, duplicateItem, removeItem, replaceMeal, setTitle } from "@/lib/nutrition/edit";
import { customFromQuery, type FoodMatch } from "@/lib/nutrition/search";
import { formatKcal, legacyNumbers, macroLine, MEAL_LABELS, shareOfDay } from "@/lib/nutrition/summary";
import type { Meal } from "@/lib/nutrition/types";
import { itemFromFood } from "@/lib/nutrition/units";
import { AddFoodField } from "./AddFoodField";
import { CustomFoodDialog } from "./CustomFoodDialog";
import { useBuilderFoods } from "./food-context";
import type { MealTarget } from "./ItemMenu";
import { ItemRow } from "./ItemRow";
import { LegacyMealCard } from "./LegacyMealCard";
import { MealScale } from "./MealScale";
import { MealTitle } from "./MealTitle";
import { UndoBar } from "./UndoBar";
import { useAfterMenu } from "./useAfterMenu";
import type { DraftEdits } from "./useDraftEdits";
import { useRowKeys } from "./useRowKeys";

export interface MealCardProps {
  meal: Meal;
  /** All five meals, for "Duplicate to another meal". */
  meals: Meal[];
  dayKcal: number;
  dayTarget: number;
  edits: DraftEdits;
  /** Shown on a written meal, under its text. */
  legacyAction?: ReactNode;
}

type Focus = { row: number; part: "quantity" | "remove" };

/** One meal of the day: title, totals, food rows and the field to add more. */
export function MealCard({ meal, meals, dayKcal, dayTarget, edits, legacyAction }: MealCardProps) {
  const label = MEAL_LABELS[meal.key];
  const { foods, addCustomFood } = useBuilderFoods();
  const nutrients = mealNutrients(meal);
  const written = meal.legacy ? legacyNumbers(meal.legacy) : null;
  const share = written && written.kcal === null ? null : shareOfDay(nutrients.calories, dayKcal);   // no share of an unknown amount
  const headingId = `meal-${meal.key}`;

  const rows = useRef<(HTMLDivElement | null)[]>([]);
  const addField = useRef<HTMLInputElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const nextFocus = useRef<Focus | null>(null);
  const added = useRef<{ row: number; note: string | null } | null>(null);   // what the row that was just added has to say
  const card = useRef<HTMLElement>(null);
  const undone = useRef(false);
  const menu = useAfterMenu();
  const rowKeys = useRowKeys(meal.items);
  const [scaling, setScaling] = useState(false);
  const [fieldKey, setFieldKey] = useState(0);   // a new key empties the add field once its text has become a food
  const [custom, setCustom] = useState<ReturnType<typeof customFromQuery> | null>(null);

  // A row that was just added, or that took the place of a removed one, gets the focus once it is on the page.
  useEffect(() => {
    const wanted = nextFocus.current;
    const row = wanted && rows.current[wanted.row];
    if (!wanted || !row) return;
    nextFocus.current = null;
    added.current = null;
    row.querySelector<HTMLElement>(`[data-part="${wanted.part}"]`)?.focus();
  });

  // Undoing a conversion brings the written meal back, and its button takes the focus.
  useEffect(() => {
    if (undone.current && meal.legacy) card.current?.querySelector<HTMLElement>('[data-part="convert"]')?.focus();
    undone.current = false;
  }, [meal]);

  const otherMeals: MealTarget[] = meals.filter((m) => m.key !== meal.key).map((m) => ({ key: m.key, label: MEAL_LABELS[m.key], disabled: !!m.legacy }));

  const add = ({ food, unit, quantity, note = null }: Pick<FoodMatch, "food" | "unit" | "quantity"> & Partial<Pick<FoodMatch, "note">>) => {
    added.current = { row: meal.items.length, note };
    nextFocus.current = { row: meal.items.length, part: "quantity" };
    edits.edit((d) => addItem(d, meal.key, itemFromFood(food, unit, quantity)));
  };

  const remove = (index: number, by: "button" | "keyboard") => {
    const left = meal.items.length - 1;
    if (left > 0) nextFocus.current = { row: Math.min(index, left - 1), part: by === "keyboard" ? "quantity" : "remove" };
    else if (by === "keyboard") addField.current?.focus();
    else menuButton.current?.focus();
    edits.edit((d) => removeItem(d, meal.key, index));
  };

  const goToNext = (index: number) => {
    const next = rows.current[index + 1]?.querySelector<HTMLElement>('[data-part="quantity"]');
    (next ?? addField.current)?.focus();
  };

  return (
    <section ref={card} aria-labelledby={headingId} data-testid={`meal-${meal.key}`} className="flex flex-col gap-2.5 rounded-lg bg-card p-4 text-sm shadow-raised xl:p-5">
      <header className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1 pb-1">
        <div className="flex min-w-0 grow-[999] flex-col gap-0.5">
          <h3 id={headingId} className="font-display text-xs font-semibold uppercase tracking-[0.8px] text-muted-foreground">{label}</h3>
          {meal.legacy ? null : <MealTitle meal={meal} label={label} onChange={(title) => edits.edit((d) => setTitle(d, meal.key, title))} />}
        </div>
        <div className="flex grow items-center justify-between gap-3 text-muted-foreground">
          <div className="flex flex-wrap items-baseline gap-x-3 tabular-nums">
            {share === null ? null : <span className="text-xs">{share}% of day</span>}
            {written ? null : <span>{macroLine(nutrients, 0)}</span>}
            <span className="font-display text-xl font-semibold text-foreground" data-testid="meal-kcal">
              {written && written.kcal === null ? <span className="text-base">Not listed</span> : (
                <>{written?.kcal ?? formatKcal(nutrients.calories)} <span className="text-[13px] font-normal text-muted-foreground">kcal</span></>
              )}
            </span>
          </div>
          {meal.legacy ? null : (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <button
                  ref={menuButton}
                  type="button"
                  aria-label={`More options for ${label}`}
                  className="-mr-1.5 flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" onCloseAutoFocus={menu.onCloseAutoFocus}>
                <DropdownMenuItem disabled={meal.items.length === 0} onSelect={() => menu.later(() => setScaling(true))}>Scale this meal to … kcal</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </header>

      {meal.legacy ? <LegacyMealCard legacy={meal.legacy} action={legacyAction} /> : (
        <>
          {meal.items.length === 0 ? <p className="rounded-md bg-secondary px-4 py-3 text-muted-foreground">No foods yet</p> : null}
          {meal.items.map((item, index) => (
            <ItemRow
              key={rowKeys[index]}
              ref={(el) => { rows.current[index] = el; }}
              item={item}
              mealKey={meal.key}
              dayTarget={dayTarget}
              startNote={added.current?.row === index ? added.current.note : null}
              otherMeals={otherMeals}
              onChange={(fn) => edits.edit((d) => changeItem(d, meal.key, index, fn))}
              onRemove={(by) => remove(index, by)}
              onDuplicate={(to) => {
                edits.edit((d) => duplicateItem(d, meal.key, index, to));
                toast({ title: `${item.food_name} copied to ${MEAL_LABELS[to].toLowerCase()}` });   // the other meal may be off screen
              }}
              onEnter={() => goToNext(index)}
            />
          ))}
          <AddFoodField key={fieldKey} ref={addField} mealKey={meal.key} label={`Add food to ${label}`} suggest onPick={add} onCustom={(text) => setCustom(customFromQuery(text))} />
        </>
      )}

      {scaling && !meal.legacy ? (
        <MealScale
          meal={meal}
          onCancel={() => { setScaling(false); menuButton.current?.focus(); }}
          onApply={(scaled) => {
            setScaling(false);
            const message = `${label} scaled to ${formatKcal(mealNutrients(scaled).calories)} kcal.`;
            edits.editWithUndo(meal.key, message, () => edits.edit((d) => replaceMeal(d, scaled)));
          }}
        />
      ) : null}
      {edits.undo?.scope === meal.key ? <UndoBar message={edits.undo.message} onUndo={() => { undone.current = true; edits.undoNow(); }} returnTo={menuButton} /> : null}

      {custom ? (
        <CustomFoodDialog
          addCustomFood={addCustomFood}
          foods={foods}
          initialName={custom.name}
          onSaved={(food) => { add({ food, ...custom.amountOf(food) }); setFieldKey((k) => k + 1); }}
          onClose={(saved) => {
            setCustom(null);
            if (!saved) addField.current?.focus();
          }}
        />
      ) : null}
    </section>
  );
}
