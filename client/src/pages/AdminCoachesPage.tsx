import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/hooks/use-toast";
import { useMemo, useState, useCallback, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { format, parseISO } from "date-fns";
import { coachView } from "@shared/coach-profile";
import { useAuth } from "@/contexts/AuthContext";
import { CoachBars, CORAL, INK, StackedBar } from "@/components/admin/charts";
import { DASH, Empty, FRESH, Panel, Rate, readState, Tile, whenRead, type Read } from "@/components/admin/reads";
import { CELL, HEAD, ROW, SearchBox, SortHead, SortSelect, TABLE_BOX, type Sorting } from "@/components/admin/table";
import { isRowClick } from "@/components/coach/useRowClick";
import { PageHeader } from "@/components/dash/PageHeader";
import { StatusChip, type StatusTone } from "@/components/dash/StatusChip";
import { CARD, CardError, CardSkeleton } from "@/components/overview/OverviewCard";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useClientStandings } from "@/hooks/useClientStandings";
import { fetchCoachProfiles } from "@/hooks/useCoachProfile";
import { useToday } from "@/hooks/useToday";
import {
  fetchAllCoaches,
  fetchAllClients,
  fetchWeeklyCheckInsForClients,
  fetchMeasurementsForClients,
  fetchPhotosForClients,
  groupByField,
} from "@/lib/admin-utils";
import { withoutCoachWords } from "@/lib/admin-clients";
import { calculateCoachMetrics, calculateRetentionFromHistory, coachTotals, profileWords } from "@/lib/admin-coaches";
import { coachName, hasWorkoutDays, wholeShares } from "@/lib/admin-overview";
import { cn } from "@/lib/utils";

type SortField = "name" | "clients" | "compliance" | "retention" | "attention" | "needsAttention" | "workoutRate" | "satisfaction" | "expiring";
type SortDirection = "asc" | "desc";

const SORTS: [SortField, string][] = [
  ["name", "Coach"], ["clients", "Clients"], ["compliance", "Compliance"], ["retention", "Retention"], ["workoutRate", "Workout rate"],
  ["satisfaction", "Satisfaction"], ["needsAttention", "Needs attention"], ["attention", "Score"], ["expiring", "Expiring"],
];

const LEVEL: Record<"low" | "medium" | "high", { tone: StatusTone; label: string }> = {
  low: { tone: "success", label: "Low" },
  medium: { tone: "warning", label: "Medium" },
  high: { tone: "danger", label: "High" },
};

interface CoachRow {
  coach: any;
  name: string;
  metrics: ReturnType<typeof calculateCoachMetrics>;
  retention: ReturnType<typeof calculateRetentionFromHistory>;
  hasWorkouts: boolean;
}

/** What there is of a coach's profile, and how many of their certificates wait for an admin. */
type ProfileLine = { words: string; waiting: number };

/** The reads a coach's numbers come from, beyond the coaches and clients themselves. */
interface Parts { profiles: Read; checkIns: Read; /** Who is a current client, and what they sent. */ current: Read[]; attention: Read[]; weekly: Read; history: Read }

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const small = "block text-xs text-muted-foreground";
const NO_CURRENT = <>{DASH}<span className={small}>No current clients</span></>;

