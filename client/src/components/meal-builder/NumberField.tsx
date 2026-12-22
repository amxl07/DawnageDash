import { forwardRef, useId, type KeyboardEvent, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { readNumber } from "@/lib/nutrition/numbers";
import { formatAmount } from "@/lib/nutrition/summary";
import { cn } from "@/lib/utils";

export interface NumberFieldProps {
  label: string;
  /** The text as typed; the parent checks it. */
  value: string;
  onChange: (value: string) => void;
  suffix: string;
  /** ↑ and ↓ move to the next multiple of this. */
  step?: number;
  error?: string;
  hint?: ReactNode;
  placeholder?: string;
  className?: string;
}

/** A labelled number box used by the builder's dialogs. Text input, so a half-typed or empty value is never turned into 0. */
export const NumberField = forwardRef<HTMLInputElement, NumberFieldProps>(function NumberField(
  { label, value, onChange, suffix, step, error, hint, placeholder, className }, ref,
) {
  const id = useId();
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!step || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const now = readNumber(value) ?? 0;
    const next = e.key === "ArrowUp" ? Math.floor(now / step + 1e-9) * step + step : Math.ceil(now / step - 1e-9) * step - step;
    onChange(formatAmount(Math.max(step, next)));
  };
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          ref={ref}
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          className={cn("pr-14 tabular-nums", error && "border-danger")}
        />
        <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm text-muted-foreground" aria-hidden>{suffix}</span>
      </div>
      {error ? <p id={`${id}-error`} className="text-xs font-medium text-danger">{error}</p> : null}
      {hint}
    </div>
  );
});

/** After a refused submit: moves to the first field with an error, once the errors are on the page. */
export function focusFirstError(form: HTMLFormElement) {
  setTimeout(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
}
