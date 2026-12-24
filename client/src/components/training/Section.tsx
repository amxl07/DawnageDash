import { useId, type ReactNode } from "react";

/** A part of the Training tab: a region named by its h2, with its own actions beside it. */
export function Section({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-4">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
        <h2 id={id} className="font-display text-[21px] font-medium leading-7 text-foreground">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}