/** Each fact of one coach, the same in the table and on the cards. */
function facts({ metrics, retention, hasWorkouts }: CoachRow, parts: Parts) {
  const has = metrics.totalClients > 0;
  const { activePackages: packages } = metrics;
  const packageWords = ([["Elite", packages.elite], ["Standard", packages.standard], ["Beginner", packages.beginner]] as const)
    .filter(([, n]) => n > 0).map(([name, n]) => `${name} ${n}`).join(" · ");
  return {
    clients: (
      <>
        <span className="font-display text-lg font-medium">{metrics.totalClients}</span>
        {readState(parts.current).status === "ready" ? <span className={small}>{metrics.currentClients} current</span> : null}
        {packageWords ? <span className={small}>{packageWords}</span> : null}
      </>
    ),
    compliance: has ? whenRead(parts.current, () => (metrics.avgCompliance === null ? NO_CURRENT : (
      <>
        <Rate stacked percent={metrics.avgCompliance} />
        <span className={small}>{metrics.lastClientCheckIn ? `Last ${format(parseISO(metrics.lastClientCheckIn), "EEE d MMM")}` : "No check-ins in 60 days"}</span>
      </>
    ))) : DASH,
    retention: whenRead([parts.history], () => (retention.hasData ? (
      <>
        <Rate stacked percent={retention.rate} />
        <span className={small}>
          {retention.currentlyAssigned} of {retention.totalEverAssigned} ever assigned{retention.lost > 0 ? ` · ${retention.lost} lost` : ""}
        </span>
      </>
    ) : <><span className="text-muted-foreground">–</span><span className={small}>No history yet</span></>)),
    workoutRate: has ? whenRead([parts.checkIns], () => <Rate stacked percent={hasWorkouts ? metrics.avgWorkoutRate : null} />) : DASH,
    satisfaction: whenRead([parts.weekly], () => <Rate stacked percent={metrics.avgSatisfaction} />),
    attention: has ? whenRead(parts.attention, () => (metrics.avgAttentionLevel === null ? NO_CURRENT : (
      <span className="flex flex-col items-start gap-1">
        {metrics.clientsNeedingAttention > 0
          ? <StatusChip tone="danger" label={plural(metrics.clientsNeedingAttention, "client")} />
          : <StatusChip tone="success" label="All good" />}
        <StatusChip tone={LEVEL[metrics.avgAttentionLevel].tone} label={LEVEL[metrics.avgAttentionLevel].label} />
        <span className="w-[92px] text-xs text-muted-foreground">Score {metrics.avgAttentionScore}, lower is better</span>
      </span>
    ))) : DASH,
    expiring: !has ? DASH : metrics.expiringPackages > 0
      ? <StatusChip tone="warning" label={`${metrics.expiringPackages} ending`} />
      : <span className="text-muted-foreground">None</span>,
  };
}

const Permission = ({ coach }: { coach: any }) => (coach.can_edit_global_templates
  ? <StatusChip tone="brand" label="Can edit shared templates" />
  : <StatusChip tone="neutral" label="Own templates only" />);

const Profile = ({ row, profileOf, parts }: { row: CoachRow; profileOf: ProfileOf; parts: Parts }) => (
  <span data-testid="coach-profile" className="flex min-h-5 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
    {whenRead([parts.profiles], () => {
      const { words, waiting } = profileOf(row);
      return <><span>{words}</span>{waiting ? <StatusChip tone="warning" label={`${waiting} to check`} /> : null}</>;
    })}
  </span>
);

type ProfileOf = (row: CoachRow) => ProfileLine;
interface RowActions { onView: (coachId: string) => void; onToggle: (coachId: string, current: boolean) => void }

function Actions({ row: { coach, name }, onView, onToggle, className }: { row: CoachRow; className?: string } & RowActions) {
  const can = !!coach.can_edit_global_templates;
  const words = can ? "Stop shared editing" : "Allow shared editing";
  return (
    <span className={cn("flex gap-2", className)}>
      <Button asChild size="sm" variant="secondary" className="min-h-11 px-3 lg:min-h-9">
        <Link href={`/admin/coaches/${coach.id}/profile`} aria-label={`Profile of ${name}`}>Profile</Link>
      </Button>
      <Button type="button" size="sm" variant="secondary" className="min-h-11 px-3 lg:min-h-9" aria-label={`View as coach ${name}`} onClick={() => onView(coach.id)}>
        View as coach
      </Button>
      <Button type="button" size="sm" variant="ghost" className="min-h-11 border-border px-3 lg:min-h-9" aria-label={`${words} for ${name}`} onClick={() => onToggle(coach.id, can)}>
        {words}
      </Button>
    </span>
  );
}

interface ListProps extends RowActions { rows: CoachRow[]; profileOf: ProfileOf; parts: Parts; sorting: Sorting<SortField> }

