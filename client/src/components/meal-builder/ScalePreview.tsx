import { useEffect, useId, useMemo, useRef, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { scalePreview } from "@/lib/nutrition/summary";
import type { Meal } from "@/lib/nutrition/types";

export interface ScalePreviewProps {
  title: string;
  /** The meals to scale: the whole day, or one meal. */
  meals: Meal[];
  /** null while the coach is still typing a target. */
  target: number | null;
  proteinTarget: number | null;
  /** A target field, for one meal. */
  children?: ReactNode;
  onApply: (meals: Meal[]) => void;
  onCancel: () => void;
  className?: string;
}

/** What scaling would do, food by food. It follows the plan while open, and nothing changes until Apply. */
export function ScalePreview({ title, meals, target, proteinTarget, children, onApply, onCancel, className }: ScalePreviewProps) {
  const titleId = useId();
  const section = useRef<HTMLElement>(null);
  const preview = useMemo(() => (target === null ? null : scalePreview(meals, target, proteinTarget)), [meals, target, proteinTarget]);
  const ready = !!preview && !preview.blocked;

  useEffect(() => {
    if (section.current && !section.current.contains(document.activeElement)) section.current.focus({ preventScroll: true });
    section.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const onKeyDown = (e: KeyboardEvent) => { if (e.key === "Escape") onCancel(); };

  return (
    <section
      ref={section}
      tabIndex={-1}
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
      className={cn("flex flex-col gap-3 rounded-lg bg-card p-5 text-sm shadow-float outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
    >
      <h2 id={titleId} className="font-display text-lg font-medium leading-6 text-foreground">{title}</h2>
      {children}
      {preview?.blocked ? <p className="text-muted-foreground">{preview.blocked}</p> : null}
      {preview && ready ? (
        <>
          <p className="text-muted-foreground" data-testid="scale-summary">{preview.summary}</p>
          <ul className="flex flex-col gap-1.5" aria-label="Amounts that change">
            {preview.changes.map((c) => (
              <li key={c.id} className="flex flex-wrap justify-between gap-x-2 rounded-sm bg-secondary px-3 py-2">
                <span className="font-semibold">{c.name}{c.meal ? <span className="font-normal text-muted-foreground"> · {c.meal}</span> : null}</span>
                <span className="ml-auto text-right tabular-nums"><span className="text-muted-foreground">{c.from}</span> → <span className="font-semibold">{c.to}</span>{c.check ? <span className="font-semibold text-warning"> · check</span> : null}</span>
              </li>
            ))}
          </ul>
          {preview.miss ? <p className="rounded-sm bg-warning-soft px-3 py-2.5 text-warning">{preview.miss}</p> : null}
          {preview.protein ? <p className="rounded-sm bg-warning-soft px-3 py-2.5 text-warning">{preview.protein}</p> : null}
          <p className="text-xs text-muted-foreground">
            Countable foods round to half or whole pieces. Gram and ml foods take up the rest. Locked foods don't change.
          </p>
        </>
      ) : null}
      <div className="flex gap-2.5">
        {ready || target === null ? (
          <Button className="flex-1" disabled={!ready} onClick={() => { if (preview) onApply(preview.meals); }}>Apply</Button>
        ) : null}
        <Button className="flex-1" variant="secondary" onClick={onCancel}>{ready || target === null ? "Cancel" : "Close"}</Button>
      </div>
    </section>
  );
}
