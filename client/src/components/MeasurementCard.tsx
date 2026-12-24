import { Button } from "@/components/ui/button";
import { Edit2 } from "lucide-react";

interface MeasurementCardProps {
  date: string;
  /** Which entry this is, counting from 0 for the first: it is not a week. */
  weekNumber: number;
  measurements: {
    weight?: number;
    chest?: number;
    waist?: number;
    hip?: number;
    thigh?: number;
    arm?: number;
  };
  onEdit?: () => void;
}

const PARTS = [["chest", "Chest"], ["waist", "Waist"], ["hip", "Hips"], ["thigh", "Thighs"], ["arm", "Arms"]] as const;

export function MeasurementCard({ date, weekNumber, measurements, onEdit }: MeasurementCardProps) {
  return (
    <div className="rounded-lg bg-card p-5 shadow-raised" data-testid={`card-measurement-week-${weekNumber}`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-medium text-foreground">{date}</h3>
          {weekNumber === 0 && <p className="text-xs text-muted-foreground">First entry</p>}
        </div>
        {onEdit && (
          <Button variant="ghost" size="icon" className="text-muted-foreground" onClick={onEdit} aria-label={`Edit the measurements for ${date}`}>
            <Edit2 />
          </Button>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {measurements.weight !== undefined && (
          <div>
            <dt className="text-xs text-muted-foreground">Weight</dt>
            <dd className="font-display text-lg font-medium text-foreground" data-testid="text-weight-value">{measurements.weight} kg</dd>
          </div>
        )}
        {PARTS.map(([key, label]) => (
          <div key={key}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-display text-lg font-medium tabular-nums text-foreground">{measurements[key] ? `${measurements[key]} cm` : "–"}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
