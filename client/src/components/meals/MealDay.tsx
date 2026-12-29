import { useEffect, useRef, type RefObject } from "react";
import { LOGGED_MEALS, type MealLog } from "@shared/meal-log";
import { AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { LoggedMeal } from "@/components/meals/LoggedMeal";
import { MealPhoto, useFocusAfterRetry, type MealPhotos } from "@/components/meals/MealPhoto";
import type { MealReply, useAnswerMeal } from "@/hooks/useMealLogs";
import { dayText, dayWords } from "@/lib/meals";

/** What every day of the week needs to know. */
export interface MealWeek {
  /** The client's first name, if they gave one. */
  name: string | null;
  photos: MealPhotos;
  replies: Map<string, MealReply>;
  /** The client's coach answers; an admin only reads. */
  mayReply: boolean;
  answer: ReturnType<typeof useAnswerMeal>;
  /** The day that is to take the focus: what an alert names. */
  focusOn: string | null;
  onFocused: (day: string) => void;
}

/** Puts the focus on the element, once, when it is for the day that was asked for. */
export function useFocusOn(target: RefObject<HTMLElement>, asked: boolean, onFocused: () => void) {
  useEffect(() => {
    if (!asked || !target.current) return;
    target.current.focus({ preventScroll: true });
    target.current.scrollIntoView({ block: "center" });
    onFocused();
  }, [asked, onFocused, target]);
}

const FACTS = "flex min-w-0 flex-1 flex-wrap gap-x-4 gap-y-0.5 text-sm font-normal sm:grid sm:grid-cols-[6rem_1fr_1.4fr_1.4fr] sm:items-baseline";
const DAY = "w-full font-display text-base font-medium text-foreground sm:w-auto";
const Quiet = ({ children }: { children: string | null }) => (children ? <span className="block text-xs text-muted-foreground">{children}</span> : null);

/** The photos of a closed day. Opened, each stands with its meal. */
function DayPhotos({ logs, photos }: { logs: MealLog[]; photos: MealPhotos }) {
  const missing = logs.filter((log) => photos.stateOf(log) === "unavailable").length;
  const { target, pressed } = useFocusAfterRetry<HTMLDivElement>(missing === 0);
  if (!logs.some((log) => !["none", "deleted"].includes(photos.stateOf(log)))) return null;
  return (
    <div ref={target} tabIndex={-1} className="flex flex-wrap items-center gap-2 px-[22px] pb-4 focus-visible:outline-none">
      {logs.map((log) => <MealPhoto key={log.id} log={log} photos={photos} size="row" />)}
      {missing ? (
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          {missing === 1 ? "Photo unavailable" : `${missing} photos unavailable`}
          <Button type="button" size="sm" variant="ghost" className="min-h-11 px-3" onClick={() => { pressed(); photos.retry(); }}>Retry</Button>
        </span>
      ) : null}
    </div>
  );
}

/** One day: how it went against the plan, and its meals when it is opened. A day without a meal is one quiet line. */
export function MealDay({ day, logs, open, week }: { day: string; logs: MealLog[]; open: boolean; week: MealWeek }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const { focusOn, onFocused, photos } = week;
  useFocusOn(logs.length ? trigger : line, focusOn === day, () => onFocused(day));
  if (!logs.length) {
    return (
      <div ref={line} tabIndex={-1} className="flex flex-wrap items-baseline gap-x-4 px-[22px] py-3 first:rounded-t-lg last:rounded-b-lg text-sm text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:grid sm:grid-cols-[6rem_1fr] sm:items-baseline">
        <span className="font-display text-base">{dayText(day)}</span>
        <span>Nothing logged</span>
      </div>
    );
  }
  const words = dayWords(logs);
  const inOrder = [...logs].sort((a, b) => LOGGED_MEALS.indexOf(a.meal_type) - LOGGED_MEALS.indexOf(b.meal_type));
  return (
    <AccordionItem value={day} className="border-0">
      <AccordionTrigger ref={trigger} className="gap-3 rounded-lg px-[22px] py-4 text-left hover:no-underline">
        <span className={FACTS}>
          <span className={DAY}>{dayText(day)}</span>
          <span className="text-foreground">{words.meals}</span>
          <span className="tabular-nums text-muted-foreground">{words.calories}<Quiet>{words.withoutCalories}</Quiet></span>
          <span className="tabular-nums text-muted-foreground">{words.protein}<Quiet>{words.withoutProtein}</Quiet></span>
        </span>
      </AccordionTrigger>
      {open ? null : <DayPhotos logs={inOrder} photos={photos} />}
      {/* The padding is inside: what opens and closes cuts off a ring or a shadow at its edge. */}
      <AccordionContent className="px-[22px] pb-2 pt-0">
        <div className="divide-y divide-border border-t border-border">
          {inOrder.map((log) => <LoggedMeal key={log.id} log={log} week={week} />)}
        </div>
      </AccordionContent>
    </AccordionItem>
  );
}
