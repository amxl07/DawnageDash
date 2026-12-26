/** The food list every plan's numbers come from: what's in it, and the changes this person may make. */
import { useCallback, useDeferredValue, useMemo, useRef, useState } from "react";
import { SearchBox } from "@/components/admin/table";
import { PageHeader } from "@/components/dash/PageHeader";
import { SegmentedTabs } from "@/components/dash/SegmentedTabs";
import { useReturnFocus } from "@/components/coach/useReturnFocus";
import { DeleteFoodDialog } from "@/components/foods/DeleteFoodDialog";
import { FoodEditDialog } from "@/components/foods/FoodEditDialog";
import { FoodRows, type FoodAction } from "@/components/foods/FoodRows";
import { CustomFoodDialog } from "@/components/meal-builder/CustomFoodDialog";
import { CARD, CardSkeleton } from "@/components/overview/OverviewCard";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useFoodAdmin } from "@/hooks/useFoodAdmin";
import { useFoods } from "@/hooks/useFoods";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { toast } from "@/hooks/use-toast";
import { checkList, filterCounts, filtersFor, inView, showAgain, type FoodView } from "@/lib/nutrition/food-page";
import { foodCredit } from "@/lib/nutrition/food-source";
import { customFromQuery } from "@/lib/nutrition/search";
import type { Food } from "@/lib/nutrition/types";
import { cn, userRole } from "@/lib/utils";

const PAGE = 50;
const NONE: Record<FoodView, string> = {
  all: "The food list is empty.", verified: "No food is marked Verified yet.", mine: "You haven't added a food yet.",
  fails: "No food fails the check.", unverified: "No food is marked Unverified.", hidden: "No food is hidden.",
};
const count = (n: number) => n.toLocaleString("en-US");

type Opened = { n: number } & ({ action: "add"; name: string } | { action: "edit" | "delete"; food: Food });

