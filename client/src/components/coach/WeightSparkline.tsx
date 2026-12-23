import type { RosterEntry } from "@/lib/coach-roster";
import { weightText } from "@/lib/roster-view";
import { cn } from "@/lib/utils";

const [WIDTH, HEIGHT, PAD] = [60, 26, 3];

function Sparkline({ points }: { points: RosterEntry["weight"]["points"] }) {
  const days = points.map((p) => Date.parse(p.date));
  const kgs = points.map((p) => p.kg);
  const [from, span] = [days[0], days[days.length - 1] - days[0]];
  const [low, range] = [Math.min(...kgs), Math.max(...kgs) - Math.min(...kgs)];
  const at = points.map((p, i) => [
    PAD + (span ? (days[i] - from) / span : i / (points.length - 1)) * (WIDTH - 2 * PAD),
    range ? PAD + (1 - (p.kg - low) / range) * (HEIGHT - 2 * PAD) : HEIGHT / 2,
  ]);
  const [x, y] = at[at.length - 1];
  return (
    <svg aria-hidden="true" width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="shrink-0">
      <polyline points={at.map((point) => point.join(",")).join(" ")} fill="none" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" className="stroke-foreground" />
      <circle cx={x} cy={y} r="2.5" className="fill-brand" />
    </svg>
  );
}

/** The weight of the last 30 days: the line and how much it changed. One weighing is not a trend. */
export function WeightTrend({ weight, className }: { weight: RosterEntry["weight"]; className?: string }) {
  if (weight.change30d === null) return <span className="block text-xs leading-4 text-muted-foreground min-[1440px]:whitespace-nowrap min-[1440px]:text-sm">Not enough data</span>;
  return (
    <span className={cn("flex items-center gap-2", className)}>
      <Sparkline points={weight.points} />
      <span className="whitespace-nowrap font-display text-sm font-semibold tabular-nums">{weightText(weight.change30d)}</span>
    </span>
  );
}
