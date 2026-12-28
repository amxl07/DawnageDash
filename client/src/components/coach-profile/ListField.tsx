import { useId, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { nearLimit, type Line } from "@/lib/coach-profile-draft";
import { cn } from "@/lib/utils";

export interface ListFieldProps {
  label: string;
  /** When the card above it says the same. */
  hideLabel?: boolean;
  note?: string;
  /** What one line is: "specialty". */
  one: string;
  lines: Line[];
  most: number;
  /** The most characters of a line. */
  longest: number;
  /** Each line has a year beside it. */
  withYear?: boolean;
  /** What is wrong, by the line's id, or that with "-year". */
  problems: Map<string, string>;
  onChange: (lines: Line[]) => void;
}

/** A list with one input per line. Enter goes on to the next, and after the last one adds another. */
export function ListField({ label, hideLabel, note, one, lines, most, longest, withYear, problems, onChange }: ListFieldProps) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  /** The line that gets the focus once it is there. */
  const next = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (next.current) root.current?.querySelector<HTMLElement>(`[data-line="${next.current}"]`)?.focus();
    next.current = null;
  });
  const One = one[0].toUpperCase() + one.slice(1);
  const blank = (): Line => ({ id: crypto.randomUUID(), text: "", ...(withYear ? { year: "" } : {}) });
  const isBlank = (line: Line) => !line.text.trim() && !line.year?.trim();
  const room = lines.length < most;

  const add = () => { const line = blank(); next.current = line.id; onChange([...lines, line]); };
  const change = (line: Line, to: Partial<Line>) => onChange(lines.map((each) => (each.id === line.id ? { ...each, ...to } : each)));
  const remove = (n: number) => {
    const left = lines.length > 1 ? lines.filter((_, i) => i !== n) : [blank()];   // there is always a line to type into
    next.current = left[Math.min(n, left.length - 1)].id;
    onChange(left);
  };
  const onEnter = (event: KeyboardEvent, n: number) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;   // the Enter that ends a word in a keyboard for Hindi or Malayalam isn't meant for us
    event.preventDefault();
    if (n < lines.length - 1) root.current?.querySelector<HTMLElement>(`[data-line="${lines[n + 1].id}"]`)?.focus();
    else if (room && !isBlank(lines[n])) add();
  };

  return (
    <div ref={root} role="group" aria-labelledby={id} className="min-w-0 space-y-1.5">
      <h3 id={id} className={cn("text-sm font-medium leading-6 text-foreground", hideLabel && "sr-only")}>{label}</h3>
      {note ? <p className="pb-1 text-sm text-muted-foreground">{note}</p> : null}
      <ul className={cn("space-y-2", withYear && "max-sm:space-y-5")}>
        {lines.map((line, i) => {
          const name = `${One} ${i + 1}`;
          const wrong = problems.get(line.id);
          const wrongYear = problems.get(`${line.id}-year`);
          const near = wrong ? null : nearLimit(line.text, longest);
          const noteId = `${id}-${line.id}`;
          return (
            <li key={line.id} className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                <Input
                  data-line={line.id} aria-label={name} autoComplete="off" value={line.text}
                  aria-invalid={!!wrong} aria-describedby={wrong || near ? noteId : undefined}
                  onChange={(event) => change(line, { text: event.target.value })} onKeyDown={(event) => onEnter(event, i)}
                  className={cn("min-w-0 flex-1", withYear && "basis-full sm:basis-0", wrong && "border-danger")}
                />
                {withYear ? (
                  <Input
                    aria-label={`Year of ${one} ${i + 1}`} placeholder="Year" inputMode="numeric" autoComplete="off" value={line.year ?? ""}
                    aria-invalid={!!wrongYear} aria-describedby={wrongYear ? `${noteId}-year` : undefined}
                    onChange={(event) => change(line, { year: event.target.value })} onKeyDown={(event) => onEnter(event, i)}
                    className={cn("w-24 tabular-nums", wrongYear && "border-danger")}
                  />
                ) : null}
                {lines.length > 1 || !isBlank(line) ? (
                  <Button type="button" variant="ghost" size="icon" className="ml-auto shrink-0 text-muted-foreground" aria-label={`Remove ${line.text.trim() || `${one} ${i + 1}`}`} onClick={() => remove(i)}>
                    <X aria-hidden />
                  </Button>
                ) : null}
              </div>
              {wrong ? <p id={noteId} className="text-xs font-medium text-danger">{wrong}</p> : near ? <p id={noteId} className="text-xs text-muted-foreground">{near}</p> : null}
              {wrongYear ? <p id={`${noteId}-year`} className="text-xs font-medium text-danger">{wrongYear}</p> : null}
            </li>
          );
        })}
      </ul>
      {room
        ? <Button type="button" variant="ghost" className="-ml-3 px-3 text-brand-ink" onClick={add}><Plus aria-hidden />Add {/^[aeiou]/.test(one) ? "an" : "a"} {one}</Button>
        : <p className="text-xs text-muted-foreground">{most} is the most.</p>}
    </div>
  );
}
