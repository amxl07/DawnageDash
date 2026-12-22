import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DIET_LABELS, formatKcal } from "@/lib/nutrition/summary";
import type { MealPlanDraft } from "@/lib/nutrition/types";
import type { Base } from "@/lib/plan-base";
import { shortDate } from "@/lib/short-date";
import { PlanOutline } from "./PlanOutline";
import { useSettled } from "./useSettled";

/** What a coach has to know before their changes replace a plan they didn't start from (T12-21). */
export const newerNote = (from: Base, publishedAt: string): string =>
  from === undefined ? `These changes may be older than the published plan, which is from ${shortDate(publishedAt)}.`
    : `${from === null ? "A plan was published" : "This plan was published again"} on ${shortDate(publishedAt)}, after you started these changes.`;

export interface NewerPlanNoticeProps {
  note: string;
  /** What is published now. */
  published: MealPlanDraft;
  onKeep: () => void;
  onTakePublished: () => void;
}

/** Stands under the header until the coach has chosen. Publishing is off that long. */
export function NewerPlanNotice({ note, published, onKeep, onTakePublished }: NewerPlanNoticeProps) {
  const [looking, setLooking] = useState(false);
  const chosen = useRef<(() => void) | null>(null);
  const seeButton = useRef<HTMLButtonElement>(null);
  const settled = useSettled(true, note);   // it pushes the page down, so a press may be meant for what was here
  const choose = (choice: () => void) => { chosen.current = choice; setLooking(false); };
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warning-soft py-2.5 pl-5 pr-3 text-sm font-medium text-warning">
      <span className="min-w-0 grow basis-[280px]">{note} Publishing yours replaces it.</span>
      <span className="flex flex-wrap gap-2">
        <Button ref={seeButton} size="sm" variant="outline" disabled={!settled} onClick={() => setLooking(true)}>See the published plan</Button>
        <Button size="sm" variant="outline" disabled={!settled} onClick={onKeep}>Keep my changes</Button>
      </span>
      <Dialog open={looking} onOpenChange={setLooking}>
        <DialogContent
          className="flex max-h-[90vh] max-w-2xl flex-col text-sm"
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const choice = chosen.current;
            chosen.current = null;
            if (choice) choice(); else seeButton.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>The published plan</DialogTitle>
            <DialogDescription>{DIET_LABELS[published.dietType]}, for {formatKcal(published.targets.calories)} kcal a day. This is what the client sees now.</DialogDescription>
          </DialogHeader>
          <div tabIndex={0} role="region" aria-label="Meals of the published plan" className="-mx-1 flex min-h-0 flex-col gap-4 overflow-y-auto rounded-md px-1 outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <PlanOutline plan={published} />
          </div>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button variant="secondary" onClick={() => choose(onTakePublished)}>Use the published plan</Button>
            <Button onClick={() => choose(onKeep)}>Keep my changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
