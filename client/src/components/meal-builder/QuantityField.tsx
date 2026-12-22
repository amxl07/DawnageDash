import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { formatAmount } from "@/lib/nutrition/summary";
import { parseQuantity, stepQuantity } from "@/lib/nutrition/units";
import type { MealItem } from "@/lib/nutrition/types";

export interface QuantityFieldProps {
  item: MealItem;
  /** Called with a valid amount only: never 0, never NaN. */
  onChange: (quantity: number) => void;
  /** Enter: go to the next row. */
  onEnter: () => void;
  /** Delete pressed in an already empty field. */
  onDeleteEmpty: () => void;
  /** The amount in words, for screen readers: "2 eggs". */
  valueText: string;
  /** The id of the text that explains the keys. */
  describedBy?: string;
}

/**
 * [− 2 +]. Typing changes the plan as you go. An emptied field holds the amount it had before, so clearing it and leaving
 * changes nothing. The − and + buttons are for the mouse: on the keyboard, ↑ and ↓ do the same.
 */
export function QuantityField({ item, onChange, onEnter, onDeleteEmpty, valueText, describedBy }: QuantityFieldProps) {
  const [text, setText] = useState<string | null>(null);   // what is being typed; null shows the plan's amount
  const settled = useRef(item.quantity);                   // the amount to go back to when the field is emptied
  const justFocused = useRef(false);

  const step = (direction: 1 | -1) => {
    const next = stepQuantity(item, direction);
    setText(null);
    settled.current = next;
    if (next !== item.quantity) onChange(next);
  };

  const type = (value: string) => {
    setText(value);
    const next = parseQuantity(value) ?? settled.current;
    if (next !== item.quantity) onChange(next);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      step(e.key === "ArrowUp" ? 1 : -1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      setText(null);
      onEnter();
    } else if (e.key === "Escape" && text !== null) {
      setText(null);
      if (settled.current !== item.quantity) onChange(settled.current);
    } else if (e.key === "Delete" && text?.trim() === "") {
      e.preventDefault();
      setText(null);
      onDeleteEmpty();
    }
  };

  return (
    <div className="flex h-10 items-center rounded-full bg-card shadow-raised focus-within:ring-2 focus-within:ring-ring dark:bg-sunken">
      <StepButton label={`Less ${item.food_name}`} side="left" onClick={() => step(-1)}>−</StepButton>
      <input
        data-part="quantity"
        role="spinbutton"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={`Amount of ${item.food_name}`}
        aria-valuenow={item.quantity}
        aria-valuetext={valueText}
        aria-describedby={describedBy}
        value={text ?? formatAmount(item.quantity)}
        onFocus={(e) => {
          settled.current = item.quantity;
          justFocused.current = true;
          e.currentTarget.select();
        }}
        onMouseUp={(e) => {
          // The click that focused the field keeps everything selected, so typing replaces the number.
          if (justFocused.current) e.preventDefault();
          justFocused.current = false;
        }}
        onChange={(e) => type(e.target.value)}
        onBlur={() => setText(null)}
        onKeyDown={onKeyDown}
        className="h-10 w-11 bg-transparent text-center font-display text-[15px] font-semibold tabular-nums text-foreground outline-none"
      />
      <StepButton label={`More ${item.food_name}`} side="right" onClick={() => step(1)}>+</StepButton>
    </div>
  );
}

function StepButton({ label, side, onClick, children }: { label: string; side: "left" | "right"; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      onClick={onClick}
      className={`h-10 w-9 text-lg leading-none text-foreground hover:bg-muted ${side === "left" ? "rounded-l-full" : "rounded-r-full"}`}
    >
      {children}
    </button>
  );
}
