import { format, parseISO } from "date-fns";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fullDate, PARTS, type MeasurementRow, type Part } from "@/lib/progress";

const GREY = "hsl(var(--muted-foreground))";
const TICK = { fill: GREY, fontSize: 12 };

const LOOK: Record<Part, { colour: string; dash?: string }> = {
  chest: { colour: "hsl(var(--chart-1))" },
  waist: { colour: "hsl(var(--brand))" },
  hips: { colour: GREY },
  thighs: { colour: GREY, dash: "6 4" },
  arms: { colour: "hsl(var(--chart-1))", dash: "2 4" },
};

/** `data`: oldest first. */
export function MeasurementProgressChart({ data, heading: Heading }: { data: MeasurementRow[]; heading: "h2" | "h3" }) {
  const points = data.map((row) => ({ ...row, at: parseISO(row.date).getTime() }));
  const parts = PARTS.filter((p) => data.some((row) => row[p.key] !== null));
  if (!parts.length) return null;
  const values = data.flatMap((row) => parts.flatMap((p) => row[p.key] ?? []));
  const low = Math.max(0, Math.floor((Math.min(...values) - 2) / 10) * 10);
  const high = Math.ceil((Math.max(...values) + 2) / 10) * 10;
  const yTicks = Array.from({ length: (high - low) / 10 + 1 }, (_, i) => low + i * 10);
  const words = `Measurements in cm, ${fullDate(data[0].date)} to ${fullDate(data[data.length - 1].date)}, ${data.length} ${data.length === 1 ? "entry" : "entries"}`;

  return (
    <section className="rounded-lg bg-card p-5 shadow-raised" data-testid="card-measurement-progress">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <Heading className="font-display text-lg font-medium leading-6 text-foreground">Measurement trends</Heading>
        <p className="text-xs text-muted-foreground">In cm</p>
      </div>
      <div role="img" aria-label={words} className="h-[300px] w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 24, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={GREY} strokeOpacity={0.4} />
            <XAxis
              type="number" dataKey="at" domain={["dataMin", "dataMax"]} ticks={points.map((p) => p.at)} interval="preserveStartEnd" minTickGap={24}
              tick={TICK} tickLine={false} axisLine={false} padding={{ left: 8 }} tickFormatter={(at: number) => format(at, "d MMM")}
            />
            <YAxis type="number" domain={[low, high]} ticks={yTicks} tick={TICK} tickLine={false} axisLine={false} width={34} />
            <Tooltip
              cursor={{ stroke: GREY, strokeOpacity: 0.4 }}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as MeasurementRow | undefined;
                return active && row ? (
                  <div className="rounded-md bg-popover px-3 py-2 text-xs text-popover-foreground shadow-float">
                    <p className="font-semibold">{fullDate(row.date)}</p>
                    {parts.map((p) => <p key={p.key}>{p.label}: {row[p.key] === null ? "–" : `${row[p.key]} cm`}</p>)}
                  </div>
                ) : null;
              }}
            />
            {parts.map((p) => (
              <Line
                key={p.key} type="linear" dataKey={p.key} stroke={LOOK[p.key].colour} strokeDasharray={LOOK[p.key].dash} strokeWidth={p.key === "waist" ? 2.5 : 2}
                isAnimationActive={false} activeDot={{ r: 4, fill: LOOK[p.key].colour }} dot={{ r: 2.5, fill: LOOK[p.key].colour, strokeWidth: 0 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ul aria-label="Legend" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-1.5">
            <svg width="20" height="4" aria-hidden="true"><line x1="0" y1="2" x2="20" y2="2" stroke={LOOK[p.key].colour} strokeWidth="3" strokeDasharray={LOOK[p.key].dash} /></svg>
            {p.label}
          </li>
        ))}
      </ul>
    </section>
  );
}
