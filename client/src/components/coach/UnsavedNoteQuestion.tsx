/** "This note isn't saved yet": asked before anything that would leave the page with a half-typed note. */
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

interface Props {
  open: boolean;
  name: string;
  onStay: () => void;
  onLeave: () => void;
  /** Once the question is off the screen. */
  onClosed: () => void;
}

export function UnsavedNoteQuestion({ open, name, onStay, onLeave, onClosed }: Props) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next) onStay(); }}>
      {/* "Keep writing" comes first, so it has the focus. */}
      <AlertDialogContent onCloseAutoFocus={(event) => { event.preventDefault(); onClosed(); }}>
        <AlertDialogHeader>
          <AlertDialogTitle>This note isn't saved yet</AlertDialogTitle>
          <AlertDialogDescription className="[overflow-wrap:anywhere]">What you've typed about {name} is lost if you leave without saving.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep writing</AlertDialogCancel>
          <Button type="button" variant="ghost" className="text-danger" onClick={onLeave}>Leave without saving</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
