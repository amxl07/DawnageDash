/** The questions the menu asks: the client's package, and whether to unassign them. */
import { useState } from "react";
import { format } from "date-fns";
import { PackageSelectDialog, type PackageType } from "@/components/PackageSelectDialog";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { useClientChanges } from "@/hooks/useClientChanges";
import { useToday } from "@/hooks/useToday";
import type { RosterEntry } from "@/lib/coach-roster";
import { programState, type ProgramState } from "@/lib/program-state";

interface Props {
  entry: RosterEntry;
  onClosed: () => void;
}

export function EditPackage({ entry, onClosed, save }: Props & { save: ReturnType<typeof useClientChanges>["savePackage"] }) {
  const [open, setOpen] = useState(true);
  const [saving, setSaving] = useState(false);
  const confirm = async (packageType: PackageType, duration: number, startDate?: string) => {
    setSaving(true);
    if (await save(entry, { package: packageType, duration, startDate })) setOpen(false);
    setSaving(false);
  };
  return (
    <PackageSelectDialog
      mode="edit"
      open={open}
      onOpenChange={setOpen}
      onConfirm={confirm}
      isLoading={saving}
      clientName={entry.name}
      initialPackage={entry.packageName.toLowerCase() as PackageType}
      initialDuration={entry.pkg.months ?? 3}
      initialStartDate={entry.pkg.startDate}
      onCloseAutoFocus={(event) => { event.preventDefault(); onClosed(); }}
    />
  );
}

const AGAIN = "Every coach finds them on Completed clients and can start them again with a new package.";
/** Where someone without a coach is listed goes by how far they are in the program. */
const WHERE_TO: Record<ProgramState, string> = {
  not_started: ", and other coaches can claim them.",
  starts_later: ", and other coaches can claim them.",
  running: `, and their package stops early. ${AGAIN}`,
  completed: `. ${AGAIN}`,
};

export function Unassign({ entry, onClosed, unassign }: Props & { unassign: ReturnType<typeof useClientChanges>["unassign"] }) {
  const [open, setOpen] = useState(true);
  const state = programState({ package_start_date: entry.pkg.startDate, package_duration: entry.pkg.months }, format(useToday(), "yyyy-MM-dd"));
  const [saving, setSaving] = useState(false);
  const confirm = async () => {
    setSaving(true);
    if (await unassign(entry)) setOpen(false);
    setSaving(false);
  };
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
      <AlertDialogContent onCloseAutoFocus={(event) => { event.preventDefault(); onClosed(); }}>
        <AlertDialogHeader>
          <AlertDialogTitle className="[overflow-wrap:anywhere]">Unassign {entry.name}?</AlertDialogTitle>
          <AlertDialogDescription className="[overflow-wrap:anywhere]">{entry.name} leaves your list{WHERE_TO[state]}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
          {/* Not an AlertDialogAction, which would close the question before it is known to have worked. */}
          <Button type="button" variant="destructive" onClick={confirm} disabled={saving}>{saving ? "Unassigning…" : "Unassign"}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
