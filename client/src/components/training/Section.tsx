import { useId, type ReactNode, type Ref } from "react";
import { cn } from "@/lib/utils";

/** A part of the Training tab: a region named by its h2, with its own actions beside it. `titleRef`: for one that puts the focus on its heading. */
export function Section({ title, titleRef, actions, children }: { title: string; titleRef?: Ref<HTMLHeadingElement>; actions?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-4">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
        <h2 id={id} ref={titleRef} tabIndex={titleRef ? -1 : undefined} className={cn("font-display text-[21px] font-medium leading-7 text-foreground", titleRef && "rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}>{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}
