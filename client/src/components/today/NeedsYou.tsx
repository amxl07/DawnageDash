/** The queue of clients who need the coach, and where the keyboard goes when a card leaves it. */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { PackageSelectDialog, type PackageType } from "@/components/PackageSelectDialog";
import { useClientChanges } from "@/hooks/useClientChanges";
import { needsYou, rosterCounts, type RosterEntry } from "@/lib/coach-roster";
import { ClientCard } from "./ClientCard";
import { NotOnToday } from "./NotOnToday";

const SHOWN = 5;

/**
 * A card the coach has acted on: who, who stood before it (null when it had already left), and what says that it has
 * followed. `held`: the focus moves only if the card takes it along.
 */
interface Acted { id: string; before: string[] | null; done: (entry: RosterEntry) => boolean; held?: boolean }

const EMPTY = "rounded-[22px] bg-card p-6 text-sm shadow-raised";
const LINK = "inline-flex min-h-11 items-center font-semibold text-brand-ink underline underline-offset-2";

export function NeedsYou({ entries, today }: { entries: RosterEntry[]; today: Date }) {
  const queue = useMemo(() => needsYou(entries), [entries]);
  const [all, setAll] = useState(false);
  const shown = all ? queue : queue.slice(0, SHOWN);
  const more = queue.length - shown.length;
  const counts = useMemo(() => rosterCounts(entries), [entries]);
  const { silent } = counts;

  const list = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const acted = useRef<Acted | null>(null);
  const expanded = useRef(false);

  const cards = () => Array.from(list.current?.querySelectorAll<HTMLElement>("[data-client]") ?? []);
  const cardOf = (id: string) => cards().find((card) => card.dataset.client === id);
  const first = (card: HTMLElement | undefined) => card?.querySelector<HTMLElement>("a, button");
  // Read while rendering: the cards on the page are still those from before this change.
  const holding = useRef<string>();
  holding.current = document.activeElement?.closest<HTMLElement>("[data-client]")?.dataset.client;

  const acting = (id: string, done: Acted["done"]) => {
    const at = queue.findIndex((e) => e.id === id);
    acted.current = { id, before: at < 0 ? null : queue.slice(0, at).map((e) => e.id), done };
  };
  /** Where the card stands now: after those before it that are still in the queue, however many have left meanwhile. */
  const placeOf = (before: string[]) => before.filter((id) => queue.some((e) => e.id === id)).length;

  /** Once the card that was acted on has left or changed: focus what there is to do next, unless the coach has moved on. */
  const settle = () => {
    const was = acted.current;
    if (!was) return;
    const entry = queue.find((e) => e.id === was.id);
    if (entry && !was.done(entry)) return;
    if (was.held && holding.current !== was.id) { acted.current = null; return; }
    const focused = document.activeElement;
    // While a dialog has the focus, its closing settles this.
    if (focused?.closest('[role="dialog"]')) return;
    acted.current = null;
    if (focused && focused !== document.body) return;
    const next = entry ? cardOf(entry.id)?.querySelector<HTMLElement>("[data-primary]") : was.before && first(cards()[placeOf(was.before)]);
    (next ?? heading.current)?.focus();
  };

  useEffect(() => {
    if (expanded.current) {
      expanded.current = false;
      first(cards()[SHOWN])?.focus();
    }
    settle();
  });

  // The renewal dialog. Who it is for stays after it closes, so that it keeps its words while it fades.
  const { savePackage } = useClientChanges();
  const [renewing, setRenewing] = useState<RosterEntry | null>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const renew = async (packageType: PackageType, duration: number, startDate?: string) => {
    if (!renewing) return;
    setSaving(true);
    acting(renewing.id, (e) => !e.pkg.toRenew);
    if (await savePackage(renewing, { package: packageType, duration, startDate })) setOpen(false);
    else acted.current = null;
    setSaving(false);
  };

  /** The dialog has no trigger of its own to hand the focus back to. */
  const afterDialog = (event: Event) => {
    event.preventDefault();
    // The card may have left, and the focus moved on, while the dialog was closing.
    const focused = document.activeElement;
    if (focused && focused !== document.body && !focused.closest('[role="dialog"]')) return;
    const card = renewing ? cardOf(renewing.id) : undefined;
    const before = acted.current?.before;
    const target = card?.querySelector<HTMLElement>("[data-primary]") ?? (before ? first(cards()[placeOf(before)]) : null) ?? heading.current;
    target?.focus();
    if (!card) acted.current = null;
  };

  return (
    <section aria-labelledby="needs-you" className="min-w-0 flex-1 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="needs-you" ref={heading} tabIndex={-1} className="rounded-sm font-display text-[21px] font-medium leading-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Needs you
        </h2>
        {entries.length ? <Link href="/coach/clients" className={`-my-2 text-sm ${LINK}`}>All clients</Link> : null}
      </div>

      {!entries.length ? (
        <div className={EMPTY}>
          <p className="font-display text-base font-semibold">No clients yet</p>
          <p className="mt-1 text-muted-foreground">Claim a client and they show up here when they need you.</p>
          <Link href="/coach/claim" className={`mt-2 ${LINK}`}>Claim clients</Link>
        </div>
      ) : !counts.current ? (
        <div className={EMPTY}>
          <p className="font-display text-base font-semibold">No active clients right now.</p>
          <p className="mt-1 text-muted-foreground">Nobody on your list is in a program at the moment.</p>
        </div>
      ) : !queue.length && silent ? (
        <div className={EMPTY}>
          <p className="font-display text-base font-semibold">Everyone's on track.</p>
          <p className="mt-1 tabular-nums text-muted-foreground">{silent === 1 ? "1 client hasn't" : `${silent} clients haven't`} checked in for 3+ days.</p>
          <Link href="/coach/clients?view=silent" className={`mt-2 ${LINK}`}>See who</Link>
        </div>
      ) : !queue.length ? (
        <div className={EMPTY}>
          <p className="font-display text-base font-semibold">Everyone's on track. Nice work.</p>
          <Link href="/coach/clients" className={`mt-2 ${LINK}`}>Go to Clients</Link>
        </div>
      ) : null}

      <div ref={list} className="space-y-3">
        {shown.map((entry) => (
          <ClientCard
            key={entry.id}
            entry={entry}
            today={today}
            onRenew={() => { setRenewing(entry); setOpen(true); }}
            onReviewing={() => acting(entry.id, (e) => e.review.state !== "to_review")}
            // The card stays. Should the roster, read again, drop it, the focus it holds is not lost with it.
            onReviewFailed={() => { if (acted.current?.id === entry.id) acted.current = { ...acted.current, done: () => false, held: true }; }}
          />
        ))}
      </div>

      {more > 0 ? (
        <Button type="button" variant="ghost" className="text-brand-ink tabular-nums" onClick={() => { expanded.current = true; setAll(true); }}>
          Show {more} more
        </Button>
      ) : null}

      <NotOnToday counts={counts} />

      {renewing ? (
        <PackageSelectDialog
          mode="renew"
          open={open}
          onOpenChange={setOpen}
          onConfirm={renew}
          isLoading={saving}
          clientName={renewing.name}
          initialPackage={renewing.packageName.toLowerCase() as PackageType}
          initialDuration={renewing.pkg.months}
          initialStartDate={renewing.pkg.endDate}
          onCloseAutoFocus={afterDialog}
        />
      ) : null}
    </section>
  );
}
