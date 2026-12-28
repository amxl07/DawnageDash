import { useId, type ReactNode } from "react";
import { RUN_TYPES, WEEKDAYS, targetText, type PlanProblem, type PlannedRun } from "@shared/running-plan";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusChip } from "@/components/dash/StatusChip";
import type { RunDraft } from "@/lib/running-draft";
import { cn } from "@/lib/utils";

/** A select that looks as the app's text fields do. */
export const SELECT = "h-11 w-full rounded-md border border-input bg-sunken px-3 text-base text-foreground shadow-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background disabled:opacity-50 md:text-sm";

export interface FieldProps { id: string; "aria-invalid": boolean; "aria-describedby": string | undefined }

/** A labelled field with its problem below it, or a note while there is none. `hideLabel`: when what is above it says the same. */
export function Field({ label, error, note, hideLabel, className, children }: { label: string; error?: string; note?: string | null; hideLabel?: boolean; className?: string; children: (props: FieldProps) => ReactNode }) {
  const id = useId();
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <Label htmlFor={id} className={cn(hideLabel && "sr-only")}>{label}</Label>
      {children({ id, "aria-invalid": !!error, "aria-describedby": error ? `${id}-error` : note ? `${id}-note` : undefined })}
      {error ? <p id={`${id}-error`} className="text-xs font-medium text-danger">{error}</p>
        : note ? <p id={`${id}-note`} className="text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}

/** One run of a week, to fill in. */
export function RunFields({ run, problems, onChange, onRemove }: { run: RunDraft; problems: PlanProblem[]; onChange: (change: Partial<RunDraft>) => void; onRemove: () => void }) {
  const id = useId();
  const day = WEEKDAYS[run.day - 1];
  const error = (field: PlanProblem["field"]) => problems.find((problem) => problem.runId === run.id && problem.field === field)?.message;
  const bad = (message: string | undefined) => message && "border-danger";
  return (
    <div role="group" aria-labelledby={`${id}-name`} data-run={run.id} className="space-y-3 py-4">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
        <h4 id={`${id}-name`} className="font-display text-sm font-semibold text-foreground">{day}'s run</h4>
        <Button type="button" variant="ghost" size="sm" className="-mr-3 min-h-11 text-danger" aria-describedby={`${id}-name`} onClick={onRemove}>Remove run</Button>
      </div>
      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-4">
        <Field label="Day" error={error("day")}>
          {(props) => (
            <select {...props} value={day} onChange={(e) => onChange({ day: WEEKDAYS.indexOf(e.target.value) + 1 })} className={cn(SELECT, bad(error("day")))}>
              {WEEKDAYS.map((name) => <option key={name}>{name}</option>)}
            </select>
          )}
        </Field>
        <Field label="Type" error={error("type")}>
          {(props) => (
            <>
              <Input {...props} data-field="type" list={`${id}-types`} autoComplete="off" value={run.type} placeholder="Zone 2, Easy, Long…" onChange={(e) => onChange({ type: e.target.value })} className={cn(bad(error("type")))} />
              <datalist id={`${id}-types`}>{RUN_TYPES.map((type) => <option key={type} value={type} />)}</datalist>
            </>
          )}
        </Field>
        <Field label="Length" error={error("amount")}>
          {(props) => (
            <div className="flex gap-2">
              <Input {...props} inputMode="decimal" autoComplete="off" value={run.amount} onChange={(e) => onChange({ amount: e.target.value })} className={cn("min-w-0 flex-1 tabular-nums", bad(error("amount")))} />
              <select aria-label="Minutes or kilometres" value={run.unit} onChange={(e) => onChange({ unit: e.target.value as RunDraft["unit"] })} className={cn(SELECT, "w-20 shrink-0")}>
                <option value="min">min</option>
                <option value="km">km</option>
              </select>
            </div>
          )}
        </Field>
        <Field label="Target effort" error={error("effort")}>
          {(props) => (
            <select {...props} value={run.effort} onChange={(e) => onChange({ effort: e.target.value })} className={SELECT}>
              <option value="">None</option>
              {Array.from({ length: 10 }, (_, i) => <option key={i} value={String(i + 1)}>{i + 1}</option>)}
            </select>
          )}
        </Field>
        <Field label="Intensity" error={error("intensity")} className="xl:col-span-2">
          {(props) => <Input {...props} autoComplete="off" value={run.intensity} placeholder="Optional" onChange={(e) => onChange({ intensity: e.target.value })} className={cn(bad(error("intensity")))} />}
        </Field>
        <Field label="Note" error={error("note")} className="xl:col-span-2">
          {(props) => <Textarea {...props} rows={1} value={run.note} placeholder="Optional" onChange={(e) => onChange({ note: e.target.value })} className={cn("min-h-11 py-2.5", bad(error("note")))} />}
        </Field>
      </div>
    </div>
  );
}

/** A run that the client has logged: it stays as it is. */
export function LoggedRunLine({ run }: { run: PlannedRun }) {
  return (
    <div className="space-y-1 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="min-w-0 font-display text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{WEEKDAYS[run.day - 1]} · {run.type}</h4>
        <StatusChip tone="success" label="Logged" />
      </div>
      <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{[targetText(run), run.intensity, run.effort != null ? `Target effort ${run.effort}` : null].filter(Boolean).join(" · ")}</p>
      {run.note ? <p className="whitespace-pre-wrap text-sm text-muted-foreground [overflow-wrap:anywhere]">{run.note}</p> : null}
    </div>
  );
}
