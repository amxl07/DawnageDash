/** "This note isn't saved yet": asked before anything that would leave the page with a half-typed note. */
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

interface Props {
  open: boolean;
  name: string;
  /** What was typed is on its way to be saved: nothing is lost by leaving, and there may be nothing to decide soon. */
  saving: boolean;
  onStay: () => void;
  onLeave: () => void;
  /** Once the question is off the screen. */
  onClosed: () => void;
}

export function UnsavedNoteQuestion({ open, saving, name, onStay, onLeave, onClosed }: Props) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next) onStay(); }}>
      {/* "Keep writing" comes first, so it has the focus. */}
      <AlertDialogContent onCloseAutoFocus={(event) => { event.preventDefault(); onClosed(); }}>
        <AlertDialogHeader>
          <AlertDialogTitle>{saving ? "Still saving" : "This note isn't saved yet"}</AlertDialogTitle>
          <AlertDialogDescription className="[overflow-wrap:anywhere]">
            {saving
              ? `The note about ${name} is being saved, and you go on once it is. If you leave now and it fails, a message tells you.`
              : `What you've typed about ${name} is lost if you leave without saving.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{saving ? "Stay" : "Keep writing"}</AlertDialogCancel>
          <Button type="button" variant="ghost" className={saving ? undefined : "text-danger"} onClick={onLeave}>{saving ? "Leave now" : "Leave without saving"}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
