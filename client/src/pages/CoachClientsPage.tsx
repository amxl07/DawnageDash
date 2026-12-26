/** The coach's clients: views, search and order, and what can be done with each. */
import { useRef, useState } from "react";
import { Search } from "lucide-react";
import { Link, useLocation, useSearch } from "wouter";
import type { ClientAction } from "@/components/coach/ClientActions";
import { ClientNotePopover, type NoteTarget } from "@/components/coach/ClientNotePopover";
import { RosterCard } from "@/components/coach/RosterCard";
import { EditPackage, Unassign } from "@/components/coach/RosterDialogs";
import { RosterError } from "@/components/coach/RosterError";
import { RosterSkeleton } from "@/components/coach/RosterSkeleton";
import { RosterTable } from "@/components/coach/RosterTable";
import { RosterViews } from "@/components/coach/RosterViews";
import { useReturnFocus } from "@/components/coach/useReturnFocus";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useClientChanges } from "@/hooks/useClientChanges";
import { useCoachRoster } from "@/hooks/useCoachRoster";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useUnassignedClients } from "@/hooks/useUnassignedClients";
import { filterView, type RosterEntry } from "@/lib/coach-roster";
import { parseSort, parseView, searchEntries, sortEntries, VIEW_LABELS, viewPath, type Sort, type View } from "@/lib/roster-view";

const EMPTY = "rounded-[22px] bg-card p-6 text-sm shadow-raised";

function Count({ n }: { n: number }) {
  return n ? <span className="flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-brand-soft px-1.5 text-xs tabular-nums text-brand-ink">{n}</span> : null;
}

/** The two lists of people without a coach, each with how many are on it. */
function WithoutCoachButtons() {
  const unassigned = useUnassignedClients();
  const waiting = unassigned.isError ? 0 : unassigned.waiting?.length ?? 0;
  const finished = unassigned.isError ? 0 : unassigned.finished?.length ?? 0;
  return (
    <div className="flex flex-wrap gap-3">
      <Button asChild variant="outline" className="flex-1 px-3 sm:flex-none sm:px-5">
        <Link href="/coach/claim" aria-label={waiting ? `Claim clients, ${waiting} without a coach` : undefined}>Claim clients<Count n={waiting} /></Link>
      </Button>
      <Button asChild variant="outline" className="flex-1 px-3 sm:flex-none sm:px-5">
        <Link href="/coach/completed" aria-label={finished ? `Completed clients, ${finished}` : "Completed clients"}>Completed<Count n={finished} /></Link>
      </Button>
    </div>
  );
}

export default function CoachClientsPage() {
  const { user, viewedCoachId } = useAuth();
  const coachId = viewedCoachId || user?.id || null;
  const { entries, counts, today, isLoading, error, refetch } = useCoachRoster(coachId, { showPendingMarks: true });
  const { savePackage, unassign, saveNote } = useClientChanges();

  // The view and the order are in the address, so they are kept, and Back goes through the views. A new order replaces the
  // entry. What was searched for is never put there: it holds names.
  const search = useSearch();
  const view = parseView(search);
  const sort = parseSort(search);
  const [, setLocation] = useLocation();
  const setView = (next: View) => { if (next !== view) setLocation(viewPath(next, sort)); };
  const setSort = (next: Sort) => setLocation(viewPath(view, next), { replace: true });
  const [query, setQuery] = useState("");
  const wide = useMediaQuery("(min-width: 1024px)");

  const inView = filterView(entries, view);
  const shown = sortEntries(searchEntries(inView, query), sort);
  const searched = query.trim();
  const elsewhere = !shown.length && !!searched && view !== "all" && searchEntries(entries, query).length > 0;

  const heading = useRef<HTMLHeadingElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const focus = useReturnFocus(shown.map((e) => e.id), () => heading.current);

  // What the menu or the note icon opened. A new one each time, so it starts from the client's values.
  const [opened, setOpened] = useState<{ action: ClientAction; entry: RosterEntry; anchor: HTMLElement; n: number } | null>(null);
  const opening = useRef(0);
  const onAction = (action: ClientAction, entry: RosterEntry, anchor: HTMLElement) => {
    focus.remember(entry.id, anchor);
    setOpened({ action, entry, anchor, n: ++opening.current });
  };
  const note: NoteTarget | null = opened?.action === "note"
    ? { id: opened.entry.id, name: opened.entry.name, note: opened.entry.note, anchor: opened.anchor }
    : null;

  const showAll = () => {
    setView("all");
    document.querySelector<HTMLElement>('[role="tablist"] [role="tab"]')?.focus();
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-3">
          <h1 ref={heading} tabIndex={-1} className="rounded-sm font-display text-[28px] font-medium leading-[34px] tracking-[-0.5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Clients
          </h1>
          {isLoading || error ? null : <span className="text-sm tabular-nums text-muted-foreground">{counts.current}{counts.current < counts.all ? ` active of ${counts.all}` : " active"}</span>}
        </div>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
          <div className="relative min-w-0 sm:w-[280px]">
            <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              ref={searchBox}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search by name or email"
              placeholder="Search by name or email"
              className="h-11 w-full rounded-full border-0 bg-sunken pl-11 pr-4 text-sm shadow-sunken placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <WithoutCoachButtons />
        </div>
      </header>

      {isLoading ? <RosterSkeleton />
        : error ? <RosterError onRetry={refetch} />
        : !entries.length ? (
          <div className={EMPTY}>
            <p className="font-display text-base font-semibold">No clients yet</p>
            <p className="mt-1 text-muted-foreground">Claim a client and they show up here.</p>
            <Link href="/coach/claim" className="mt-2 inline-flex min-h-11 items-center font-semibold text-brand-ink underline underline-offset-2">Claim clients</Link>
          </div>
        ) : (
          <>
            <RosterViews view={view} onView={setView} sort={sort} onSort={setSort} counts={counts} />
            {!inView.length && !searched ? (
              <div className={EMPTY}>
                <p>No clients in “{VIEW_LABELS[view]}” right now.</p>
                <Button type="button" variant="secondary" className="mt-3" onClick={showAll}>Show all clients</Button>
              </div>
            ) : !shown.length ? (
              <div className={EMPTY}>
                <p className="[overflow-wrap:anywhere]">No client matches “{searched}”</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" variant="secondary" onClick={() => { setQuery(""); searchBox.current?.focus(); }}>Clear search</Button>
                  {elsewhere ? <Button type="button" variant="secondary" onClick={() => { setView("all"); searchBox.current?.focus(); }}>Search all clients</Button> : null}
                </div>
              </div>
            ) : wide ? (
              <>
                <RosterTable entries={shown} today={today} onAction={onAction} />
                <p className="text-xs text-muted-foreground">Dots show daily check-ins Monday to Sunday. Click a client to open their page.</p>
              </>
            ) : (
              <div className="space-y-3">
                {shown.map((entry) => <RosterCard key={entry.id} entry={entry} today={today} onAction={onAction} />)}
              </div>
            )}
          </>
        )}

      {note ? <ClientNotePopover key={opened!.n} target={note} save={saveNote} onClosed={() => { focus.restore(); setOpened(null); }} /> : null}
      {opened?.action === "package" ? <EditPackage key={opened.n} entry={opened.entry} save={savePackage} onClosed={focus.restore} /> : null}
      {opened?.action === "unassign" ? <Unassign key={opened.n} entry={opened.entry} unassign={unassign} onClosed={focus.restore} /> : null}
    </div>
  );
}
