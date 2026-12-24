import { useState } from "react";
import { format, isSameYear, parseISO } from "date-fns";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { SegmentedTabs } from "@/components/dash/SegmentedTabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ChartRow } from "@/lib/check-ins";

type Key = Exclude<keyof ChartRow, "date">;
interface Series { key: Key; name: string; value: (v: number) => string; colour: string; dash?: string; fade?: number }

const INK = "hsl(var(--chart-1))";
const CORAL = "hsl(var(--brand))";
const GREY = "hsl(var(--muted-foreground))";
const TICK = { fill: GREY, fontSize: 12 };
const score = (v: number) => `${v} out of 10`;

const VIEWS = [
  { id: "weight", label: "Weight", words: "Morning weight", series: [{ key: "weight", name: "Weight, kg", value: (v: number) => `${v} kg`, colour: INK }] },
  {
    id: "scores", label: "Scores", words: "Scores out of 10",
    series: [
      { key: "nutrition", name: "Nutrition, out of 10", value: score, colour: INK },
      { key: "performance", name: "Performance, out of 10", value: score, colour: CORAL },
      { key: "energy", name: "Energy, out of 10", value: score, colour: GREY, fade: 0.55 },
    ],
  },
  { id: "activity", label: "Activity", words: "Daily steps", series: [{ key: "steps", name: "Steps", value: (v: number) => `${v.toLocaleString("en-US")} steps`, colour: INK }] },
  {
    id: "wellness", label: "Wellness", words: "Sleep, stress, energy and water",
    series: [
      { key: "sleep", name: "Sleep, h", value: (v: number) => `${v} h`, colour: INK },
      { key: "stress", name: "Stress, out of 10", value: score, colour: CORAL },
      { key: "energy", name: "Energy, out of 10", value: score, colour: GREY, fade: 0.55 },
      { key: "water", name: "Water, l", value: (v: number) => `${v} l`, colour: GREY, dash: "5 4" },
    ],
  },
] satisfies { id: string; label: string; words: string; series: Series[] }[];

const short = (iso: string) => format(parseISO(iso), "d MMM");
const long = (iso: string) => format(parseISO(iso), isSameYear(parseISO(iso), new Date()) ? "EEE d MMM" : "EEE d MMM yyyy");

function Chart({ view, rows }: { view: (typeof VIEWS)[number]; rows: ChartRow[] }) {
  const series: Series[] = view.series;
  const filled = rows.filter((row) => series.some((s) => row[s.key] !== null));
  if (!filled.length) return <p className="flex h-[300px] items-center justify-center text-sm text-muted-foreground">Nothing entered in this period</p>;

  const weights = view.id === "weight" ? filled.map((row) => row.weight!) : [];
  const words = `${view.words}: ${filled.length} ${filled.length === 1 ? "day" : "days"} with entries, ${short(filled[0].date)} to ${short(filled[filled.length - 1].date)}`
    + (weights.length ? `, lowest ${Math.min(...weights)} kg, highest ${Math.max(...weights)} kg` : "");

  const axes = (
    <>
      <CartesianGrid vertical={false} stroke={GREY} strokeOpacity={0.4} />
      <XAxis dataKey="date" tick={TICK} tickLine={false} axisLine={false} tickFormatter={short} interval="preserveStartEnd" minTickGap={24} />
      <YAxis
        tick={TICK} tickLine={false} axisLine={false} width={view.id === "activity" ? 48 : 34} allowDecimals={false}
        // The weight fits the data; the rest starts at 0.
        tickFormatter={(v: number) => v.toLocaleString("en-US")} ticks={view.id === "scores" || (view.id === "wellness" && filled.every((row) => (row.sleep ?? 0) <= 10 && (row.water ?? 0) <= 10)) ? [0, 2, 4, 6, 8, 10] : undefined}
        domain={view.id === "weight" ? [(min: number) => Math.floor(min - 0.5), (max: number) => Math.ceil(max + 0.5)] : view.id === "activity" ? [0, "auto"] : [0, 10]}
      />
      <Tooltip
        cursor={view.id === "activity" ? { fill: GREY, fillOpacity: 0.1 } : { stroke: GREY, strokeOpacity: 0.4 }}
        content={({ active, payload }) => {
          const row = payload?.[0]?.payload as ChartRow | undefined;
          if (!active || !row) return null;
          const entered = series.filter((s) => row[s.key] !== null);
          return (
            <div className="rounded-md bg-popover px-3 py-2 text-xs text-popover-foreground shadow-float">
              <p className="font-semibold">{long(row.date)}</p>
              {entered.length ? entered.map((s) => <p key={s.key}>{series.length > 1 ? `${s.name.split(",")[0]}: ` : ""}{s.value(row[s.key]!)}</p>) : <p>Nothing entered</p>}
            </div>
          );
        }}
      />
    </>
  );

  return (
    <div>
      <div role="img" aria-label={words} className="h-[300px] w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          {view.id === "activity" ? (
            <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              {axes}
              <Bar dataKey="steps" fill={INK} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </BarChart>
          ) : (
            <LineChart data={rows} margin={{ top: 8, right: 14, bottom: 0, left: 0 }}>
              {axes}
              {series.map((s) => (
                <Line
                  key={s.key} type="linear" dataKey={s.key} stroke={s.colour} strokeOpacity={s.fade} strokeDasharray={s.dash} strokeWidth={2} isAnimationActive={false}
                  // Weight is read across the days without one; a score isn't.
                  connectNulls={view.id === "weight"} activeDot={{ r: 4, fill: s.colour }}
                  dot={view.id === "weight" && filled.length > 1 ? false : { r: 2, fill: s.colour, fillOpacity: s.fade, strokeWidth: 0 }}
                />
              ))}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
      {series.length > 1 ? (
        <ul aria-label="Legend" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {series.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <svg width="20" height="4" aria-hidden="true"><line x1="0" y1="2" x2="20" y2="2" stroke={s.colour} strokeOpacity={s.fade} strokeWidth="3" strokeDasharray={s.dash} /></svg>
              {s.name}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

interface CheckInTrendsChartProps {
  data: ChartRow[];
  heading: "h2" | "h3";
}

export function CheckInTrendsChart({ data, heading: Heading }: CheckInTrendsChartProps) {
  const [timeRange, setTimeRange] = useState("all");
  const [tab, setTab] = useState("weight");

  // One row per day, so the last N rows are the last N days.
  const rows = timeRange === "all" ? data : data.slice(-Number(timeRange));
  const view = VIEWS.find((v) => v.id === tab)!;

  return (
    <section className="rounded-lg bg-card p-5 shadow-raised" data-testid="card-checkin-trends">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Heading className="font-display text-lg font-medium leading-6 text-foreground">Check-in trends</Heading>
        <div className="w-[180px]">
          <Select value={timeRange} onValueChange={setTimeRange}>
            <SelectTrigger aria-label="Period">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All time</SelectItem>
              <SelectItem value="30">Last 30 days</SelectItem>
              <SelectItem value="14">Last 14 days</SelectItem>
              <SelectItem value="5">Last 5 days</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <SegmentedTabs
        ariaLabel="Trend" value={tab} onChange={setTab} className="mb-4"
        items={VIEWS.map((v) => ({ id: v.id, label: v.label, testId: `tab-${v.id}` }))}
      />
      <Chart view={view} rows={rows} />
    </section>
  );
}