function CoachTable({ rows, profileOf, parts, sorting, onView, onToggle }: ListProps) {
  return (
    <div className={TABLE_BOX}>
      <table aria-label="Coaches" className="w-full border-collapse">
        <thead>
          <tr className="border-b border-border">
            <SortHead sorts={[["name", "Coach"]]} sorting={sorting} />
            <SortHead sorts={[["clients", "Clients"]]} sorting={sorting} />
            <SortHead sorts={[["compliance", "Compliance"]]} sorting={sorting} />
            <SortHead sorts={[["retention", "Retention"]]} sorting={sorting} />
            <SortHead sorts={[["workoutRate", "Workout rate"]]} sorting={sorting} />
            <SortHead sorts={[["satisfaction", "Satisfaction"]]} sorting={sorting} />
            <SortHead sorts={[["needsAttention", "Needs attention"], ["attention", "Score"]]} sorting={sorting} />
            <SortHead sorts={[["expiring", "Expiring"]]} sorting={sorting} />
            <th scope="col" className={HEAD}><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const fact = facts(row, parts);
            return (
              <tr key={row.coach.id} onClick={(event) => { if (isRowClick(event)) onView(row.coach.id); }} className={ROW}>
                <th scope="row" className={cn(CELL, "text-left font-normal")}>
                  <span className="block max-w-[200px] space-y-0.5 [overflow-wrap:anywhere]">
                    <span className="block font-semibold">{row.coach.full_name || "Unnamed"}</span>
                    <span className={small}>{row.coach.email}</span>
                    <Profile row={row} profileOf={profileOf} parts={parts} />
                    <Permission coach={row.coach} />
                  </span>
                </th>
                <td className={CELL}>{fact.clients}</td>
                <td className={CELL}>{fact.compliance}</td>
                <td className={CELL}>{fact.retention}</td>
                <td className={CELL}>{fact.workoutRate}</td>
                <td className={CELL}>{fact.satisfaction}</td>
                <td className={CELL}>{fact.attention}</td>
                <td className={CELL}>{fact.expiring}</td>
                <td className={CELL}><Actions row={row} onView={onView} onToggle={onToggle} className="flex-col items-end" /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CoachCards({ rows, profileOf, parts, sorting, onView, onToggle }: ListProps) {
  return (
    <div className="space-y-3">
      <SortSelect options={SORTS} sorting={sorting} />
      {rows.map((row) => {
        const fact = facts(row, parts);
        const items: [string, ReactNode][] = [
          ["Clients", fact.clients], ["Compliance", fact.compliance], ["Retention", fact.retention], ["Workout rate", fact.workoutRate],
          ["Satisfaction", fact.satisfaction], ["Attention", fact.attention], ["Expiring", fact.expiring],
        ];
        return (
          <article key={row.coach.id} aria-label={row.name} onClick={(event) => { if (isRowClick(event)) onView(row.coach.id); }}
            className={cn(CARD, "cursor-pointer space-y-3")}>
            <div className="space-y-1 [overflow-wrap:anywhere]">
              <h3 className="font-display text-base font-semibold">{row.coach.full_name || "Unnamed"}</h3>
              <p className="text-xs text-muted-foreground">{row.coach.email}</p>
              <Profile row={row} profileOf={profileOf} parts={parts} />
              <Permission coach={row.coach} />
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm tabular-nums sm:grid-cols-4">
              {items.map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5">{value}</dd>
                </div>
              ))}
            </dl>
            <Actions row={row} onView={onView} onToggle={onToggle} className="flex-wrap" />
          </article>
        );
      })}
    </div>
  );
}

export default function AdminCoachesPage() {
  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState<SortField>("clients");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const { setViewedCoachId } = useAuth();
  const [, setLocation] = useLocation();
  const today = useToday();

  const queryClient = useQueryClient();
  const { toast } = useToast();

  const handleViewCoach = useCallback((coachId: string) => {
    setViewedCoachId(coachId);
    setLocation("/coach/today");
  }, [setViewedCoachId, setLocation]);

  const handleToggleTemplatePermission = useCallback(async (coachId: string, currentValue: boolean) => {
    try {
      const { error } = await supabase
        .from('users')
        .update({ can_edit_global_templates: !currentValue })
        .eq('id', coachId);
      if (error) throw error;
      queryClient.invalidateQueries({ queryKey: ['admin-coaches'] });
      toast({ title: !currentValue ? "Permission given" : "Permission removed", description: `This coach can ${!currentValue ? 'now' : 'no longer'} edit shared templates.` });
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
  }, [queryClient, toast]);

  // Coach sign-ups start as clients; an admin approves them here (server enforces this).
  const handleApproveCoach = useCallback(async (user: { id: string; full_name?: string | null; profile_data?: Record<string, unknown> | null }) => {
    try {
      const { requested_role: _requested, ...profileData } = user.profile_data ?? {};
      const { error } = await supabase
        .from('users')
        .update({ role: 'coach', profile_data: profileData })
        .eq('id', user.id);
      if (error) throw error;
      queryClient.invalidateQueries({ queryKey: ['admin-coaches'] });
      queryClient.invalidateQueries({ queryKey: ['admin-all-clients'] });
      toast({ title: "Coach approved", description: `${user.full_name || 'This user'} now has coach access. Ask them to sign out and back in.` });
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
  }, [queryClient, toast]);

  const coachesRead = useQuery({
    ...FRESH,
    queryKey: ["admin-coaches"],
    queryFn: fetchAllCoaches,
  });

  const clientsRead = useQuery({
    ...FRESH,
    queryKey: ["admin-all-clients"],
    queryFn: fetchAllClients,
  });

  const coaches = coachesRead.data;
  const clients = clientsRead.data;
  const { standings, reads: current, checkIns: checkInsRead, history: historyRead } = useClientStandings(clients, today);
  const historyData = historyRead.data;

  const clientIds = useMemo(
    () => (clients || []).map((c: any) => c.id),
    [clients]
  );

  // With no clients there is nothing of theirs to ask for, and each is [].
  const weeklyRead = useQuery({
    ...FRESH,
    queryKey: ["admin-all-weekly", clientIds, today.toDateString()],
    queryFn: () => fetchWeeklyCheckInsForClients(clientIds),
    enabled: !!clients,
  });

  const measurementsRead = useQuery({
    ...FRESH,
    queryKey: ["admin-all-measurements", clientIds, today.toDateString()],
    queryFn: () => fetchMeasurementsForClients(clientIds),
    enabled: !!clients,
  });

  const photosRead = useQuery({
    ...FRESH,
    queryKey: ["admin-all-photos", clientIds, today.toDateString()],
    queryFn: () => fetchPhotosForClients(clientIds),
    enabled: !!clients,
  });

  const checkInsByClient = useMemo(() => groupByField(checkInsRead.data || [], "user_id"), [checkInsRead.data]);
  const weeklyByClient = useMemo(() => groupByField(weeklyRead.data || [], "user_id"), [weeklyRead.data]);
  const measurementsByClient = useMemo(() => groupByField(measurementsRead.data || [], "user_id"), [measurementsRead.data]);
  const photosByClient = useMemo(() => groupByField(photosRead.data || [], "user_id"), [photosRead.data]);

  // Beside the numbers, not before them: none of them waits for this.
  const profilesRead = useQuery({ ...FRESH, queryKey: ["coach-profiles"], queryFn: fetchCoachProfiles });
  const profileOf = ({ coach, name }: CoachRow): ProfileLine => {
    const theirs = (profilesRead.data?.certificates ?? []).filter((one) => one.coach_id === coach.id);
    const view = coachView(name, profilesRead.data?.profiles.get(coach.id) ?? null, theirs, format(today, "yyyy-MM-dd"));
    return { words: profileWords(view), waiting: theirs.filter((one) => !one.checked_at).length };
  };

  // Calculate metrics per coach (including retention from history)
  const coachMetrics: CoachRow[] = useMemo(() => {
    if (!coaches || !clients) return [];
    return coaches.map((coach: any) => {
      const metrics = calculateCoachMetrics(
        coach.id,
        clients || [],
        checkInsByClient,
        weeklyByClient,
        measurementsByClient,
        photosByClient,
        standings
      );
      const retention = calculateRetentionFromHistory(
        coach.id,
        historyData || [],
        clients || []
      );
      const theirs = clients.filter((c: any) => c.coach_id === coach.id).flatMap((c: any) => checkInsByClient[c.id] || []);
      return { coach, name: coachName(coach), metrics, retention, hasWorkouts: hasWorkoutDays(theirs) };
    });
  }, [coaches, clients, checkInsByClient, weeklyByClient, measurementsByClient, photosByClient, historyData, standings]);

  // Filter
  const filtered = useMemo(() => {
    if (!search.trim()) return coachMetrics;
    const q = search.toLowerCase();
    return coachMetrics.filter(
      (cm) =>
        cm.coach.full_name?.toLowerCase().includes(q) ||
        cm.coach.email?.toLowerCase().includes(q)
    );
  }, [coachMetrics, search]);

  // Sort
  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      let aVal: number | string = 0;
      let bVal: number | string = 0;
      switch (sortField) {
        case "name":
          aVal = a.coach.full_name || a.coach.email || "";
          bVal = b.coach.full_name || b.coach.email || "";
          return sortDirection === "asc"
            ? (aVal as string).localeCompare(bVal as string)
            : (bVal as string).localeCompare(aVal as string);
        case "clients":
          aVal = a.metrics.totalClients;
          bVal = b.metrics.totalClients;
          break;
        case "compliance":
          aVal = a.metrics.avgCompliance ?? -1;
          bVal = b.metrics.avgCompliance ?? -1;
          break;
        case "retention":
          aVal = a.retention.hasData ? a.retention.rate : -1;
          bVal = b.retention.hasData ? b.retention.rate : -1;
          break;
        case "attention":
          aVal = a.metrics.avgAttentionScore ?? -1;
          bVal = b.metrics.avgAttentionScore ?? -1;
          break;
        case "needsAttention":
          aVal = a.metrics.clientsNeedingAttention;
          bVal = b.metrics.clientsNeedingAttention;
          break;
        case "workoutRate":
          aVal = a.hasWorkouts ? a.metrics.avgWorkoutRate : -1;
          bVal = b.hasWorkouts ? b.metrics.avgWorkoutRate : -1;
          break;
        case "satisfaction":
          aVal = a.metrics.avgSatisfaction ?? -1;
          bVal = b.metrics.avgSatisfaction ?? -1;
          break;
        case "expiring":
          aVal = a.metrics.expiringPackages;
          bVal = b.metrics.expiringPackages;
          break;
      }
      return sortDirection === "asc"
        ? (aVal as number) - (bVal as number)
        : (bVal as number) - (aVal as number);
    });
  }, [filtered, sortField, sortDirection]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection("desc");
    }
  };

  const sorting: Sorting<SortField> = { field: sortField, direction: sortDirection, onSort: handleSort };
  const wide = useMediaQuery("(min-width: 1440px)");
  const totals = () => coachTotals(coachMetrics.map((cm) => ({ ...cm.metrics, hasWorkouts: cm.hasWorkouts, retention: cm.retention })));
  const coachRequests = (clients || []).filter((c: any) => c.profile_data?.requested_role === 'coach');

  const people = [coachesRead, clientsRead];
  const activity = [...people, checkInsRead];
  const attention = [...current, weeklyRead, measurementsRead, photosRead];
  const list = readState(people);
  const extra = readState(attention);
  const parts: Parts = { profiles: profilesRead, checkIns: checkInsRead, current, attention, weekly: weeklyRead, history: historyRead };

  // Chart data: Compliance and retention per coach
  const chartRows = () => coachMetrics
    .filter((cm) => cm.metrics.totalClients > 0)
    .map((cm) => ({
      coachId: cm.coach.id as string,
      name: cm.name,
      compliance: cm.metrics.avgCompliance,
      retention: cm.retention.hasData ? cm.retention.rate : null,
    }))
    .sort((a, b) => (b.compliance ?? -1) - (a.compliance ?? -1));

  // Chart data: the coaches with current clients by their attention level
  const attentionParts = () => {
    const levels = [["low", "Low (good)", "bg-success"], ["medium", "Medium", "bg-warning"], ["high", "High (urgent)", "bg-danger"]] as const;
    const counts = levels.map(([level]) => coachMetrics.filter((cm) => cm.metrics.avgAttentionLevel === level).length);
    const shares = wholeShares(counts);
    return levels.map(([, name, fill], i) => ({ name, fill, count: counts[i], share: shares[i] })).filter((p) => p.count > 0);
  };

  const listProps = { rows: sorted, profileOf, parts, sorting, onView: handleViewCoach, onToggle: handleToggleTemplatePermission };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Coaches"
        subtitle={list.status === "ready" ? `${plural(coaches!.length, "coach", "coaches")} · ${plural(clients!.length, "client")}` : undefined}
      />

      {coachRequests.length > 0 && (
        <section aria-labelledby="coach-requests" className={cn(CARD, "space-y-3")}>
          <h2 id="coach-requests" className="font-display text-lg font-medium">Coach requests ({coachRequests.length})</h2>
          <ul className="divide-y divide-border">
            {coachRequests.map((request: any) => (
              <li key={request.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <p className="text-sm font-semibold">{request.full_name || 'Unnamed'}</p>
                  <p className="text-xs text-muted-foreground">{request.email}</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <StatusChip tone="warning" label="Waiting for approval" />
                  <Button type="button" onClick={() => handleApproveCoach(request)}>Make coach</Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Tile label="Coaches" reads={[coachesRead]} value={() => coaches!.length} />
        <Tile label="Clients" reads={[clientsRead]} value={() => clients!.length} caption={() => withoutCoachWords(clients!, format(today, "yyyy-MM-dd")) ?? undefined} />
        <Tile
          label="Compliance" reads={[...people, ...current]} value={() => <Rate percent={totals().compliance} />}
          caption={() => (totals().compliance === null ? "No current clients" : "Average by coach, current clients, last 30 days")}
        />
        <Tile
          label="Retention" reads={[...people, historyRead]} value={() => <Rate percent={totals().retention} />}
          caption={() => (totals().retention === null ? "No history yet" : "Clients kept, average by coach")}
        />
        <Tile
          label="Needs attention" reads={[...people, ...attention]} value={() => totals().needingAttention} caption="Current clients with high attention"
          tone={() => (totals().needingAttention > 0 ? "danger" : undefined)}
        />
        <Tile
          label="Workout rate" reads={activity} value={() => <Rate percent={totals().workoutRate} />}
          caption={() => (totals().workoutRate === null ? "No workout days in the last 60 days" : "Average by coach, rest days left out, last 60 days")}
        />
        <Tile
          label="Satisfaction" reads={[...people, weeklyRead]} value={() => <Rate percent={totals().satisfaction} />}
          caption={() => (totals().satisfaction === null ? "No feedback yet" : "Weekly feedback, average by coach")}
        />
        <Tile
          label="Packages ending" reads={people} value={() => totals().expiring} caption="Clients with a coach, next 30 days"
          tone={() => (totals().expiring > 0 ? "warning" : undefined)}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Panel
          title="Compliance and retention by coach" note="Compliance is of current clients, over 30 days. Retention is the clients kept of those ever assigned."
          what="the coaches’ rates" reads={[...people, ...current]} className="xl:col-span-2"
        >
          {() => (chartRows().length ? (
            <CoachBars
              rows={chartRows()}
              label="Compliance and retention by coach"
              series={[
                { key: "compliance", name: "Compliance", colour: INK, value: (r) => r.compliance },
                { key: "retention", name: "Retention", colour: CORAL, value: (r) => r.retention },
              ]}
            />
          ) : <Empty>No coaches with clients yet</Empty>)}
        </Panel>
        <Panel title="Attention levels" note="Coaches with current clients, by their average" what="the attention levels" reads={[...people, ...attention]}>
          {() => (attentionParts().length ? <StackedBar parts={attentionParts()} /> : <Empty>No current clients</Empty>)}
        </Panel>
      </div>

      {list.status === "failed" ? <CardError what="the coaches" onRetry={list.retry} />
        : list.status === "loading" ? <CardSkeleton label="Loading the coaches" lines={5} />
        : (
          <div className="space-y-3">
            <SearchBox value={search} onChange={setSearch} label="Search coaches by name or email" className="max-w-sm" />
            <p className="text-sm text-muted-foreground">
              Compliance and attention are about current clients: in a program now, new to their coach, or heard from in the last 14 days.
            </p>
            {extra.status === "failed" ? (
              <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="text-danger">Couldn't load some of the coaches’ numbers</span>
                <Button type="button" size="sm" variant="secondary" className="min-h-11 sm:min-h-9" aria-label="Retry the coaches’ numbers" onClick={extra.retry}>Retry</Button>
              </div>
            ) : null}
            {sorted.length === 0 ? (
              <p className={cn(CARD, "text-sm [overflow-wrap:anywhere]")}>{search ? `No coaches match "${search}"` : "No coaches yet"}</p>
            ) : wide ? <CoachTable {...listProps} /> : <CoachCards {...listProps} />}
          </div>
        )}
    </div>
  );
}