export default function FoodListPage() {
  const { user } = useAuth();
  // Row security goes by who is signed in, also for an admin viewing as a coach.
  const viewerId = user?.id ?? "";
  const admin = userRole(user) === "admin";
  const viewer = useMemo(() => ({ id: viewerId, admin }), [viewerId, admin]);
  const { foods, read, refetch, addCustomFood } = useFoods({ fresh: true });
  const changes = useFoodAdmin();
  const wide = useMediaQuery("(min-width: 768px)");

  const list = useMemo(() => checkList(foods), [foods]);
  const counts = useMemo(() => filterCounts(list, viewer), [list, viewer]);
  const [view, setView] = useState<FoodView>("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const searched = useDeferredValue(query).trim();
  const found = useMemo(() => inView(list, viewer, view, searched), [list, viewer, view, searched]);
  const shown = useMemo(() => found.slice(0, limit), [found, limit]);
  const show = (next: FoodView) => { setView(next); setLimit(PAGE); };
  const search = (text: string) => { setQuery(text); setLimit(PAGE); };

  // Nothing is changed from a list that isn't there, is out of date, or is on its way.
  const waits = !read.loaded ? (read.waiting ? "Waiting for a connection to load the food list." : null)
    : read.waiting ? "Waiting for a connection to read the food list again."
      : read.fetching ? "Reading the food list again…" : null;
  const failed = read.failed && !read.fetching && !read.waiting;
  const blocked = !read.loaded ? "The food list isn't loaded."
    : waits ?? (read.failed ? "Couldn't load the food list again, so it may be out of date." : null);

  const [writing, setWriting] = useState(false);
  const busy = useRef(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const opening = useRef(0);
  const addButton = useRef<HTMLButtonElement>(null);
  const focus = useReturnFocus(shown.map((f) => f.id), () => addButton.current);

  const add = (name: string) => { if (!blocked) setOpened({ action: "add", name, n: ++opening.current }); };

  const write = async (what: string, request: () => Promise<void>, done?: () => void) => {
    if (busy.current) return;
    busy.current = true;
    setWriting(true);
    setRefusal(null);
    try {
      await request();
      done?.();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      setRefusal(`Couldn't ${what}: ${message}`);
      // The line is above the filters, out of sight from a row further down.
      toast({ title: `Couldn't ${what}`, description: message, variant: "destructive" });
    } finally {
      busy.current = false;
      setWriting(false);
    }
  };

  // The rows keep one function, so they aren't drawn again for every key typed.
  const act = (action: FoodAction, food: Food, opener: HTMLElement) => {
    focus.remember(food.id, opener);
    if (action === "edit" || action === "delete") { setOpened({ action, food, n: ++opening.current }); return; }
    focus.restore();
    if (blocked) return;
    if (action === "verify") void write(`verify ${food.name}`, () => changes.verify(food));
    else if (action === "hide") void write(`hide ${food.name}`, () => changes.setHidden(food.id, { hidden: true }));
    else {
      const { patch, unverified } = showAgain(food, list);
      void write(`show ${food.name}`, () => changes.setHidden(food.id, patch), () => {
        if (unverified) toast({ title: `${food.name} is shown again, no longer verified`, description: unverified });
      });
    }
  };
  // A change that works, from a dialog too, puts an earlier refusal away.
  const save = async (food: Food, patch: Record<string, unknown>) => { await changes.update(food, patch); setRefusal(null); };
  const remove = async (id: string) => { await changes.remove(id); setRefusal(null); };
  const latest = useRef(act);
  latest.current = act;
  const onAction = useCallback((action: FoodAction, food: Food, opener: HTMLElement) => latest.current(action, food, opener), []);
  const closed = () => { focus.restore(); setOpened(null); };

  const credit = useMemo(() => foodCredit(foods), [foods]);
  const label = filtersFor(admin).find((f) => f.id === view)!.label;
  const suggested = searched ? customFromQuery(searched).name || searched : "";

  return (
    <div className="space-y-5">
      <PageHeader
        title="Food list"
        subtitle="The foods meal plans are built from. A food stays unverified until an admin has checked it."
        actions={(
          <Button ref={addButton} type="button" aria-disabled={!!blocked} className={blocked ? "opacity-50" : undefined} onClick={() => add("")}>Add food</Button>
        )}
      />

      {/* Why every row's buttons are dead stays in sight, however far down the list. The offsets undo the padding of <main>. */}
      {failed || waits ? (
        <div className="sticky -top-4 z-20 space-y-2 bg-background py-2 md:-top-6 xl:-top-8">
          {failed ? (
            <div role="alert" className={cn(CARD, "flex flex-wrap items-center justify-between gap-3 text-sm")}>
              <span>
                <span className="block font-display text-lg font-medium">{read.loaded ? "Couldn't load the food list again, so it may be out of date." : "Couldn't load the food list"}</span>
                <span className="text-muted-foreground">{read.loaded ? "Nothing can be changed until it has been read." : "Check your connection and try again."}</span>
              </span>
              <Button type="button" variant="secondary" aria-label="Retry the food list" onClick={() => void refetch()}>Retry</Button>
            </div>
          ) : null}
          {waits ? <p role="status" className="text-sm text-muted-foreground">{waits}</p> : null}
        </div>
      ) : null}
      {refusal ? <p role="alert" className="rounded-md bg-danger-soft px-3 py-2.5 text-sm text-danger [overflow-wrap:anywhere]">{refusal}</p> : null}

      {!read.loaded ? (read.failed && !read.fetching ? null : <CardSkeleton label="Loading the food list" lines={8} />) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedTabs ariaLabel="Show" value={view} onChange={(id) => show(id as FoodView)}
              items={filtersFor(admin).map((f) => ({ ...f, count: counts[f.id] }))} />
            <SearchBox value={query} onChange={search} label="Search foods" className="sm:w-72" />
          </div>

          {found.length === 0 ? (
            <div className={cn(CARD, "text-sm")}>
              <p className="[overflow-wrap:anywhere]">{searched ? `No food matches “${searched}”${view === "all" ? "" : ` in ${label}`}.` : NONE[view]}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {searched && view !== "all" && inView(list, viewer, "all", searched).length ? (
                  <Button type="button" variant="secondary" onClick={() => show("all")}>Search all foods</Button>
                ) : null}
                {searched ? (
                  <Button type="button" variant="secondary" className="h-auto whitespace-normal [overflow-wrap:anywhere]" aria-disabled={!!blocked} onClick={() => add(suggested)}>
                    Add “{suggested}”
                  </Button>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              <FoodRows foods={shown} list={list} viewer={viewer} wide={wide} held={!!blocked || writing} onAction={onAction} />
              <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                <span className="tabular-nums">{count(shown.length)} of {count(found.length)} {found.length === 1 ? "food" : "foods"}</span>
                {shown.length < found.length ? (
                  <Button type="button" variant="secondary" onClick={() => setLimit((n) => n + PAGE)}>Show 50 more</Button>
                ) : null}
              </div>
            </>
          )}
          {credit ? <p className="text-xs text-muted-foreground">{credit}</p> : null}
        </>
      )}

      {opened?.action === "add" ? (
        <CustomFoodDialog key={opened.n} addCustomFood={addCustomFood} foods={foods} initialName={opened.name}
          onSaved={(food) => { setRefusal(null); toast({ title: `${food.name} added to your foods` }); }}
          onClose={() => { setOpened(null); addButton.current?.focus(); }} />
      ) : null}
      {opened?.action === "edit" ? (
        <FoodEditDialog key={opened.n} food={opened.food} admin={admin} list={list} blocked={blocked} save={save} onClosed={closed} />
      ) : null}
      {opened?.action === "delete" ? (
        <DeleteFoodDialog key={opened.n} food={opened.food} blocked={blocked} remove={remove} onClosed={closed} />
      ) : null}
    </div>
  );
}
