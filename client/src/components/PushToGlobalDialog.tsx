import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface PushToGlobalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  isPending: boolean;
  templateLabel: string;
  /** There are changes that aren't saved: the copy is made from what was saved. */
  unsaved: boolean;
  returnFocus: () => void;
}

export function PushToGlobalDialog({ open, onOpenChange, onConfirm, isPending, templateLabel, unsaved, returnFocus }: PushToGlobalDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-h-[90vh] overflow-y-auto" onCloseAutoFocus={(e) => { e.preventDefault(); returnFocus(); }}>
        <AlertDialogHeader>
          <AlertDialogTitle>Share a copy with all coaches?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="flex flex-col gap-2 [overflow-wrap:anywhere]">
              <p>Every coach can use “{templateLabel}”. Clients on this level, type, category and number of days who have no plan of their own may see it in the app.</p>
              <p>A shared template with the same name, level, type, category and number of days is replaced. Yours stays as it is.{unsaved ? " Unsaved changes aren't shared: save them first." : ""}</p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} disabled={isPending}>Share a copy</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
