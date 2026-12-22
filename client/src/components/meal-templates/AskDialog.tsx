import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSettled } from "@/components/meal-builder/useSettled";

export interface Choice { label: string; onChoose: () => void; /** It replaces or throws something away. */ risky?: boolean; main?: boolean }

export interface AskDialogProps {
  title: string;
  children: ReactNode;
  /** The label of the way out that changes nothing. */
  cancel?: string;
  choices: Choice[];
  /** Called once the dialog has gone, before the choice that was made runs. */
  onClose: () => void;
}

/**
 * A question with one or two answers. It opens with no button focused, and risky answers can't be pressed for a moment: it may appear
 * just when the coach was about to press something else. The answer runs after the dialog has gone, so it can open the next one.
 */
export function AskDialog({ title, children, cancel = "Cancel", choices, onClose }: AskDialogProps) {
  const [open, setOpen] = useState(true);
  const settled = useSettled(open, title);
  const body = useRef<HTMLDivElement>(null);
  const chosen = useRef<Choice | null>(null);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        ref={body}
        tabIndex={-1}
        className="outline-none"
        onOpenAutoFocus={(e) => { e.preventDefault(); body.current?.focus(); }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          const choice = chosen.current;
          chosen.current = null;
          onClose();
          choice?.onChoose();
        }}
      >
        <DialogHeader>
          <DialogTitle className="break-words pr-4 leading-6">{title}</DialogTitle>
          <DialogDescription asChild><div className="flex flex-col gap-2 break-words">{children}</div></DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:flex-wrap sm:space-x-0">
          <Button variant="secondary" onClick={() => setOpen(false)}>{cancel}</Button>
          {choices.map((c) => (
            <Button key={c.label} variant={c.main ? "default" : "secondary"} disabled={c.risky && !settled} onClick={() => { chosen.current = c; setOpen(false); }} className="h-auto whitespace-normal text-center">
              {c.label}
            </Button>
          ))}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
