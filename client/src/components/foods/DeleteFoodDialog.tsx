import { useRef, useState } from "react";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { Food } from "@/lib/nutrition/types";

export function DeleteFoodDialog({ food, blocked, remove, onClosed }: {
  food: Food;
  /** Why nothing can be deleted right now, or null. */
  blocked: string | null;
  remove: (id: string) => Promise<void>;
  onClosed: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const sending = useRef(false);
  const confirm = async () => {
    if (sending.current || blocked) return;
    sending.current = true;
    setDeleting(true);
    setFailure(null);
    try {
      await remove(food.id);
      setOpen(false);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Unknown error");
    } finally {
      sending.current = false;
      setDeleting(false);
    }
  };
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!deleting) setOpen(next); }}>
      <AlertDialogContent onCloseAutoFocus={(event) => { event.preventDefault(); onClosed(); }}>
        <AlertDialogHeader>
          <AlertDialogTitle className="[overflow-wrap:anywhere]">Delete {food.name}?</AlertDialogTitle>
          <AlertDialogDescription>Plans that already use it keep it, but their diet and allergy warnings can then only go by its name.</AlertDialogDescription>
        </AlertDialogHeader>
        {blocked && !deleting ? <p role="status" className="text-sm text-muted-foreground">{blocked}</p> : null}
        {failure ? <p role="alert" className="rounded-md bg-danger-soft px-3 py-2.5 text-sm text-danger">Couldn't delete this food: {failure}</p> : null}
        <AlertDialogFooter className="gap-2 sm:space-x-0">
          <AlertDialogCancel disabled={deleting}>Keep it</AlertDialogCancel>
          {/* Not an AlertDialogAction, which would close the question before it is known to have worked. */}
          <Button type="button" variant="destructive" onClick={confirm} disabled={deleting} aria-disabled={!!blocked} className={blocked ? "opacity-50" : undefined}>
            {deleting ? "Deleting…" : "Delete food"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
