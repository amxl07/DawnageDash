import { useState } from "react";
import type { RosterEntry } from "@/lib/coach-roster";
import { cn } from "@/lib/utils";

/** The client's photo, or their initials without one or when it can't be loaded. Their name is always beside it. */
export function ClientAvatar({ entry, className }: { entry: Pick<RosterEntry, "avatarUrl" | "initials">; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span aria-hidden="true" className={cn("flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-sunken font-display text-sm font-semibold", className)}>
      {entry.avatarUrl && entry.avatarUrl !== broken
        ? <img src={entry.avatarUrl} alt="" className="h-full w-full object-cover" onError={() => setBroken(entry.avatarUrl)} />
        : entry.initials}
    </span>
  );
}
