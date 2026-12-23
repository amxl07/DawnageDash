/** The questions the menu asks: the client's package, and whether to unassign them. */
import { useState } from "react";
import { PackageSelectDialog, type PackageType } from "@/components/PackageSelectDialog";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { useClientChanges } from "@/hooks/useClientChanges";
import type { RosterEntry } from "@/lib/coach-roster";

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

export function Unassign({ entry, onClosed, unassign }: Props & { unassign: ReturnType<typeof useClientChanges>["unassign"] }) {
  const [open, setOpen] = useState(true);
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
          <AlertDialogDescription className="[overflow-wrap:anywhere]">{entry.name} leaves your list, and other coaches can claim them.</AlertDialogDescription>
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
