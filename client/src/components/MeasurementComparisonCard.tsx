interface ComparisonData {
  current: {
    date: string;
    weight?: number;
    chest: number;
    waist: number;
    hip: number;
    thigh: number;
    arm: number;
  };
  start: {
    date: string;
    weight?: number;
    chest: number;
    waist: number;
    hip: number;
    thigh: number;
    arm: number;
  };
}

interface MeasurementComparisonCardProps {
  data: ComparisonData;
}

const PARTS = [["chest", "Chest"], ["waist", "Waist"], ["hip", "Hips"], ["thigh", "Thighs"], ["arm", "Arms"]] as const;

/** No colour for up or down: whether a change is good depends on the goal. 0 is a part that wasn't entered. */
function changeWords(current: number, start: number): string {
  if (!current || !start) return "Not measured both times";
  const change = Math.round((current - start) * 10) / 10;
  return change === 0 ? "No change" : `${change < 0 ? "−" : "+"}${Math.abs(change)} cm`;
}

const cm = (value: number) => (value ? `${value} cm` : "–");

export function MeasurementComparisonCard({ data }: MeasurementComparisonCardProps) {
  return (
    <section className="rounded-lg bg-card p-5 shadow-raised" data-testid="card-measurement-comparison">
      <h2 className="font-display text-lg font-medium text-foreground">Progress comparison</h2>
      <p className="mb-4 text-xs text-muted-foreground">First entry {data.start.date} · latest {data.current.date}</p>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {PARTS.map(([key, label]) => (
          <div key={key} className="rounded-md bg-sunken p-4 shadow-sunken">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd>
              <span className="block font-display text-2xl font-medium tabular-nums text-foreground">{cm(data.current[key])}</span>
              <span className="block text-xs text-muted-foreground">Start {cm(data.start[key])}</span>
              <span className="mt-1 block text-sm font-semibold text-foreground">{changeWords(data.current[key], data.start[key])}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
