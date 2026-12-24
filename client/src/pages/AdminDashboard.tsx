import { useQuery } from "@tanstack/react-query";
import { useMemo, useCallback, type ReactNode } from "react";
import { format, parseISO } from "date-fns";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Link, useLocation } from "wouter";
import { PageHeader } from "@/components/dash/PageHeader";
import { StatTile, type StatTileProps } from "@/components/dash/StatTile";
import { StatusChip } from "@/components/dash/StatusChip";
import { CardError, CardSkeleton, OverviewCard, PartError } from "@/components/overview/OverviewCard";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useToday } from "@/hooks/useToday";
import {
  fetchAllCoaches,
  fetchAllClients,
  fetchCheckInsForClients,
  fetchWeeklyCheckInsForClients,
  fetchMeasurementsForClients,
  fetchPhotosForClients,
  fetchCoachClientHistory,
  groupByField,
  calculateCoachMetrics,
  calculateRetentionFromHistory,
  countExpiringPackages,
  calculateWorkoutCompletionRate,
} from "@/lib/admin-utils";
import {
  checkInsOn,
  checkInsPerDay,
  clientsPerMonth,
  coachName,
  hasWorkoutDays,
  packageShares,
  rateTone,
  type PackageShare,
} from "@/lib/admin-overview";
import { calculateCompliance } from "@/lib/coach-utils";
import { cn } from "@/lib/utils";

const INK = "hsl(var(--chart-1))";
const CORAL = "hsl(var(--brand))";
const GREY = "hsl(var(--muted-foreground))";
const TICK = { fill: GREY, fontSize: 12 };
const GRID = { stroke: GREY, strokeOpacity: 0.4 };

/** What a part of the page needs of a read. */
interface Read { data: unknown; isError: boolean; refetch: () => unknown }

/** A part of the page has its numbers only with every read it needs: one that failed, or has not arrived, is not 0. */
function readState(reads: Read[]) {
  const failed = reads.filter((r) => r.isError && r.data === undefined);
  return {
    status: failed.length ? "failed" as const : reads.some((r) => r.data === undefined) ? "loading" as const : "ready" as const,
    retry: () => failed.forEach((r) => void r.refetch()),
  };
}

interface TileProps {
  label: string;
  reads: Read[];
  /** Read only once every read has arrived. */
  value: () => ReactNode;
  caption?: string;
  tone?: () => StatTileProps["tone"];
}

function Tile({ label, reads, value, caption, tone }: TileProps) {
  const { status, retry } = readState(reads);
  const shown = status === "ready" ? value()
    : status === "loading" ? <span role="status" aria-label="Loading" className="inline-block h-9 w-16 animate-pulse rounded-md bg-secondary align-middle" />
    : (
      <span className="flex flex-wrap items-center gap-x-3">
        –
        <Button type="button" size="sm" variant="secondary" onClick={retry}>Retry</Button>
      </span>
    );
  return (
    <div role="group" aria-label={label} className="grid min-w-0">
      <StatTile
        label={label}
        value={<span data-testid="tile-value">{shown}</span>}
        caption={status === "failed" ? "Couldn't load" : caption}
        tone={status === "ready" ? tone?.() : undefined}
      />
    </div>
  );
}

/** A percentage with its word, or "–" where there is nothing to work it out from. */
function Rate({ percent }: { percent: number | null }) {
  if (percent === null) return <>–</>;
  const { tone, label } = rateTone(percent);
  return (
    <span className="flex flex-wrap items-center gap-x-2">
      {percent}%
      <StatusChip tone={tone} label={label} className="font-sans" />
    </span>
  );
}

interface PanelProps {
  title: string;
  note?: ReactNode;
  /** What couldn't be loaded, in words. */
  what: string;
  reads: Read[];
  className?: string;
  children: () => ReactNode;
}

function Panel({ title, note, what, reads, className, children }: PanelProps) {
  const { status, retry } = readState(reads);
  if (status === "failed") return <CardError what={what} onRetry={retry} className={className} />;
  if (status === "loading") return <CardSkeleton label={`Loading ${what}`} lines={5} className={className} />;
  return <OverviewCard title={title} note={note} className={className}>{children()}</OverviewCard>;
}

