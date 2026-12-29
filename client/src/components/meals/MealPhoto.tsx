import { useEffect, useRef } from "react";
import { ImageOff } from "lucide-react";
import type { MealLog } from "@shared/meal-log";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { dayText, mealName, type PhotoState } from "@/lib/meals";
import { cn } from "@/lib/utils";

/** The photos of a week: how each one stands, its address, and what to do when it doesn't come. */
export interface MealPhotos {
  stateOf: (log: MealLog) => PhotoState;
  urlOf: (log: MealLog) => string | undefined;
  onBroken: (url: string) => void;
  retry: () => void;
}

const BOX = { row: "h-14 w-14 rounded-md", meal: "h-28 w-28 rounded-lg" };

/** Focus on what came instead of a Retry that was pressed, unless the coach has gone on to something else. */
export function useFocusAfterRetry<T extends HTMLElement>(there: boolean) {
  const target = useRef<T>(null);
  const pressed = useRef(false);
  useEffect(() => {
    if (!there || !pressed.current) return;
    pressed.current = false;
    if (!document.activeElement || document.activeElement === document.body) target.current?.focus();
  });
  return { target, pressed: () => { pressed.current = true; } };
}

/** The photo of one meal: a square that opens it whole. In a row there is no room for words, so the row says what is missing. */
export function MealPhoto({ log, photos, size }: { log: MealLog; photos: MealPhotos; size: "row" | "meal" }) {
  const state = photos.stateOf(log);
  const url = photos.urlOf(log);
  const { target, pressed } = useFocusAfterRetry<HTMLButtonElement>(state === "there");
  const name = mealName(log.meal_type);

  if (state === "none" || (state === "deleted" && size === "row")) return null;
  if (state === "loading") return <Skeleton className={cn(BOX[size], "shrink-0 bg-secondary")} />;
  if (state !== "there") {
    return (
      <div className={cn(BOX[size], "flex shrink-0 flex-col items-center justify-center gap-1 bg-sunken p-2 text-center text-xs text-muted-foreground shadow-sunken")}>
        {size === "row" ? <ImageOff aria-hidden className="h-4 w-4" /> : state === "deleted" ? "Photo deleted after 60 days" : (
          <>
            Photo unavailable
            <Button type="button" size="sm" variant="ghost" className="min-h-11 px-3" onClick={() => { pressed(); photos.retry(); }}>Retry</Button>
          </>
        )}
      </div>
    );
  }
  const image = { src: url, referrerPolicy: "no-referrer", onError: () => photos.onBroken(url!) } as const;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          ref={target} type="button" aria-label={`Photo of ${name.toLowerCase()}, ${dayText(log.date)}`}
          className={cn(BOX[size], "shrink-0 overflow-hidden border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card")}
        >
          <img key={url} {...image} alt="" className="h-full w-full object-cover" />
        </button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined} className="max-w-3xl">
        <DialogTitle className="pr-8 leading-6">{name} · {dayText(log.date)}</DialogTitle>
        <img {...image} alt={`What was eaten: ${name.toLowerCase()}`} className="mx-auto max-h-[75vh] max-w-full rounded-lg" />
      </DialogContent>
    </Dialog>
  );
}
