import { useQuery } from "@tanstack/react-query";
import { useMemo, useCallback } from "react";
import { format, parseISO } from "date-fns";
import {
  Bar,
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
import { CoachBars, CORAL, GREY, GRID, INK, Legend, StackedBar, TICK, Tip } from "@/components/admin/charts";
import { Empty, Panel, Pending, Rate, readState, Tile, type Read } from "@/components/admin/reads";
import { PartError } from "@/components/overview/OverviewCard";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useToday } from "@/hooks/useToday";
import {
  fetchAllCoaches,
  fetchAllClients,
  fetchCheckInsForClients,
  fetchMeasurementsForClients,
  fetchPhotosForClients,
  fetchCoachClientHistory,
  groupByField,
} from "@/lib/admin-utils";
import {
  calculateCoachMetrics,
  calculateRetentionFromHistory,
  calculateWorkoutCompletionRate,
  countExpiringPackages,
} from "@/lib/admin-coaches";
import type { Standing } from "@/lib/admin-standings";
import {
  checkInsOn,
  checkInsPerDay,
  clientsPerMonth,
  coachName,
  hasWorkoutDays,
  packageShares,
  type PackageShare,
} from "@/lib/admin-overview";
import { splitUnassigned } from "@/lib/program-state";
import { calculateCompliance } from "@/lib/coach-utils";
import { cn } from "@/lib/utils";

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
  return <StackedBar parts={shares.map((s) => ({ ...s, fill: PACKAGE_FILL[s.name] }))} />;
}

interface CoachRates { coachId: string; name: string; compliance: number; workoutRate: number | null }

function CoachRatesChart({ rows, onView }: { rows: CoachRates[]; onView: (coachId: string) => void }) {
  if (!rows.length) return <Empty>No coaches with clients yet</Empty>;
  return (
    <CoachBars
      rows={rows}
      label="Compliance and workout rate by coach"
      onView={onView}
      series={[
        { key: "compliance", name: "Compliance", colour: INK, value: (r) => r.compliance },
        { key: "workoutRate", name: "Workout rate", colour: CORAL, value: (r) => r.workoutRate },
      ]}
    />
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
    ? <Pending />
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
    // The day is in the key: a tab left open past midnight reads again.
    queryKey: ["admin-all-checkins", clientIds, today.toDateString()],
    queryFn: () => fetchCheckInsForClients(clientIds),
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
  const measurementsByClient = useMemo(() => groupByField(measurementsData || [], "user_id"), [measurementsData]);
  const photosByClient = useMemo(() => groupByField(photosData || [], "user_id"), [photosData]);

  const assigned = clients.filter((c) => c.coach_id);
  const waiting = splitUnassigned(clients, format(today, "yyyy-MM-dd")).waiting.length;
  const avgCompliance = () => (assigned.length
    ? Math.round(assigned.reduce((sum, c) => sum + calculateCompliance(checkInsByClient[c.id] || []), 0) / assigned.length)
    : null);

  const recentSignups = () => {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    return clients.filter((c) => c.created_at && new Date(c.created_at) >= thirtyDaysAgo).length;
  };

  const expiring = () => countExpiringPackages(clients);

  // Everyone counts as current here until the page reads who is.
  const everyone = new Map<string, Standing>(clients.map((c) => [c.id, { stage: "current", takenOn: null, lastSign: null }]));
  const coachRates = (): CoachRates[] => coaches
    .map((coach) => {
      const metrics = calculateCoachMetrics(coach.id, clients, checkInsByClient, {}, measurementsByClient, photosByClient, everyone);
      const theirs = clients.filter((c) => c.coach_id === coach.id).flatMap((c) => checkInsByClient[c.id] || []);
      return {
        coachId: coach.id,
        name: coachName(coach),
        clients: metrics.totalClients,
        compliance: metrics.avgCompliance ?? 0,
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
        <Tile label="Unassigned" reads={people} value={() => waiting} caption="Waiting for a coach" tone={() => (waiting > 0 ? "warning" : undefined)} />
        <Tile label="Check-ins today" reads={activity} value={() => checkInsOn(checkIns, today)} />
        <Tile label="New clients" reads={people} value={recentSignups} caption="Last 30 days" />
        <Tile label="Compliance" reads={activity} value={() => <Rate percent={avgCompliance()} />} caption="Clients with a coach, last 30 days" />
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
