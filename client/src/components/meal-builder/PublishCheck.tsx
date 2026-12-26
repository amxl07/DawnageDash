import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { confirmDoubts, confirmedDoubts } from "@/lib/meal-checked-store";
import { toAsk, type Doubt } from "@/lib/nutrition/plan-checks";
import type { MealPlanDraft } from "@/lib/nutrition/types";
import { DoubtList, goToDoubt, usePlanDoubts } from "./ToCheck";
import { useSettled } from "./useSettled";

export interface PublishCheckProps {
  draft: MealPlanDraft;
  clientId: string;
  coachId: string;
  /** First name, or null when the client has no name on file. */
  name: string | null;
  publish: (over?: boolean) => Promise<boolean>;
  children: (checked: {
    /** Publishes, after asking about what is probably a mistake. */
    onPublish: () => void;
    /** What is asked, for a question that already stands between the coach and publishing. */
    doubts: () => Doubt[];
    /** The answer to that question: publish it as it is. */
    publishAnyway: (over: boolean) => Promise<boolean>;
  }) => ReactNode;
}

/** "Check before you publish": the last moment in which a wrong amount costs nothing. What the coach has confirmed isn't asked again. */
export function PublishCheck({ draft, clientId, coachId, name, publish, children }: PublishCheckProps) {
  const doubts = usePlanDoubts(draft);
  const [asked, setAsked] = useState<Doubt[]>([]);
  const [open, setOpen] = useState(false);
  const back = useRef<Doubt | null>(null);      // where the coach goes when they don't publish
  const pressed = useRef<HTMLElement | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const settled = useSettled(open, null);

  const ask = () => toAsk(doubts, confirmedDoubts(clientId, coachId));
  const publishAnyway = (over: boolean) => {
    confirmDoubts(clientId, coachId, doubts);
    return publish(over);
  };
  const onPublish = () => {
    const now = ask();
    if (now.length === 0) { void publishAnyway(false); return; }
    pressed.current = document.activeElement as HTMLElement | null;
    back.current = now.find((d) => d.where) ?? null;
    setAsked(now);
    setOpen(true);
  };

  return (
    <>
      {children({ onPublish, doubts: ask, publishAnyway })}
      <Dialog open={open} onOpenChange={setOpen}>
        {/* The focus starts on the dialog: the Enter that asked for this must not answer it too. */}
        <DialogContent
          ref={body}
          tabIndex={-1}
          className="outline-none"
          onOpenAutoFocus={(e) => { e.preventDefault(); body.current?.focus(); }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (!back.current || !goToDoubt(back.current)) pressed.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Check before you publish</DialogTitle>
            <DialogDescription>{name ?? "Your client"} will see the plan like this.</DialogDescription>
          </DialogHeader>
          <DoubtList doubts={asked} />
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button variant="secondary" disabled={!settled} onClick={() => { back.current = null; setOpen(false); void publishAnyway(false); }}>Publish anyway</Button>
            <Button onClick={() => setOpen(false)}>Go back</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
