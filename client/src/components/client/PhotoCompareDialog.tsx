import { useState } from "react";
import { format, parseISO } from "date-fns";
import { ProgressPhoto } from "@/components/client/ProgressPhoto";
import { SegmentedTabs } from "@/components/dash/SegmentedTabs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ANGLES, type Angle, type PhotoSet } from "@/lib/progress";

interface PhotoCompareDialogProps {
  ownerId: string;
  name: string | null;
  /** Newest first, two or more. */
  sets: PhotoSet[];
  week: (date: string) => string;
}

/** Two sets side by side, one angle at a time. It opens on the first and the latest. */
export function PhotoCompareDialog(props: PhotoCompareDialogProps) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary">Compare</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92vh] w-[calc(100%-1.5rem)] max-w-2xl grid-cols-[minmax(0,1fr)] overflow-y-auto rounded-xl p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{props.name ? `Compare ${props.name}'s photos` : "Compare photos"}</DialogTitle>
          <DialogDescription>Choose two sets and an angle.</DialogDescription>
        </DialogHeader>
        <Comparison {...props} />
      </DialogContent>
    </Dialog>
  );
}

/** Mounted with the dialog, so each opening starts from the same choice. */
function Comparison({ ownerId, sets, week }: PhotoCompareDialogProps) {
  const [ids, setIds] = useState([sets[sets.length - 1].id, sets[0].id]);
  const [angle, setAngle] = useState<Angle>("front");
  const chosen = ids.map((id, i) => sets.find((s) => s.id === id) ?? sets[i ? 0 : sets.length - 1]);
  const label = ANGLES.find((a) => a.angle === angle)!.label;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {["From", "To"].map((side, i) => (
          <div key={side} className="min-w-0 space-y-1">
            <span id={`compare-${side}`} className="text-xs text-muted-foreground">{side}</span>
            <Select value={chosen[i].id} onValueChange={(id) => setIds(ids.map((old, n) => (n === i ? id : old)))}>
              <SelectTrigger aria-labelledby={`compare-${side}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sets.map((s) => <SelectItem key={s.id} value={s.id}>{week(s.date)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
      <SegmentedTabs ariaLabel="Angle" value={angle} onChange={(id) => setAngle(id as Angle)} items={ANGLES.map((a) => ({ id: a.angle, label: a.label }))} />
      <div className="grid grid-cols-2 gap-3">
        {chosen.map((set, i) => (
          <figure key={i} className="min-w-0">
            <ProgressPhoto reference={set.photos.find((p) => p.angle === angle)!.reference} ownerId={ownerId} label={label} date={format(parseISO(set.date), "d MMM")} />
            <figcaption className="mt-1.5 text-center text-xs font-medium text-foreground">{week(set.date)}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
