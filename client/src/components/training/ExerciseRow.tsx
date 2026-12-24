import type { ReactNode } from "react";
import { Video } from "lucide-react";

export interface ExerciseRowProps {
  number: number;
  name: ReactNode;
  /** "3 × 10–12" */
  target?: string;
  notes?: ReactNode;
  videoLink?: string;
  /** A drag handle, when the list can be reordered. */
  handle?: ReactNode;
  /** Buttons at the row's end. */
  actions?: ReactNode;
  /** Fields shown in place of the name, target, notes and link. */
  children?: ReactNode;
}

/** One exercise of a plan day, on a sunken well. */
export function ExerciseRow({ number, name, target, notes, videoLink, handle, actions, children }: ExerciseRowProps) {
  const lead = (
    <>
      {handle}
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-card text-xs font-semibold tabular-nums text-foreground">{number}</span>
    </>
  );
  if (children) {
    return (
      <div className="rounded-lg bg-sunken p-3 shadow-sunken">
        <div className="flex items-center gap-2">
          {lead}
          <span className="min-w-0 flex-1" />
          {actions}
        </div>
        <div className="mt-2">{children}</div>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-3 rounded-lg bg-sunken p-3 shadow-sunken">
      {lead}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="min-w-0 text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{name}</p>
          {target ? <p className="text-sm tabular-nums text-foreground">{target}</p> : null}
        </div>
        {notes ? <div className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground [overflow-wrap:anywhere]">{notes}</div> : null}
        {videoLink ? (
          <a href={videoLink} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex min-h-8 items-center gap-1.5 text-xs font-medium text-brand-ink hover:underline max-sm:min-h-11">
            <Video className="h-3.5 w-3.5" aria-hidden /> Watch video
          </a>
        ) : null}
      </div>
      {actions}
    </div>
  );
}
