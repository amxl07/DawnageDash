import { clientPath } from "@/lib/client-routes";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, useCallback, type ReactNode } from "react";
import { format } from "date-fns";
import { useLocation } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { DASH, FRESH, Rate, readState, whenRead, type Read } from "@/components/admin/reads";
import { CELL, HEAD, ROW, SearchBox, SortHead, SortSelect, TABLE_BOX, type Sorting } from "@/components/admin/table";
import { STATUS } from "@/components/coach/status";
import { isRowClick } from "@/components/coach/useRowClick";
import { PageHeader } from "@/components/dash/PageHeader";
import { StatusChip } from "@/components/dash/StatusChip";
import { CARD, CardError, CardSkeleton } from "@/components/overview/OverviewCard";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useClientStandings } from "@/hooks/useClientStandings";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useToday } from "@/hooks/useToday";
import { clientStatus, lastCheckInWords, packageWords, splitByCoach, withoutCoachWords } from "@/lib/admin-clients";
import type { Standing } from "@/lib/admin-standings";
import { fetchAllCoaches, fetchAllClients, groupByField } from "@/lib/admin-utils";
import {
  calculateCompliance,
  mapLegacyPackage,
  getLatestDate,
} from "@/lib/coach-utils";
import { cn } from "@/lib/utils";

type SortField = "name" | "coach" | "compliance" | "lastCheckin";
type SortDirection = "asc" | "desc";

const SORTS: [SortField, string][] = [["name", "Client"], ["coach", "Coach"], ["compliance", "Compliance"], ["lastCheckin", "Last check-in"]];

interface ClientRow {
  client: any;
  /** Of a client with a coach, once every read it rests on has arrived. */
  standing: Standing | undefined;
  compliance: number;
  lastCheckIn: string | null;
  coachName: string | null;
  packageName: string;
}

interface Reads { coaches: Read; checkIns: Read; standings: Read[] }

/** Each fact of one client, the same in the table and on the cards. */
function facts({ client, standing, compliance, lastCheckIn, coachName }: ClientRow, reads: Reads, today: Date) {
  const status = () => {
    const { tone, label } = clientStatus(client, standing, today);
    return <StatusChip tone={tone} label={label} />;
  };
  return {
    coach: client.coach_id ? whenRead([reads.coaches], () => coachName) : DASH,
    package: packageWords(client.package_type),
    compliance: whenRead([reads.checkIns], () => (lastCheckIn
      ? <Rate percent={compliance} />
      : <span className="text-muted-foreground">No check-ins in 60 days</span>)),
    lastCheckIn: whenRead([reads.checkIns], () => lastCheckInWords(lastCheckIn)),
    // Having no coach is known without what they sent.
    status: client.coach_id ? whenRead(reads.standings, status) : status(),
  };
}

interface ListProps {
  title: string;
  rows: ClientRow[];
  reads: Reads;
  today: Date;
  sorting: Sorting<SortField>;
  onOpen: (clientId: string, coachId: string | null) => void;
}

const nameOf = (client: any): string => client.full_name || "Unnamed";

function OpenButton({ row: { client }, onOpen, className }: { row: ClientRow; onOpen: ListProps["onOpen"]; className?: string }) {
  return (
    <Button type="button" size="sm" variant="secondary" className={className} aria-label={`Open ${nameOf(client)}`} onClick={() => onOpen(client.id, client.coach_id)}>
      Open
    </Button>
  );
}

