import { useCallback, useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useSearch } from "wouter";
import type { MealLog } from "@shared/meal-log";
import { useClientRow } from "@/components/client/ClientHeader";
import { MealDay, useFocusOn, type MealWeek } from "@/components/meals/MealDay";
import type { MealPhotos } from "@/components/meals/MealPhoto";
import { CARD, CardError, CardSkeleton } from "@/components/overview/OverviewCard";
import { Section } from "@/components/training/Section";
import { Accordion } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useAnswerMeal, useFirstMeal, useMealLogs, useMealPhotoUrls } from "@/hooks/useMealLogs";
import { useToday } from "@/hooks/useToday";
import { firstName } from "@/lib/client-facts";
import { askedDay, daysShown, mondayOf, photoOf, sundayOf, weekLater, weekWords } from "@/lib/meals";
import { cn, userRole } from "@/lib/utils";

/** What a client ate, a week on one page, beside their plan. `?day=` opens one day in its week. */
export function MealsLogged({ clientId }: { clientId: string }) {
  const { user } = useAuth();
  const { data: client } = useClientRow(clientId);
  const name = firstName(client?.full_name);
  const today = format(useToday(), "yyyy-MM-dd");
  const asked = askedDay(new URLSearchParams(useSearch()).get("day"), today);
  const [chosen, setChosen] = useState<string | null>(asked && mondayOf(asked));   // null: this week, also when a new one begins
  const [open, setOpen] = useState<string[]>(asked ? [asked] : []);
  useEffect(() => {
    if (!asked) return;
    setChosen(mondayOf(asked));
    setOpen((days) => (days.includes(asked) ? days : [...days, asked]));
  }, [asked]);
  // The day takes the focus once. After that it can be closed and opened like any other.
  const [taken, setTaken] = useState<string | null>(null);

  const thisWeek = mondayOf(today);
  const monday = chosen ?? thisWeek;
  const { logs, replies, failed, retry } = useMealLogs(clientId, monday, sundayOf(monday));
  const first = useFirstMeal(clientId);
  const photos = usePhotos(clientId, logs, today);
  const answer = useAnswerMeal(clientId);

  const atEnd = monday >= thisWeek;
  const atStart = first.day === null || (!!first.day && monday <= mondayOf(first.day));
  const go = (weeks: number) => { const next = weekLater(monday, weeks); setChosen(next === thisWeek ? null : next); };
  const step = (label: string, off: boolean, weeks: number) => (
    // Not disabled: that would drop the keyboard's place at the first and the last week.
    <Button type="button" variant="outline" aria-disabled={off} className="px-4 aria-disabled:cursor-default aria-disabled:opacity-50" onClick={() => { if (!off) go(weeks); }}>
      {weeks < 0 ? <ChevronLeft aria-hidden className="h-4 w-4" /> : null}{label}{weeks > 0 ? <ChevronRight aria-hidden className="h-4 w-4" /> : null}
    </Button>
  );

  const week: MealWeek = { name, photos, replies: replies ?? new Map(), mayReply: userRole(user) === "coach", answer, focusOn: asked !== taken ? asked : null, onFocused: setTaken };
  const none = logs?.length === 0;
  return (
    <Section
      title="Meals logged"
      actions={(
        <div className="flex flex-wrap items-center gap-2">
          {step("Earlier", atStart, -1)}
          <p aria-live="polite" className="min-w-[7.5rem] text-center text-sm text-muted-foreground">{weekWords(monday, today)}</p>
          {step("Later", atEnd, 1)}
        </div>
      )}
    >
      {failed ? <CardError what={name ? `${name}'s meals` : "the meals"} onRetry={retry} />
        : !client || !logs || !replies || (none && first.day === undefined && !first.failed) ? <CardSkeleton label="Loading the meals" lines={5} />
        : none ? <EmptyWeek never={first.day === null} week={week} />
        : (
          <Accordion type="multiple" value={open} onValueChange={setOpen} className="divide-y divide-border rounded-lg bg-card shadow-raised">
            {daysShown(monday, logs, today).map((day) => <MealDay key={day} day={day} logs={logs.filter((log) => log.date === day)} open={open.includes(day)} week={week} />)}
          </Accordion>
        )}
    </Section>
  );
}

/** `never`: there is no meal in any week, so it also says where clients log them. */
function EmptyWeek({ never, week: { name, focusOn, onFocused } }: { never: boolean; week: MealWeek }) {
  const line = useRef<HTMLParagraphElement>(null);
  useFocusOn(line, !!focusOn, () => onFocused(focusOn!));
  return (
    <div className={cn(CARD, "space-y-1 text-sm text-muted-foreground")}>
      <p ref={line} tabIndex={-1} className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{never ? `${name ?? "This client"} hasn’t logged a meal yet.` : "No meals logged this week"}</p>
      {never ? <p>Clients log meals in the web app. The phone app has it from its next version on.</p> : null}
    </div>
  );
}

/** The week's photos with their addresses. One that has none, or whose picture doesn't arrive, is unavailable until Retry. */
function usePhotos(clientId: string, logs: MealLog[] | undefined, today: string): MealPhotos {
  const { urls, failed, retry } = useMealPhotoUrls(clientId, (logs ?? []).flatMap((log) => (log.photo && !log.photo_removed_at ? [log.photo] : [])));
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set());
  const urlOf = (log: MealLog) => (log.photo ? urls.get(log.photo) : undefined);
  return {
    urlOf,
    stateOf: (log) => {
      const state = photoOf(log, urlOf(log), today);
      return (state === "loading" && failed) || (state === "there" && broken.has(urlOf(log)!)) ? "unavailable" : state;
    },
    onBroken: useCallback((url: string) => setBroken((all) => new Set([...Array.from(all), url])), []),
    retry: () => { setBroken(new Set()); retry(); },
  };
}
