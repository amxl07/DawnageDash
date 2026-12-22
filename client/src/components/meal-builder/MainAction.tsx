import { forwardRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface MainActionProps { label: string; /** Shown instead while it is on its way. */ busyLabel: string; busy: boolean; disabled: boolean; onClick: () => void }

/**
 * The header's main button ("Publish to Priya", "Save template"). It stays focusable while it can't be used, so the keyboard doesn't
 * lose its place, and it is always as wide as its longer label, so nothing beside it moves when the work ends.
 */
export const MainAction = forwardRef<HTMLButtonElement, MainActionProps>(function MainAction({ label, busyLabel, busy, disabled, onClick }, ref) {
  const off = busy || disabled;
  return (
    <Button ref={ref} aria-disabled={off} onClick={() => { if (!off) onClick(); }} className={off ? "cursor-default opacity-50 shadow-none" : undefined}>
      <span className="grid [&>span]:col-start-1 [&>span]:row-start-1">
        <span className={cn(busy && "invisible")}>{label}</span>
        <span className={cn(!busy && "invisible")}>{busyLabel}</span>
      </span>
    </Button>
  );
});
