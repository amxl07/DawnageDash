import { type ReactNode, type Ref } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatAmount, formatKcal, targetNote, type TargetNote } from "@/lib/nutrition/summary";
import type { Nutrients, Targets } from "@/lib/nutrition/types";

const ink: Record<TargetNote["status"], string> = { on: "text-success", near: "text-warning", off: "text-danger", none: "text-muted-foreground" };
const fill: Record<TargetNote["status"], string> = { on: "bg-success", near: "bg-warning", off: "bg-danger", none: "bg-muted-foreground" };

function TargetBar({ label, planned, target, unit, extra }: { label: string; planned: number; target: number | null; unit: "kcal" | "g"; extra?: string | null }) {
  const { status, note, fill: length } = targetNote(planned, target, unit);
  const show = unit === "kcal" ? formatKcal : (n: number) => String(Math.round(n));
  return (
    <div className="flex flex-col gap-2" data-testid={`target-${label.toLowerCase()}`}>
      <div className="flex items-baseline justify-between">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular-nums">
          <span className="font-display text-[22px] font-semibold text-foreground">{show(planned)}</span>
          <span className="text-muted-foreground">{target === null ? (unit === "g" ? " g" : "") : ` / ${unit === "kcal" ? formatKcal(target) : `${formatAmount(target)} g`}`}</span>
        </span>
      </div>
      {target === null ? null : (
        <div className="relative h-3 rounded-full bg-sunken shadow-sunken" aria-hidden>
          <div className={cn("h-full rounded-full", fill[status])} style={{ width: `${(length * 100).toFixed(1)}%` }} />
          <span className="absolute -top-1 left-[87%] h-5 w-0.5 bg-foreground" />
        </div>
      )}
      <span className={cn("text-[13px] font-semibold", ink[status])}>{note}</span>
      {extra ? <span className="text-xs text-muted-foreground">{extra}</span> : null}
    </div>
  );
}

function MacroTile({ label, planned, target }: { label: string; planned: number; target: number | null }) {
  const { status, note } = targetNote(planned, target, "g");
  return (
    <div className="rounded-md bg-background p-3 shadow-sunken">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-display text-lg font-semibold tabular-nums text-foreground">
        {Math.round(planned)} g{target === null ? null : <span className="font-sans text-sm font-normal text-muted-foreground"> / {formatAmount(target)}</span>}
      </div>
      <div className={cn("text-xs", ink[status], status !== "none" && "font-semibold")}>{note}</div>
    </div>
  );
}

export interface TargetsPanelProps {
  planned: Nutrients;
  targets: Targets;
  /** Something to know about the calorie total, for example a meal it leaves out. */
  caloriesNote?: string | null;
  onEdit: () => void;
  onScale: () => void;
  editRef?: Ref<HTMLButtonElement>;
  scaleRef?: Ref<HTMLButtonElement>;
  /** Replaces the scale button's place while a preview is open, or shows the undo bar under it. */
  children?: ReactNode;
}

/** Planned against target, live. */
export function TargetsPanel({ planned, targets, caloriesNote, onEdit, onScale, editRef, scaleRef, children }: TargetsPanelProps) {
  return (
    <section aria-labelledby="targets-title" className="flex flex-col gap-4 rounded-lg bg-card p-[22px] text-sm shadow-raised">
      <div className="flex items-baseline justify-between">
        <h2 id="targets-title" className="font-display text-lg font-medium leading-6 text-foreground">Targets</h2>
        <button
          ref={editRef}
          type="button"
          onClick={onEdit}
          aria-label="Edit targets"
          className="rounded-sm font-semibold text-brand-ink underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Edit
        </button>
      </div>
      <TargetBar label="Calories" planned={planned.calories} target={targets.calories} unit="kcal" extra={caloriesNote} />
      <TargetBar label="Protein" planned={planned.protein} target={targets.protein} unit="g" />
      <div className="grid grid-cols-2 gap-2.5">
        <MacroTile label="Carbs" planned={planned.carbs} target={targets.carbs} />
        <MacroTile label="Fat" planned={planned.fats} target={targets.fats} />
      </div>
      <Button ref={scaleRef} onClick={onScale} className="h-[46px] bg-foreground text-card shadow-none">Scale to target</Button>
      {children}
    </section>
  );
}
