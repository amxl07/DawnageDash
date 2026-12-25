/** The pictures the admin's pages share. */
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";

export const INK = "hsl(var(--chart-1))";
export const CORAL = "hsl(var(--brand))";
export const GREY = "hsl(var(--muted-foreground))";
export const TICK = { fill: GREY, fontSize: 12 };
export const GRID = { stroke: GREY, strokeOpacity: 0.4 };

export function Tip({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div className="rounded-md bg-popover px-3 py-2 text-xs text-popover-foreground shadow-float">
      <p className="font-semibold">{title}</p>
      {lines.map((line) => <p key={line}>{line}</p>)}
    </div>
  );
}

export function Legend({ items }: { items: { name: string; colour: string; line?: boolean }[] }) {
  return (
    <ul aria-label="Legend" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((item) => (
        <li key={item.name} className="flex items-center gap-1.5">
          <svg width="16" height="10" aria-hidden="true">
            <rect x="0" y={item.line ? 3.5 : 0} width="16" height={item.line ? 3 : 10} rx="1.5" fill={item.colour} />
          </svg>
          {item.name}
        </li>
      ))}
    </ul>
  );
}

/** One bar cut into parts, with each part named, counted and shared out below it. */
export function StackedBar({ parts }: { parts: { name: string; count: number; share: number; fill: string }[] }) {
  return (
    <>
      <div aria-hidden="true" className="flex h-4 w-full gap-0.5 overflow-hidden rounded-full">
        {parts.map((p) => <span key={p.name} className={cn("h-full", p.fill)} style={{ width: `${p.share}%` }} />)}
      </div>
      <ul className="space-y-2 text-sm tabular-nums">
        {parts.map((p) => (
          <li key={p.name} className="flex items-center gap-2">
            <span aria-hidden="true" className={cn("h-3 w-3 shrink-0 rounded-full", p.fill)} />
            {p.name} {p.count} · {p.share}%
          </li>
        ))}
      </ul>
    </>
  );
}

export interface CoachBarRow { coachId: string; name: string }
export interface CoachSeries<T> { key: keyof T & string; name: string; colour: string; value: (row: T) => number | null }

/** Two percentages for each coach, side by side. A coach without one has no bar there, and "–" in words. */
export function CoachBars<T extends CoachBarRow>({ rows, series, label, onView }: {
  rows: T[];
  series: CoachSeries<T>[];
  /** What the chart shows, for those who can't see it: each coach's numbers follow. */
  label: string;
  onView?: (coachId: string) => void;
}) {
  const nameOf = (id: string) => rows.find((r) => r.coachId === id)?.name ?? "";
  const words = (row: T) => series.map((s) => `${s.name}: ${s.value(row) === null ? "–" : `${s.value(row)}%`}`);
  return (
    <>
      <Legend items={series} />
      <div role="img" aria-label={`${label}. ${rows.map((row) => `${row.name}. ${words(row).join(", ")}`).join(". ")}`}
        className="w-full min-w-0" style={{ height: Math.max(180, rows.length * 56 + 32) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barGap={2} barSize={14}>
            <CartesianGrid horizontal={false} {...GRID} />
            <XAxis type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={TICK} tickLine={false} axisLine={false} tickFormatter={(v: number) => `${v}%`} />
            <YAxis type="category" dataKey="coachId" width={104} tick={TICK} tickLine={false} axisLine={false} tickFormatter={nameOf} interval={0} />
            <Tooltip
              cursor={{ fill: GREY, fillOpacity: 0.1 }}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as T | undefined;
                return active && row ? <Tip title={row.name} lines={words(row)} /> : null;
              }}
            />
            {series.map((s) => (
              <Bar
                key={s.key} dataKey={s.key} fill={s.colour} radius={[0, 4, 4, 0]} isAnimationActive={false}
                cursor={onView ? "pointer" : undefined}
                onClick={onView ? (data: { coachId?: string }) => { if (data?.coachId) onView(data.coachId); } : undefined}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}
