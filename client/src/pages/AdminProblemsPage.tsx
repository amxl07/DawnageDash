import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { FRESH, readState, whenRead, type Read } from "@/components/admin/reads";
import { PageHeader } from "@/components/dash/PageHeader";
import { StatusChip } from "@/components/dash/StatusChip";
import { CARD, CardError, CardSkeleton } from "@/components/overview/OverviewCard";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { coachName } from "@/lib/admin-overview";
import { clientOf, lastWords, openAndFixed, problemTitle, reportText, timesWords, whoWords, type ProblemRow } from "@/lib/problem-list";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

const KEY = ["admin-problems"];
/** The database has no table for them yet (migration 23). */
class NotSwitchedOn extends Error {}

async function readProblems(): Promise<ProblemRow[]> {
  const { data, error } = await supabase.from("app_problems")
    .select("id, kind, page, path, message, detail, version, times, people, first_at, last_at, fixed_at")
    .order("last_at", { ascending: false });
  if (error?.code === "PGRST205") throw new NotSwitchedOn();
  if (error) throw error;
  return data as ProblemRow[];
}

/** What broke for coaches and admins, as the dashboard reported it by itself. */
export default function AdminProblemsPage() {
  const problems = useQuery({ ...FRESH, queryKey: KEY, queryFn: readProblems });
  // Only the latest person of each is named.
  const ids = Array.from(new Set(problems.data?.map((row) => row.people[0]).filter(Boolean))).sort();
  const people = useQuery({
    queryKey: ["admin-problem-people", ids],
    enabled: !!problems.data,
    queryFn: async () => {
      if (!ids.length) return [];
      const { data, error } = await supabase.from("users").select("id, full_name, email").in("id", ids);
      if (error) throw error;
      return data;
    },
  });
  const names = new Map(people.data?.map((person) => [person.id as string, coachName(person)]));
  const { open, fixed } = openAndFixed(problems.data ?? []);
  const { status, retry } = readState([problems]);
  const heading = useRef<HTMLHeadingElement>(null);
  /** The button that was pressed goes to the other list with its problem. */
  const moved = () => heading.current?.focus();
  const card = (row: ProblemRow) => <Problem key={row.id} row={row} who={whenRead([people], () => whoWords(row.people, names))} onMoved={moved} />;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="Problems"
        titleRef={heading}
        subtitle="What broke for coaches and admins. Each is deleted 90 days after it last happened."
        actions={status === "ready" ? <StatusChip tone={open.length ? "danger" : "success"} label={open.length ? `${open.length} open` : "None open"} /> : undefined}
      />
      {problems.error instanceof NotSwitchedOn && status === "failed" ? <NotYet again={problems} />
        : status === "failed" ? <CardError what="the problems" onRetry={retry} />
        : status === "loading" ? <CardSkeleton label="Loading the problems" />
        : (
          <>
            <section aria-labelledby="open-problems" className="space-y-3">
              <h2 id="open-problems" className="sr-only">Open</h2>
              {open.length ? open.map(card) : (
                <div className={CARD}>
                  <p className="font-display text-lg font-medium text-foreground">{fixed.length ? "No open problems" : "No problems"}</p>
                  <p className="mt-1 text-sm text-muted-foreground">When something breaks for a coach or an admin, it appears here and in your alerts.</p>
                </div>
              )}
            </section>
            {fixed.length ? (
              <section aria-labelledby="fixed-problems" className="space-y-3">
                <h2 id="fixed-problems" className="font-display text-xl font-semibold text-foreground">Fixed</h2>
                {fixed.map(card)}
              </section>
            ) : null}
          </>
        )}
    </div>
  );
}

function NotYet({ again }: { again: Read }) {
  return (
    <div role="alert" className={cn(CARD, "text-sm")}>
      <p className="font-display text-lg font-medium text-foreground">Not switched on yet</p>
      <p className="mt-1 text-muted-foreground">The dashboard reports problems once migration 23 has been applied to the database.</p>
      <Button type="button" size="sm" variant="secondary" className="mt-3 min-h-11 sm:min-h-9" onClick={() => void again.refetch()}>Check again</Button>
    </div>
  );
}

const ACTION = "min-h-11 sm:min-h-9";

function Problem({ row, who, onMoved }: { row: ProblemRow; who: React.ReactNode; onMoved: () => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const isFixed = !!row.fixed_at;
  const mark = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.from("app_problems").update({ fixed_at: isFixed ? null : "now" }).eq("id", row.id).select("id, fixed_at");
      if (error) throw error;
      return data as Pick<ProblemRow, "id" | "fixed_at">[];
    },
    onSuccess: ([changed]) => {
      // None came back: it was deleted in the meantime, and the list says so once it is read again.
      if (changed) {
        queryClient.setQueryData<ProblemRow[]>(KEY, (rows) => rows?.map((each) => (each.id === changed.id ? { ...each, fixed_at: changed.fixed_at } : each)));
        toast(isFixed ? { title: "Open again" } : { title: "Marked as fixed", description: "If it happens again, it opens by itself and you get an alert." });
        onMoved();
      }
      void queryClient.invalidateQueries({ queryKey: KEY });
    },
    onError: () => toast({ title: isFixed ? "Couldn't open it again" : "Couldn't mark it as fixed", description: "Nothing changed. Check your connection and try again.", variant: "destructive" }),
  });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(reportText(row));
      toast({ title: "Report copied", description: "It doesn't say who it happened to. Paste it to whoever fixes the dashboard." });
    } catch {
      toast({ title: "Couldn't copy the report", description: "Allow this site to use the clipboard, then try again.", variant: "destructive" });
    }
  };

  return (
    <article aria-label={problemTitle(row)} className={cn(CARD, "space-y-3")}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <h3 className="min-w-0 font-display text-lg font-medium leading-6 text-foreground [overflow-wrap:anywhere]">{problemTitle(row)}</h3>
        <StatusChip tone={isFixed ? "success" : "danger"} label={isFixed ? "Fixed" : "Open"} />
      </div>
      <div className="space-y-1 text-sm">
        <p className="text-foreground">{who} · {timesWords(row.times)}</p>
        <p className="text-muted-foreground">Last: {lastWords(row.last_at, new Date())}</p>
        <p className="line-clamp-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">{row.message}</p>
        {/* What was asked: the database's words don't always say it. */}
        {row.kind === "refused" && row.detail ? <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{row.detail}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="secondary" className={ACTION} onClick={() => void copy()}>Copy report</Button>
        <Button type="button" size="sm" variant="outline" className={ACTION} disabled={mark.isPending} onClick={() => mark.mutate()}>{isFixed ? "Open again" : "Mark as fixed"}</Button>
        {clientOf(row.path) ? <Button asChild size="sm" variant="ghost" className={ACTION}><Link href={row.path}>Open this client</Link></Button> : null}
      </div>
    </article>
  );
}
