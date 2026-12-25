import { format } from "date-fns";
import { StatusChip } from "@/components/dash/StatusChip";
import { digestionWord, NONE, workoutChip, type Week, type WeekAverages } from "@/lib/check-ins";
import type { ProcessedCheckIn, RawDailyCheckIn } from "@/lib/checkin-utils";
import { energyWord, hungerWord, stressWord } from "@/lib/client-overview";

interface WeeklyCheckInTableProps {
  /** Newest first; the days inside one oldest first. */
  weeks: Week[];
  heading: "h2" | "h3";
  onEdit?: (date: Date) => void;
}

type Column = { label: string; full?: string; day: (c: RawDailyCheckIn) => React.ReactNode; average: (a: WeekAverages) => React.ReactNode };

const has = (v: unknown) => v !== null && v !== undefined && v !== "" && Number(v) !== 0;
const number = (v: unknown, unit = "", places?: number) =>
  (has(v) ? `${places === undefined ? Number(v).toLocaleString("en-US") : Number(v).toFixed(places)}${unit}` : NONE);
const outOfTen = (v: number | null | undefined) => (has(v) ? `${v}/10` : NONE);
/** The phone's word, then the stored number, quieter. No colour: a high stress isn't a good one. */
const worded = (word: (v: unknown) => string, v: number | null | undefined) =>
  (has(v) ? <>{word(v)} <span className="text-muted-foreground">{v}</span></> : NONE);

function Workout({ status }: { status: string | null | undefined }) {
  const chip = workoutChip(status);
  return chip ? <StatusChip tone={chip.tone} label={chip.label} dot={false} className="px-2" /> : <>{NONE}</>;
}

/** Every fact but the day and the workout, in the table's order. */
const COLUMNS: Column[] = [
  { label: "Weight", day: (c) => number(c.morning_weight, " kg", 1), average: (a) => number(a.weight, " kg", 1) },
  { label: "Calories", day: (c) => number(c.calorie_intake), average: (a) => number(a.calories) },
  { label: "Nutrition", day: (c) => outOfTen(c.nutrition_score), average: (a) => number(a.nutritionScore) },
  { label: "Workout", day: (c) => <Workout status={c.workout_status} />, average: (a) => (a.totalWorkouts ? <><span className="whitespace-nowrap">{a.workoutsDone} of {a.totalWorkouts}</span> strength</> : NONE) },
  { label: "Steps", day: (c) => number(c.daily_steps), average: (a) => number(a.steps) },
  { label: "Sleep", day: (c) => number(c.sleep_hours, " h", 1), average: (a) => number(a.sleep, " h", 1) },
  { label: "Stress", day: (c) => worded(stressWord, c.stress_level), average: (a) => number(a.stress) },
  { label: "Energy", day: (c) => worded(energyWord, c.energy_level), average: (a) => number(a.energy) },
  { label: "Hunger", day: (c) => worded(hungerWord, c.hunger_level), average: (a) => number(a.hunger) },
  { label: "Digestion", day: (c) => digestionWord(c.digestion), average: () => NONE },
  { label: "Water", day: (c) => number(c.water_liters, " l", 1), average: (a) => number(a.water, " l", 1) },
  { label: "Perf.", full: "Workout performance", day: (c) => outOfTen(c.workout_performance), average: (a) => number(a.performance) },
];

const dayName = (date: Date) => format(date, "EEE d MMM");

/** For the client the day is a button (a click anywhere in the row or card does the same); for a coach it is text. */
function DayName({ day, edit }: { day: ProcessedCheckIn; edit: boolean }) {
  const words = dayName(day.date);
  if (!edit) return <span className="whitespace-nowrap">{words}</span>;
  return (
    <button type="button" aria-label={`${day.status === "missed" ? "Add" : "Edit"} the check-in for ${words}`}
      className="min-h-11 whitespace-nowrap rounded-sm text-left underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-0">
      {words}
    </button>
  );
}

/** Percent of the width for the day and then each column, the same in every week so the columns line up down the page. */
const WIDTHS = [10, 7, 6, 7, 9.5, 6.5, 5, 11, 7.5, 11, 9, 5, 5.5];

