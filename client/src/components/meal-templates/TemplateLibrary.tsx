import { useEffect, useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { SegmentedTabs } from "@/components/dash/SegmentedTabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { useMealTemplateList } from "@/hooks/useTemplates";
import { templateValues } from "@/lib/meal-template-save";
import { DIET_LABELS } from "@/lib/nutrition/summary";
import { CALORIE_RANGES, filterTemplates, libraryCards, sharedClashes, type LibraryFilter } from "@/lib/nutrition/template-library";
import type { ClientDiet } from "@/lib/nutrition/types";
import { keptTemplates } from "@/lib/template-draft-store";
import { TemplateCard } from "./TemplateCard";

export type TemplateScope = "mine" | "global";
const SCOPES = [{ id: "mine", label: "Yours" }, { id: "global", label: "Shared" }];
const NO_FILTER: LibraryFilter = { find: "", diet: "all", calories: "all" };
const DIETS = Object.keys(DIET_LABELS) as ClientDiet[];
const chip = "h-9 w-auto gap-2 rounded-full border-0 bg-secondary px-4 py-0 font-medium shadow-none";

export interface TemplateLibraryProps {
  scope: TemplateScope;
  onScope: (scope: TemplateScope) => void;
  /** Whose own templates "Yours" lists. */
  coachId: string | null;
  /** The coach may add templates to the list on screen. */
  canCreate: boolean;
  onNew: () => void;
  onOpen: (id: string) => void;
  /** The template that was open last: its card takes the focus back. */
  returnTo: string | null;
}

/** Every meal template the coach can use, with what each adds up to. */
export function TemplateLibrary({ scope, onScope, coachId, canCreate, onNew, onOpen, returnTo }: TemplateLibraryProps) {
  const { data, isError, isFetching, refetch } = useMealTemplateList(scope, scope === "mine" ? coachId ?? undefined : undefined);
  const { user } = useAuth();
  const [filter, setFilter] = useState<LibraryFilter>(NO_FILTER);
  const owner = scope === "global" ? null : coachId;
  // Read when the library opens: changes are only made with a template open.
  const kept = useMemo(() => keptTemplates(user?.id ?? "").filter((k) => k.coachId === owner), [user?.id, owner, data]);
  const cards = useMemo(() => {
    // Never saved, or deleted by someone else while there were changes here: only this device has them.
    const onlyHere = kept.filter((k) => !data?.some((t) => t.id === k.id)).map((k) => ({ ...templateValues({ name: k.name, plan: k.draft }), id: k.id, coachId: k.coachId }));
    return libraryCards([...(data ?? []), ...onlyHere]);
  }, [data, kept]);
  const found = useMemo(() => filterTemplates(cards, filter), [cards, filter]);
  const clashes = scope === "global" ? sharedClashes(data ?? []) : [];
  const filtering = filter.find.trim() !== "" || filter.diet !== "all" || filter.calories !== "all";
  const set = (patch: Partial<LibraryFilter>) => setFilter((f) => ({ ...f, ...patch }));

  // Back from a template: to its card, or to the list when it has none any more.
  const back = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLElement>(null);
  const returned = useRef(returnTo === null);
  useEffect(() => {
    if (returned.current || !data) return;
    returned.current = true;
    (back.current ?? list.current)?.focus();
  }, [data]);

  return (
    <section ref={list} tabIndex={-1} aria-label="Meal templates" className="flex flex-col gap-4 text-sm outline-none">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs ariaLabel="Whose templates" items={SCOPES} value={scope} onChange={(id) => { setFilter(NO_FILTER); onScope(id as TemplateScope); }} />
        {canCreate ? <Button onClick={onNew}><Plus aria-hidden />New template</Button> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <Input aria-label="Search templates" placeholder="Search by name, diet or calories" value={filter.find} onChange={(e) => set({ find: e.target.value })} autoComplete="off" className="min-w-0 grow basis-[220px] sm:max-w-xs" />
        <Select value={filter.diet} onValueChange={(v) => set({ diet: v as LibraryFilter["diet"] })}>
          <SelectTrigger aria-label="Filter by diet type" className={chip}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All diet types</SelectItem>
            {DIETS.map((d) => <SelectItem key={d} value={d}>{DIET_LABELS[d]}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filter.calories} onValueChange={(v) => set({ calories: v as LibraryFilter["calories"] })}>
          <SelectTrigger aria-label="Filter by calories" className={chip}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All calories</SelectItem>
            {Object.entries(CALORIE_RANGES).map(([id, r]) => <SelectItem key={id} value={id}>{r.label}</SelectItem>)}
          </SelectContent>
        </Select>
        {data ? <span role="status" className="text-muted-foreground">{filtering ? `${found.length} of ${cards.length} templates` : `${cards.length} ${cards.length === 1 ? "template" : "templates"}`}</span> : null}
      </div>

      {clashes.map((c) => (
        <p key={c.pair} role="alert" className="rounded-lg bg-warning-soft px-5 py-3 font-medium text-warning">
          Two shared templates for {c.pair}: {c.names.map((n) => `“${n}”`).join(" and ")}. Clients who rely on them see an error in the app. Delete one, or change its calories.
        </p>
      ))}

      {isError && !data ? (
        <section role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-card p-5 text-danger shadow-raised">
          Couldn't load the templates.
          <Button size="sm" variant="outline" disabled={isFetching} onClick={() => void refetch()}>Retry</Button>
        </section>
      ) : !data ? (
        <div role="status" aria-label="Loading templates" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-36 rounded-lg bg-card" />)}</div>
      ) : found.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-lg bg-card p-6 shadow-raised">
          <p className="text-muted-foreground">
            {filtering ? "No templates match this search." : scope === "mine" ? "No templates of your own yet. Make a new one, or open a shared one and copy it." : "There are no shared templates."}
          </p>
          {filtering ? <Button size="sm" variant="secondary" onClick={() => setFilter(NO_FILTER)}>Clear the search</Button>
            : scope === "mine" ? <Button size="sm" variant="secondary" onClick={() => onScope("global")}>See shared templates</Button> : null}
        </div>
      ) : (
        <ul aria-label="Templates" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {found.map((c) => {
            const mine = kept.find((k) => k.id === c.id);
            return <li key={c.id}><TemplateCard ref={c.id === returnTo ? back : undefined} card={c} unsaved={!mine ? null : mine.opened ? "Unsaved changes" : "Not saved yet"} onOpen={() => onOpen(c.id)} /></li>;
          })}
        </ul>
      )}
    </section>
  );
}