function ClientTable({ title, rows, reads, today, sorting, onOpen }: ListProps) {
  return (
    <div className={TABLE_BOX}>
      {/* Fixed widths, so the columns of the sections line up. */}
      <table aria-label={title} className="w-full min-w-[820px] table-fixed border-collapse">
        <colgroup>
          {["26%", "13%", "10%", "14%", "12%", "17%", "88px"].map((width, i) => <col key={i} style={{ width }} />)}
        </colgroup>
        <thead>
          <tr className="border-b border-border">
            <SortHead sorts={[["name", "Client"]]} sorting={sorting} />
            <SortHead sorts={[["coach", "Coach"]]} sorting={sorting} />
            <th scope="col" className={HEAD}>Package</th>
            <SortHead sorts={[["compliance", "Compliance"]]} sorting={sorting} />
            <SortHead sorts={[["lastCheckin", "Last check-in"]]} sorting={sorting} />
            <th scope="col" className={HEAD}>Status</th>
            <th scope="col" className={HEAD}><span className="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const fact = facts(row, reads, today);
            return (
              <tr key={row.client.id} onClick={(event) => { if (isRowClick(event)) onOpen(row.client.id, row.client.coach_id); }} className={ROW}>
                <th scope="row" className={cn(CELL, "text-left font-normal [overflow-wrap:anywhere]")}>
                  <span className="block font-semibold">{nameOf(row.client)}</span>
                  <span className="block text-xs text-muted-foreground">{row.client.email}</span>
                </th>
                <td className={cn(CELL, "[overflow-wrap:anywhere]")}>{fact.coach}</td>
                <td className={CELL}>{fact.package}</td>
                <td className={CELL}>{fact.compliance}</td>
                <td className={CELL}>{fact.lastCheckIn}</td>
                <td className={CELL}>{fact.status}</td>
                <td className={cn(CELL, "text-right")}><OpenButton row={row} onOpen={onOpen} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ClientCards({ rows, reads, today, onOpen }: ListProps) {
  return (
    <div className="space-y-3">
      {rows.map((row) => {
        const fact = facts(row, reads, today);
        const items: [string, ReactNode][] = [
          ["Coach", fact.coach], ["Package", fact.package], ["Compliance", fact.compliance], ["Last check-in", fact.lastCheckIn],
        ];
        return (
          <article key={row.client.id} aria-label={nameOf(row.client)} onClick={(event) => { if (isRowClick(event)) onOpen(row.client.id, row.client.coach_id); }}
            className={cn(CARD, "cursor-pointer space-y-3")}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <h3 className="font-display text-base font-semibold">{nameOf(row.client)}</h3>
                <p className="text-xs text-muted-foreground">{row.client.email}</p>
              </div>
              <OpenButton row={row} onOpen={onOpen} className="min-h-11" />
            </div>
            <div>{fact.status}</div>
            <dl className="grid grid-cols-2 gap-3 text-sm tabular-nums sm:grid-cols-4">
              {items.map(([label, value]) => (
                <div key={label} className="min-w-0 [overflow-wrap:anywhere]">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5">{value}</dd>
                </div>
              ))}
            </dl>
          </article>
        );
      })}
    </div>
  );
}

function ReadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="text-danger">Couldn't load {what}</span>
      <Button type="button" size="sm" variant="secondary" className="min-h-11 sm:min-h-9" aria-label={`Retry ${what}`} onClick={onRetry}>Retry</Button>
    </div>
  );
}

export default function AdminClientsPage() {
  const [search, setSearch] = useState("");
  const [filterCoach, setFilterCoach] = useState<string>("all");
  const [filterPackage, setFilterPackage] = useState<string>("all");
  const [chosenStatus, setChosenStatus] = useState<string>("all");
  const [sortField, setSortField] = useState<SortField>("name");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const { setViewedCoachId } = useAuth();
  const [, setLocation] = useLocation();
  const today = useToday();
  const wide = useMediaQuery("(min-width: 1024px)");

  const handleViewClient = useCallback((clientId: string, coachId: string | null) => {
    if (coachId) {
      setViewedCoachId(coachId);
    }
    setLocation(clientPath(clientId));
  }, [setViewedCoachId, setLocation]);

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

  const { standings, reads: standingReads, checkIns: checkInsRead } = useClientStandings(clients, today);
  const standingsKnown = readState(standingReads).status === "ready";
  // Until it is known who is current everyone is listed, and the filter says so.
  const filterStatus = standingsKnown ? chosenStatus : "all";

  const checkInsByClient = useMemo(() => groupByField(checkInsRead.data || [], "user_id"), [checkInsRead.data]);

  // Coach name lookup
  const coachNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    (coaches || []).forEach((c: any) => {
      map[c.id] = c.full_name || c.email || "Unknown";
    });
    return map;
  }, [coaches]);

  // Build client rows with computed fields
  const clientRows: ClientRow[] = useMemo(() => {
    return (clients || []).map((client: any) => {
      const checkIns = checkInsByClient[client.id] || [];
      const compliance = calculateCompliance(checkIns);
      const lastCheckIn = getLatestDate(checkIns.map((c: any) => c.date));
      const coachName = client.coach_id ? coachNameMap[client.coach_id] || "Unknown" : null;
      const packageName = mapLegacyPackage(client.package_type);

      return { client, standing: standings.get(client.id), compliance, lastCheckIn, coachName, packageName };
    });
  }, [clients, standings, checkInsByClient, coachNameMap]);

  const day = format(today, "yyyy-MM-dd");

  // Filter
  const filtered = useMemo(() => {
    const { waiting, finished } = splitByCoach(clientRows, day);
    const inCoachFilter = filterCoach === "waiting" ? waiting : filterCoach === "completed" ? finished : clientRows;
    return inCoachFilter.filter((row) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        if (
          !row.client.full_name?.toLowerCase().includes(q) &&
          !row.client.email?.toLowerCase().includes(q)
        )
          return false;
      }
      if (!["all", "waiting", "completed"].includes(filterCoach) && row.client.coach_id !== filterCoach) return false;
      if (filterPackage !== "all" && row.packageName !== filterPackage) return false;
      if (filterStatus !== "all" && row.standing?.stage !== filterStatus) return false;
      return true;
    });
  }, [clientRows, day, search, filterCoach, filterPackage, filterStatus]);

  // Sort
  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case "name":
          cmp = (a.client.full_name || a.client.email || "").localeCompare(
            b.client.full_name || b.client.email || ""
          );
          break;
        case "coach":
          cmp = (a.coachName || "zzz").localeCompare(b.coachName || "zzz");
          break;
        case "compliance":
          cmp = a.compliance - b.compliance;
          break;
        case "lastCheckin":
          cmp = (a.lastCheckIn || "0000").localeCompare(b.lastCheckIn || "0000");
          break;
      }
      return sortDirection === "asc" ? cmp : -cmp;
    });
  }, [filtered, sortField, sortDirection]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
  };

  const sorting: Sorting<SortField> = { field: sortField, direction: sortDirection, onSort: handleSort };
  const list = readState([clientsRead]);
  const reads: Reads = { coaches: coachesRead, checkIns: checkInsRead, standings: standingReads };
  const failed = [
    { what: "check-ins", ...readState([checkInsRead]) },
    // The check-ins have their own line.
    { what: "the statuses", ...readState(standingReads.filter((read) => read !== checkInsRead)) },
    { what: "coach names", ...readState([coachesRead]) },
  ].filter((read) => read.status === "failed");
  const { waiting, finished, withCoach } = splitByCoach(sorted, day);
  const sections = [
    { title: "Waiting for a coach", rows: waiting },
    { title: "With a coach", rows: withCoach },
    { title: "Completed", rows: finished },
  ].filter((section) => section.rows.length);
  const without = withoutCoachWords(clients || [], day);
  const List = wide ? ClientTable : ClientCards;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clients"
        subtitle={list.status === "ready" ? `${clients!.length} ${clients!.length === 1 ? "client" : "clients"}${without ? ` · ${without}` : ""}` : undefined}
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <SearchBox value={search} onChange={setSearch} label="Search by name or email" className="sm:w-72" />
        <Select value={filterCoach} onValueChange={setFilterCoach}>
          <SelectTrigger aria-label="Coach" className="rounded-full sm:w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All coaches</SelectItem>
            <SelectItem value="waiting">Waiting for a coach</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            {(coaches || []).map((c: any) => (
              <SelectItem key={c.id} value={c.id}>
                {c.full_name || c.email}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterPackage} onValueChange={setFilterPackage}>
          <SelectTrigger aria-label="Package" className="rounded-full sm:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All packages</SelectItem>
            <SelectItem value="elite">Elite</SelectItem>
            <SelectItem value="standard">Standard</SelectItem>
            <SelectItem value="beginner">Beginner</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterStatus} onValueChange={setChosenStatus} disabled={!standingsKnown}>
          <SelectTrigger aria-label="Status" className="rounded-full sm:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="current">Current</SelectItem>
            <SelectItem value="not_started">{STATUS.not_started.label}</SelectItem>
            <SelectItem value="finished">{STATUS.finished.label}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {list.status === "failed" ? <CardError what="the clients" onRetry={list.retry} />
        : list.status === "loading" ? <CardSkeleton label="Loading the clients" lines={6} />
        : (
          <>
            {failed.map((read) => <ReadError key={read.what} what={read.what} onRetry={read.retry} />)}
            {sections.length === 0 ? (
              <p className={cn(CARD, "text-sm")}>
                {search || [filterCoach, filterPackage, filterStatus].some((filter) => filter !== "all") ? "No clients match your filters" : "No clients yet"}
              </p>
            ) : (
              <>
                {wide ? null : <SortSelect options={SORTS} sorting={sorting} />}
                {sections.map(({ title, rows }) => (
                  <section key={title} className="space-y-3">
                    <h2 className="font-display text-lg font-medium">{title} ({rows.length})</h2>
                    <List title={title} rows={rows} reads={reads} today={today} sorting={sorting} onOpen={handleViewClient} />
                  </section>
                ))}
              </>
            )}
          </>
        )}
    </div>
  );
}