const CELL = "px-1 py-2 align-middle first:pl-3 last:pr-3 min-[1440px]:px-1.5";
const STICKY = "sticky left-0 z-10 bg-card";

export function WeeklyCheckInTable({ weeks, heading: Heading, onEdit }: WeeklyCheckInTableProps) {
  return (
    <div className="space-y-4">
      {weeks.map((week) => {
        const id = `check-in-week-${week.number}`;
        return (
          <section key={week.number} aria-labelledby={id} className="overflow-hidden rounded-lg bg-card shadow-raised">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-5 py-4">
              <Heading id={id} className="font-display text-lg font-medium leading-6 text-foreground">{week.name}</Heading>
              <p className="text-xs tabular-nums text-muted-foreground">Average weight {number(week.averages.weight, " kg", 1)}</p>
            </div>

            {/* Phone: one card per day, a missed one a single line */}
            <ul className="space-y-2 px-3 pb-3 md:hidden">
              {week.days.map((day) => (
                <li key={day.dateString} onClick={() => onEdit?.(day.date)}
                  className={day.originalCheckIn ? "rounded-md bg-sunken p-3 shadow-sunken" : "rounded-md px-3 py-1.5"}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground"><DayName day={day} edit={!!onEdit} /></span>
                    {day.originalCheckIn ? <Workout status={day.originalCheckIn.workout_status} /> : <span className="text-xs text-muted-foreground">No check-in</span>}
                  </div>
                  {day.originalCheckIn ? <Facts values={COLUMNS.map((col) => [col, col.day(day.originalCheckIn!)])} /> : null}
                </li>
              ))}
              <li className="rounded-md border border-border p-3">
                <p className="text-sm font-semibold text-foreground">Week average</p>
                <Facts values={COLUMNS.filter((col) => col.label !== "Digestion").map((col) => [col, col.average(week.averages)])} workout />
              </li>
            </ul>

            <div className="hidden overflow-x-auto md:block">
              <table aria-labelledby={id} className="w-full min-w-[940px] table-fixed border-collapse text-left text-[13px] tabular-nums text-foreground">
                <colgroup>{WIDTHS.map((width, i) => <col key={i} style={{ width: `${width}%` }} />)}</colgroup>
                <thead>
                  <tr className="border-y border-border">
                    <th scope="col" className={`${CELL} ${STICKY} text-xs font-medium text-muted-foreground`}>Day</th>
                    {COLUMNS.map((col) => (
                      <th key={col.label} scope="col" className={`${CELL} text-xs font-medium text-muted-foreground`}>
                        {col.full ? <abbr title={col.full} aria-label={col.full} className="no-underline">{col.label}</abbr> : col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {week.days.map((day) => (
                    <tr key={day.dateString} onClick={() => onEdit?.(day.date)} className={`h-11 border-b border-border ${onEdit ? "cursor-pointer hover:bg-secondary/50" : ""}`}>
                      <th scope="row" className={`${CELL} ${STICKY} font-semibold`}><DayName day={day} edit={!!onEdit} /></th>
                      {day.originalCheckIn
                        ? COLUMNS.map((col) => <td key={col.label} className={CELL}>{col.day(day.originalCheckIn!)}</td>)
                        : <td colSpan={COLUMNS.length} className={`${CELL} text-muted-foreground`}>No check-in</td>}
                    </tr>
                  ))}
                  <tr className="h-11 bg-secondary font-semibold">
                    <th scope="row" className={`${CELL} sticky left-0 z-10 bg-secondary`}>Average</th>
                    {COLUMNS.map((col) => <td key={col.label} className={CELL}>{col.average(week.averages)}</td>)}
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** The phone's labelled facts. The workout is the chip above a day's facts, so it is listed only for the average. */
function Facts({ values, workout }: { values: [Column, React.ReactNode][]; workout?: boolean }) {
  return (
    <dl className="mt-2 grid grid-cols-3 gap-x-2 gap-y-2">
      {values.filter(([col]) => workout || col.label !== "Workout").map(([col, value]) => (
        <div key={col.label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{col.full ? "Performance" : col.label}</dt>
          <dd className="text-sm font-medium tabular-nums text-foreground [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
