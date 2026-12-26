import { forwardRef, useEffect, useId, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { foodCredit } from "@/lib/nutrition/food-source";
import type { FoodMatch } from "@/lib/nutrition/search";
import type { MealKey } from "@/lib/nutrition/types";
import { mostUsedFoods } from "@/lib/nutrition/usage";
import { useBuilderFoods } from "./food-context";
import { activeOptionId, FoodResults, type FoodOption } from "./FoodResults";
import { useFoodSearch } from "./useFoodSearch";

export interface AddFoodFieldProps {
  mealKey: MealKey;
  /** The field's accessible name: "Add food to Lunch". */
  label: string;
  placeholder?: string;
  /** Nothing is picked until Enter or a click. `amountTyped` says whether the coach typed the amount, or it is only the usual one. */
  onPick: (pick: Pick<FoodMatch, "food" | "unit" | "quantity"> & Partial<Pick<FoodMatch, "amountTyped" | "note">>) => void;
  /** Offers "Add … as a custom food" when given. */
  onCustom?: (text: string) => void;
  /** Shows the foods used most in this meal while the field is empty. */
  suggest?: boolean;
  autoFocus?: boolean;
  /** What to look for to begin with. */
  initialText?: string;
  icon?: "add" | "search";
  enterHint?: string;
}

/** One search field with its results in the page flow. Enter picks, ↑ and ↓ move, Escape closes. */
export const AddFoodField = forwardRef<HTMLInputElement, AddFoodFieldProps>(function AddFoodField(
  { mealKey, label, placeholder = "Add food — try “2 slices bread” or “chicken breast 150 g”", onPick, onCustom, suggest, autoFocus, initialText, icon = "add", enterHint = "Enter to add" }, ref,
) {
  const { foods, usage, diet, isLoading, failed, refetch } = useBuilderFoods();
  const search = useFoodSearch(mealKey, initialText);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [moved, setMoved] = useState<number | null>(null);   // the option the coach moved to; null follows the results

  const typed = search.settled.trim();
  const usual = useMemo(() => (suggest ? mostUsedFoods(usage, mealKey, foods, diet) : []), [suggest, usage, mealKey, foods, diet]);
  const credit = useMemo(() => foodCredit(foods), [foods]);
  const options: FoodOption[] = !open || isLoading || failed ? [] : !search.text.trim()
    ? usual.map((u) => ({ kind: "usual", usual: u }))
    : typed ? [
      ...search.results.map((match): FoodOption => ({ kind: "food", match })),
      ...(search.hiddenByDiet ? [{ kind: "all" } as const] : []),
      ...(onCustom ? [{ kind: "custom", text: typed } as const] : []),
    ] : [];
  // The first food is highlighted; with no match nothing is, so Enter can't open a form by surprise.
  const active = Math.min(moved ?? (options[0]?.kind === "food" ? 0 : -1), options.length - 1);

  const close = () => { setOpen(false); setMoved(null); };
  const reset = () => { search.clear(); close(); };

  const pick = (option: FoodOption) => {
    if (option.kind === "all") { search.showAll(); setMoved(null); return; }
    if (option.kind === "custom") { onCustom?.(option.text); close(); return; }
    onPick(option.kind === "food" ? option.match : option.usual);
    reset();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      if (options.length > 0) setMoved((active + (e.key === "ArrowDown" ? 1 : -1) + options.length + (active < 0 && e.key === "ArrowUp" ? 1 : 0)) % options.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (moved !== null && options[active]) pick(options[active]);
      else {
        const first = open && search.text.trim() ? search.current()[0] : undefined;
        if (first) pick({ kind: "food", match: first });
      }
    } else if (e.key === "Escape" && (open || search.text)) {
      // Closes the list first; a second Escape empties the field.
      e.preventDefault();
      if (open && options.length > 0) close(); else reset();
    }
  };

  // Closing the list moves everything below it. If that happened as soon as the mouse button goes down elsewhere, the
  // thing being clicked would slide away and the click would be lost, so the list waits until the click has landed.
  const wrapper = useRef<HTMLDivElement>(null);
  const pressingElsewhere = useRef(false);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { pressingElsewhere.current = !wrapper.current?.contains(e.target as Node); };
    const up = () => {
      if (!pressingElsewhere.current) return;
      pressingElsewhere.current = false;
      setTimeout(close);
    };
    // A finger that starts to scroll cancels the press: nothing was tapped, so the list stays.
    const cancel = () => { pressingElsewhere.current = false; };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", cancel, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", cancel, true);
    };
  }, [open]);

  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!pressingElsewhere.current && !e.currentTarget.contains(e.relatedTarget as Node | null)) close();
  };

  const Icon = icon === "add" ? Plus : Search;
  const expanded = options.length > 0;
  const showEmpty = open && !!typed && typed === search.text.trim() && !isLoading && !failed && search.results.length === 0;
  return (
    <div ref={wrapper} className="flex flex-col gap-2.5" onBlur={onBlur}>
      <label className="flex h-[46px] cursor-text items-center gap-2.5 rounded-full bg-background px-4 text-muted-foreground shadow-sunken focus-within:ring-2 focus-within:ring-ring">
        <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
        <input
          ref={ref}
          data-part="add-food"
          type="text"
          role="combobox"
          aria-label={label}
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={expanded ? listId : undefined}
          aria-activedescendant={expanded ? activeOptionId(listId, active) : undefined}
          autoComplete="off"
          autoFocus={autoFocus}
          value={search.text}
          placeholder={placeholder}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(e) => { search.setText(e.target.value); setOpen(true); setMoved(null); }}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 truncate bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
        />
      </label>
      <span role="status" className="sr-only">
        {open && typed && !isLoading && !failed ? `${search.results.length} ${search.results.length === 1 ? "food" : "foods"} found` : ""}
      </span>
      {open && isLoading ? <p className="px-4 text-xs text-muted-foreground">Loading the food list…</p> : null}
      {open && failed ? (
        <p className="flex items-center gap-2 px-4 text-sm text-danger">
          Couldn't load the food list.
          <button type="button" onClick={() => void refetch()} className="rounded-sm font-semibold underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">Retry</button>
        </p>
      ) : null}
      {expanded || showEmpty ? (
        <div className={cn(options[0]?.kind === "usual" ? "px-1" : "rounded-md bg-popover p-1.5 shadow-float")}>
          {options[0]?.kind === "usual" ? <p className="mb-2 px-0.5 text-xs font-medium text-muted-foreground">Often used here</p> : null}
          {showEmpty ? <p className="px-3.5 py-2 text-sm text-muted-foreground">No foods match “{typed}”.</p> : null}
          {expanded ? <FoodResults id={listId} options={options} active={active} onActive={setMoved} onPick={pick} enterHint={enterHint} /> : null}
          {credit && options[0]?.kind !== "usual" ? <p className="px-3.5 pb-1 pt-2 text-xs text-muted-foreground">{credit}</p> : null}
        </div>
      ) : null}
    </div>
  );
});
