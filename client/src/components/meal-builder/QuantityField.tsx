import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { formatAmount } from "@/lib/nutrition/summary";
import { parseQuantity, refusedQuantity, stepQuantity } from "@/lib/nutrition/units";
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
  /** Why the food didn't start with the amount that was typed for it. It stays until the coach has looked at the amount. */
  startNote?: string | null;
}

/** How long "Still 60 g. The most is 9,999." stays after leaving the field. */
const NOTE_MS = 6000;

/**
 * [− 2 +]. Typing changes the plan as you go. An emptied field holds the amount it had when typing began, so clearing it
 * and leaving changes nothing. The − and + buttons are for the mouse: on the keyboard, ↑ and ↓ do the same.
 */
export function QuantityField({ item, onChange, onEnter, onDeleteEmpty, valueText, describedBy, startNote = null }: QuantityFieldProps) {
  // What is being typed, and the amount to go back to when it is emptied. null shows the plan's amount.
  const [typing, setTyping] = useState<{ text: string; from: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [first] = useState(startNote);
  const [start, setStart] = useState(first);
  const input = useRef<HTMLInputElement>(null);
  const justFocused = useRef(false);

  // Whenever the amount changes other than by typing (arrow keys, "Refresh numbers"), it is selected again, so the next
  // digit replaces it instead of joining it.
  useLayoutEffect(() => {
    if (!typing && document.activeElement === input.current) input.current?.select();
  }, [item.quantity, typing]);

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), NOTE_MS);
    return () => clearTimeout(timer);
  }, [note]);

  const step = (direction: 1 | -1) => {
    const next = stepQuantity(item, direction);
    setTyping(null);
    setNote(null);
    setStart(null);
    if (next !== item.quantity) onChange(next);
  };

  const type = (text: string) => {
    const from = typing?.from ?? item.quantity;
    setTyping({ text, from });
    setNote(null);
    setStart(null);
    const next = parseQuantity(text) ?? from;
    if (next !== item.quantity) onChange(next);
  };

  /** Stops typing. An amount that wasn't taken has already gone back, so say so. */
  const settle = () => {
    const refused = typing && refusedQuantity(typing.text);
    if (refused) setNote(`Still ${valueText}. ${refused}`);
    else if (start) setNote(start);
    setStart(null);
    setTyping(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      step(e.key === "ArrowUp" ? 1 : -1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      settle();
      onEnter();
    } else if (e.key === "Escape" && typing) {
      setTyping(null);
      if (typing.from !== item.quantity) onChange(typing.from);
    } else if (e.key === "Delete" && typing?.text.trim() === "") {
      e.preventDefault();
      setTyping(null);
      onDeleteEmpty();
    }
  };

  const message = (typing && refusedQuantity(typing.text, true)) || note || start;
  const soft = message !== null && message === first;   // a warning, not a refusal
  return (
    <div className="relative flex h-10 items-center rounded-full bg-card shadow-raised focus-within:ring-2 focus-within:ring-ring dark:bg-sunken">
      <StepButton label={`Less ${item.food_name}`} side="left" onClick={() => step(-1)}>−</StepButton>
      <input
        ref={input}
        data-part="quantity"
        data-row-keys
        role="spinbutton"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={`Amount of ${item.food_name}`}
        aria-valuenow={item.quantity}
        aria-valuetext={valueText}
        aria-describedby={describedBy}
        aria-invalid={!!typing && refusedQuantity(typing.text, true) !== null}
        value={typing?.text ?? formatAmount(item.quantity)}
        onFocus={(e) => {
          justFocused.current = true;
          e.currentTarget.select();
        }}
        onMouseUp={(e) => {
          // The click that focused the field keeps everything selected, so typing replaces the number.
          if (justFocused.current) e.preventDefault();
          justFocused.current = false;
        }}
        onChange={(e) => type(e.target.value)}
        onBlur={settle}
        onKeyDown={onKeyDown}
        className="h-10 w-11 scroll-mb-20 bg-transparent text-center font-display text-[15px] font-semibold tabular-nums text-foreground outline-none"
      />
      <StepButton label={`More ${item.food_name}`} side="right" onClick={() => step(1)}>+</StepButton>
      {/* Floats under the field, so the row never moves while the coach is typing or clicking. */}
      <span
        role="status"
        className={!message ? "sr-only" : soft
          ? "absolute left-0 top-full z-10 mt-1 w-max max-w-[min(24rem,calc(100vw-5rem))] rounded-md bg-warning-soft px-2.5 py-1 text-xs font-medium text-warning shadow-float"
          : "absolute left-0 top-full z-10 mt-1 whitespace-nowrap rounded-full bg-danger-soft px-2.5 text-xs font-medium leading-6 text-danger"}
      >
        {message}
      </span>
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
