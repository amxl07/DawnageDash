import { useId, type ReactNode } from "react";
import type { MealLog } from "@shared/meal-log";
import { StatusChip } from "@/components/dash/StatusChip";
import { MealAnswer } from "@/components/meals/MealAnswer";
import type { MealWeek } from "@/components/meals/MealDay";
import { MealPhoto } from "@/components/meals/MealPhoto";
import { foodsEaten, loggedWords, mealName, plannedText, standingChip, totalWords } from "@/lib/meals";

/** One side of the comparison: what it is, the foods, and the sum. */
function Side({ label, total, children }: { label: string; total: string | null; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 space-y-1.5 text-sm text-foreground [overflow-wrap:anywhere]">
        {children}
        {total ? <p className="font-semibold tabular-nums">{total}</p> : null}
      </dd>
    </div>
  );
}

const Text = ({ children }: { children: ReactNode }) => <p className="whitespace-pre-wrap">{children}</p>;

/** A logged meal beside what was planned when it was logged, whatever the plan says now, and the coach's answer. */
export function LoggedMeal({ log, week }: { log: MealLog; week: MealWeek }) {
  const { name, photos } = week;
  const id = useId();
  const chip = standingChip(log);
  const { planned } = log;
  const plan = planned && plannedText(planned);
  const foods = foodsEaten(log);
  const asPlanned = log.status === "as_planned";
  return (
    <article aria-labelledby={id} className="space-y-3 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <h4 id={id} className="font-display text-sm font-semibold text-foreground">{mealName(log.meal_type)}</h4>
        {chip ? <StatusChip {...chip} /> : null}
      </div>
      <div className="flex flex-col gap-4 sm:flex-row">
        <MealPhoto log={log} photos={photos} size="meal" />
        <dl className="grid min-w-0 flex-1 gap-x-8 gap-y-3 sm:auto-cols-fr sm:grid-flow-col">
          {planned ? (
            <Side label={asPlanned ? "Planned and eaten" : "Planned"} total={(asPlanned && totalWords(log)) || totalWords(planned)}>
              {plan ? <Text>{plan}</Text> : null}
            </Side>
          ) : null}
          {log.status === "other" ? (
            <Side label="Eaten" total={totalWords(log) ?? (chip?.label === "No numbers" ? null : "No numbers")}>
              {foods.length ? (
                <ul className="space-y-1.5">
                  {foods.map((food, i) => (
                    <li key={i}>
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0">{food.name}{food.amount ? <span className="text-muted-foreground"> · {food.amount}</span> : null}</span>
                        {food.calories ? <span className="shrink-0 tabular-nums text-muted-foreground">{food.calories}</span> : null}
                      </span>
                      {food.typed ? <span className="block text-xs text-muted-foreground">Typed in by {name ?? "the client"}</span> : null}
                    </li>
                  ))}
                </ul>
              ) : <p className="text-muted-foreground">No foods listed</p>}
            </Side>
          ) : null}
        </dl>
      </div>
      {log.note?.trim() ? (
        <p className="whitespace-pre-wrap rounded-md bg-sunken px-4 py-3 text-sm text-foreground [overflow-wrap:anywhere]">
          <span className="block text-xs text-muted-foreground">{name ? `${name}'s note` : "Note"}</span>{log.note.trim()}
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">{loggedWords(log)}</p>
      <MealAnswer log={log} week={week} />
    </article>
  );
}