const Empty = ({ children }: { children: ReactNode }) => <p className="text-sm text-muted-foreground">{children}</p>;

function Tip({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div className="rounded-md bg-popover px-3 py-2 text-xs text-popover-foreground shadow-float">
      <p className="font-semibold">{title}</p>
      {lines.map((line) => <p key={line}>{line}</p>)}
    </div>
  );
}

function Legend({ items }: { items: { name: string; colour: string; line?: boolean }[] }) {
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

const dayMonth = (iso: string) => format(parseISO(iso), "d MMM");
const monthYear = (iso: string) => format(parseISO(iso), "MMM yyyy");
const checkInWords = (count: number) => `${count} ${count === 1 ? "check-in" : "check-ins"}`;

function CheckInsChart({ days }: { days: { date: string; count: number }[] }) {
  const total = days.reduce((sum, d) => sum + d.count, 0);
  if (!total) return <Empty>No check-ins in the last {days.length} days</Empty>;
  const last = days[days.length - 1];
  const words = `Check-ins per day, last ${days.length} days: ${total} in all, at most ${Math.max(...days.map((d) => d.count))} a day, ${last.count} on ${dayMonth(last.date)}`;
  return (
    <div role="img" aria-label={words} className="h-[260px] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={days} margin={{ top: 8, right: 14, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} {...GRID} />
          <XAxis dataKey="date" tick={TICK} tickLine={false} axisLine={false} tickFormatter={dayMonth} interval="preserveStartEnd" minTickGap={24} />
          <YAxis tick={TICK} tickLine={false} axisLine={false} width={34} allowDecimals={false} />
          <Tooltip
            cursor={{ stroke: GREY, strokeOpacity: 0.4 }}
            content={({ active, payload }) => {
              const row = payload?.[0]?.payload as (typeof days)[number] | undefined;
              return active && row ? <Tip title={format(parseISO(row.date), "EEE d MMM")} lines={[checkInWords(row.count)]} /> : null;
            }}
          />
          <Line type="linear" dataKey="count" stroke={INK} strokeWidth={2} dot={false} activeDot={{ r: 4, fill: INK }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

const PACKAGE_FILL: Record<PackageShare["name"], string> = {
  Elite: "bg-brand",
  Standard: "bg-foreground",
  Beginner: "bg-foreground/50",
  "No package": "bg-foreground/20",
};

function Packages({ shares }: { shares: PackageShare[] }) {
  if (!shares.length) return <Empty>No clients yet</Empty>;
  return (
    <>
      <div aria-hidden="true" className="flex h-4 w-full gap-0.5 overflow-hidden rounded-full">
        {shares.map((s) => <span key={s.name} className={cn("h-full", PACKAGE_FILL[s.name])} style={{ width: `${s.share}%` }} />)}
      </div>
      <ul className="space-y-2 text-sm tabular-nums">
        {shares.map((s) => (
          <li key={s.name} className="flex items-center gap-2">
            <span aria-hidden="true" className={cn("h-3 w-3 shrink-0 rounded-full", PACKAGE_FILL[s.name])} />
            {s.name} {s.count} · {s.share}%
          </li>
        ))}
      </ul>
    </>
  );
}

interface CoachRates { coachId: string; name: string; compliance: number; workoutRate: number | null }

function CoachRatesChart({ rows, onView }: { rows: CoachRates[]; onView: (coachId: string) => void }) {
  if (!rows.length) return <Empty>No coaches with clients yet</Empty>;
  const nameOf = (id: string) => rows.find((r) => r.coachId === id)?.name ?? "";
  const bar = {
    cursor: "pointer",
    radius: [0, 4, 4, 0] as [number, number, number, number],
    isAnimationActive: false,
    onClick: (data: { coachId?: string }) => { if (data?.coachId) onView(data.coachId); },
  };
  return (
    <>
      <Legend items={[{ name: "Compliance", colour: INK }, { name: "Workout rate", colour: CORAL }]} />
      <div className="w-full min-w-0" style={{ height: Math.max(180, rows.length * 56 + 32) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }} barGap={2} barSize={14}>
            <CartesianGrid horizontal={false} {...GRID} />
            <XAxis type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={TICK} tickLine={false} axisLine={false} tickFormatter={(v: number) => `${v}%`} />
            <YAxis type="category" dataKey="coachId" width={104} tick={TICK} tickLine={false} axisLine={false} tickFormatter={nameOf} interval={0} />
            <Tooltip
              cursor={{ fill: GREY, fillOpacity: 0.1 }}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as CoachRates | undefined;
                return active && row ? (
                  <Tip title={row.name} lines={[`Compliance: ${row.compliance}%`, `Workout rate: ${row.workoutRate === null ? "–" : `${row.workoutRate}%`}`]} />
                ) : null;
              }}
            />
            <Bar dataKey="compliance" fill={INK} {...bar} />
            <Bar dataKey="workoutRate" fill={CORAL} {...bar} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

function GrowthChart({ months }: { months: ReturnType<typeof clientsPerMonth> }) {
  if (!months.length) return <Empty>No client sign-ups yet</Empty>;
  if (months.length === 1) return <Empty>Only one month of sign-ups so far. The chart appears with more history.</Empty>;
  const [first, last] = [months[0], months[months.length - 1]];
  const words = `Clients over time: ${first.total} by the end of ${monthYear(first.month)}, ${last.total} by ${monthYear(last.month)}`;
  return (
    <>
      <Legend items={[{ name: "Clients in total", colour: INK, line: true }, { name: "New sign-ups", colour: CORAL }]} />
      <div role="img" aria-label={words} className="h-[240px] w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={months} margin={{ top: 8, right: 14, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} {...GRID} />
            <XAxis dataKey="month" tick={TICK} tickLine={false} axisLine={false} tickFormatter={monthYear} interval="preserveStartEnd" minTickGap={16} />
            <YAxis tick={TICK} tickLine={false} axisLine={false} width={34} allowDecimals={false} />
            <Tooltip
              cursor={{ fill: GREY, fillOpacity: 0.1 }}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as (typeof months)[number] | undefined;
                return active && row ? <Tip title={monthYear(row.month)} lines={[`Clients in total: ${row.total}`, `New sign-ups: ${row.added}`]} /> : null;
              }}
            />
            <Bar dataKey="added" fill={CORAL} barSize={20} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            <Line type="linear" dataKey="total" stroke={INK} strokeWidth={2.5} dot={{ r: 2, fill: INK, strokeWidth: 0 }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

interface Workload { coachId: string; name: string; clients: number; share: number | null; retention: number | null }

function ViewButton({ row, onView }: { row: Workload; onView: (coachId: string) => void }) {
  return (
    <Button type="button" size="sm" variant="secondary" className="min-h-11 md:min-h-9" aria-label={`View as coach ${row.name}`} onClick={() => onView(row.coachId)}>
      View as coach
    </Button>
  );
}

const HEAD = "h-11 px-3 text-xs font-medium text-muted-foreground first:pl-0 last:pr-0";
const CELL = "px-3 py-2 text-sm tabular-nums first:pl-0 last:pr-0";

function WorkloadList({ rows, history, onView }: { rows: Workload[]; history: Read; onView: (coachId: string) => void }) {
  const { status, retry } = readState([history]);
  if (!rows.length) return <Empty>No coaches yet</Empty>;
  const percent = (value: number | null) => (value === null ? "–" : `${value}%`);
  const retention = (row: Workload) => (status === "loading"
    ? <span role="status" aria-label="Loading" className="inline-block h-4 w-10 animate-pulse rounded-md bg-secondary align-middle" />
    : percent(status === "failed" ? null : row.retention));
  return (
    <>
      {status === "failed" ? <PartError what="retention" onRetry={retry} /> : null}
      <div className="hidden overflow-x-auto md:block">
        <table aria-label="Coach workload" className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-border">
              {["Coach", "Clients", "Share of all clients", "Retention"].map((head) => <th key={head} scope="col" className={HEAD}>{head}</th>)}
              <th scope="col" className={HEAD}><span className="sr-only">View</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.coachId} className="h-14 border-b border-border last:border-0">
                <th scope="row" className={cn(CELL, "font-semibold [overflow-wrap:anywhere]")}>{row.name}</th>
                <td className={CELL}>{row.clients}</td>
                <td className={CELL}>{percent(row.share)}</td>
                <td className={CELL}>{retention(row)}</td>
                <td className={cn(CELL, "text-right")}><ViewButton row={row} onView={onView} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-border md:hidden">
        {rows.map((row) => (
          <li key={row.coachId} className="space-y-2 py-3 first:pt-0 last:pb-0">
            <p className="text-sm font-semibold [overflow-wrap:anywhere]">{row.name}</p>
            <dl className="grid grid-cols-3 gap-2 text-sm tabular-nums">
              <div><dt className="text-xs text-muted-foreground">Clients</dt><dd>{row.clients}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Share of all</dt><dd>{percent(row.share)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Retention</dt><dd>{retention(row)}</dd></div>
            </dl>
            <ViewButton row={row} onView={onView} />
          </li>
        ))}
      </ul>
    </>
  );
}

export default function AdminDashboard() {
  const [, setLocation] = useLocation();
  const { setViewedCoachId } = useAuth();
  const today = useToday();

  const coachesRead = useQuery({
    queryKey: ["admin-coaches"],
    queryFn: fetchAllCoaches,
  });

  const clientsRead = useQuery({
    queryKey: ["admin-all-clients"],
    queryFn: fetchAllClients,
  });

  const historyRead = useQuery({
    queryKey: ["admin-coach-client-history"],
    queryFn: fetchCoachClientHistory,
  });

  const coaches: any[] = coachesRead.data ?? [];
  const clients: any[] = clientsRead.data ?? [];
  const clientIds = useMemo(() => (clientsRead.data || []).map((c: any) => c.id), [clientsRead.data]);

  const checkInsQuery = useQuery({
    queryKey: ["admin-all-checkins", clientIds],
    queryFn: () => fetchCheckInsForClients(clientIds),
    enabled: clientIds.length > 0,
  });

  const { data: weeklyData } = useQuery({
    queryKey: ["admin-all-weekly", clientIds],
    queryFn: () => fetchWeeklyCheckInsForClients(clientIds),
    enabled: clientIds.length > 0,
  });

  const { data: measurementsData } = useQuery({
    queryKey: ["admin-all-measurements", clientIds],
    queryFn: () => fetchMeasurementsForClients(clientIds),
    enabled: clientIds.length > 0,
  });

  const { data: photosData } = useQuery({
    queryKey: ["admin-all-photos", clientIds],
    queryFn: () => fetchPhotosForClients(clientIds),
    enabled: clientIds.length > 0,
  });

  // With no clients there are no check-ins to ask for.
  const checkInsRead: Read = clientsRead.data?.length === 0 ? { data: [], isError: false, refetch: checkInsQuery.refetch } : checkInsQuery;
  const checkIns: any[] = checkInsQuery.data ?? [];

  const checkInsByClient = useMemo(() => groupByField(checkInsQuery.data || [], "user_id"), [checkInsQuery.data]);
  const weeklyByClient = useMemo(() => groupByField(weeklyData || [], "user_id"), [weeklyData]);
  const measurementsByClient = useMemo(() => groupByField(measurementsData || [], "user_id"), [measurementsData]);
  const photosByClient = useMemo(() => groupByField(photosData || [], "user_id"), [photosData]);

  const assigned = clients.filter((c) => c.coach_id);
  const unassigned = clients.length - assigned.length;
  const avgCompliance = () => (assigned.length
    ? Math.round(assigned.reduce((sum, c) => sum + calculateCompliance(checkInsByClient[c.id] || []), 0) / assigned.length)
    : null);

  const recentSignups = () => {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    return clients.filter((c) => c.created_at && new Date(c.created_at) >= thirtyDaysAgo).length;
  };

  const expiring = () => countExpiringPackages(clients);

  const coachRates = (): CoachRates[] => coaches
    .map((coach) => {
      const metrics = calculateCoachMetrics(coach.id, clients, checkInsByClient, weeklyByClient, measurementsByClient, photosByClient);
      const theirs = clients.filter((c) => c.coach_id === coach.id).flatMap((c) => checkInsByClient[c.id] || []);
      return {
        coachId: coach.id,
        name: coachName(coach),
        clients: metrics.totalClients,
        compliance: metrics.avgCompliance,
        workoutRate: hasWorkoutDays(theirs) ? metrics.avgWorkoutRate : null,
      };
    })
    .filter((d) => d.clients > 0)
    .sort((a, b) => b.compliance - a.compliance);

  const workload = (): Workload[] => coaches
    .map((coach) => {
      const count = clients.filter((c) => c.coach_id === coach.id).length;
      const retention = calculateRetentionFromHistory(coach.id, historyRead.data || [], clients);
      return {
        coachId: coach.id,
        name: coachName(coach),
        clients: count,
        share: clients.length ? Math.round((count / clients.length) * 100) : null,
        retention: retention.hasData ? retention.rate : null,
      };
    })
    .sort((a, b) => b.clients - a.clients);

  const handleViewCoach = useCallback((coachId: string) => {
    setViewedCoachId(coachId);
    setLocation("/coach/today");
  }, [setViewedCoachId, setLocation]);

  const people = [clientsRead];
  const activity = [clientsRead, checkInsRead];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        subtitle="All coaches and clients"
        actions={(
          <>
            <Button asChild variant="outline"><Link href="/admin/coaches">Coaches</Link></Button>
            <Button asChild variant="outline"><Link href="/admin/clients">Clients</Link></Button>
          </>
        )}
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Tile label="Coaches" reads={[coachesRead]} value={() => coaches.length} />
        <Tile label="Clients" reads={people} value={() => clients.length} />
        <Tile label="Unassigned" reads={people} value={() => unassigned} caption="Waiting for a coach" tone={() => (unassigned > 0 ? "warning" : undefined)} />
        <Tile label="Check-ins today" reads={activity} value={() => checkInsOn(checkIns, today)} />
        <Tile label="New clients" reads={people} value={recentSignups} caption="Last 30 days" />
        <Tile label="Compliance" reads={activity} value={() => <Rate percent={avgCompliance()} />} caption="Check-ins in the last 30 days" />
        <Tile
          label="Workout rate" reads={activity} caption="Workouts done, rest days left out, last 60 days"
          value={() => <Rate percent={hasWorkoutDays(checkIns) ? calculateWorkoutCompletionRate(checkIns) : null} />}
        />
        <Tile label="Packages ending" reads={people} value={expiring} caption="In the next 30 days" tone={() => (expiring() > 0 ? "warning" : undefined)} />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Panel title="Check-ins per day" note="All clients, last 60 days" what="check-ins per day" reads={activity} className="xl:col-span-2">
          {() => <CheckInsChart days={checkInsPerDay(checkIns, today)} />}
        </Panel>
        <Panel title="Packages" note="All clients" what="the packages" reads={people}>
          {() => <Packages shares={packageShares(clients)} />}
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel
          title="Compliance and workout rate by coach" what="the coaches’ rates" reads={[coachesRead, clientsRead, checkInsRead]}
          note="Compliance is over 30 days, workout rate over 60. Select a bar to view as that coach."
        >
          {() => <CoachRatesChart rows={coachRates()} onView={handleViewCoach} />}
        </Panel>
        <Panel title="Clients over time" note="Sign-ups by month" what="clients over time" reads={people}>
          {() => <GrowthChart months={clientsPerMonth(clients, today)} />}
        </Panel>
      </div>

      <Panel title="Coach workload" what="coach workload" reads={[coachesRead, clientsRead]}>
        {() => <WorkloadList rows={workload()} history={historyRead} onView={handleViewCoach} />}
      </Panel>
    </div>
  );
}
