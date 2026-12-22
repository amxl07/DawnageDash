import { useRef } from "react";
import { MoreHorizontal } from "lucide-react";
import { StatusChip } from "@/components/dash/StatusChip";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { planStatus } from "@/lib/nutrition/summary";
import type { ClientDiet } from "@/lib/nutrition/types";

const DIETS: { id: ClientDiet; label: string }[] = [
  { id: "Vegetarian", label: "Vegetarian" }, { id: "Eggetarian", label: "Eggetarian" }, { id: "Non-Vegetarian", label: "Non-vegetarian" },
];

export interface BuilderHeaderProps {
  /** First name, or null when the client has no name on file. */
  name: string | null;
  goal: string | null;
  mealCount: number;
  diet: ClientDiet;
  onDietChange: (diet: ClientDiet) => void;
  status: ReturnType<typeof planStatus>;
  canPublish: boolean;
  publishing: boolean;
  onPublish: () => void;
  /** Set when the last publish failed: what to tell the coach. */
  failure: { message: string; detail: string | null } | null;
  /** Each of these shows only when its handler is given (Task 12 passes the first two). */
  onSaveAsTemplate?: () => void;
  onCopyToClients?: () => void;
  onDiscard?: () => void;
  onClear?: () => void;
}

/** The plan's title, status and actions. */
export function BuilderHeader({
  name, goal, mealCount, diet, onDietChange, status, canPublish, publishing, onPublish, failure, onSaveAsTemplate, onCopyToClients, onDiscard, onClear,
}: BuilderHeaderProps) {
  // Kept focusable while it can't be used, so publishing with the keyboard doesn't lose the coach's place.
  const publishOff = publishing || !canPublish;
  const publishButton = useRef<HTMLButtonElement>(null);   // takes the focus from Retry, which goes away
  return (
    <section aria-label="Meal plan" className="flex flex-wrap items-center gap-3.5 rounded-lg bg-card px-5 py-[18px] text-sm shadow-raised">
      <div className="flex min-w-0 grow basis-[320px] flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline gap-x-2.5">
          <h2 className="font-display text-[22px] font-medium leading-7 text-foreground">Meal plan</h2>
          <span className="line-clamp-2 min-w-0 text-muted-foreground">{goal ? `${goal} · ` : ""}daily · {mealCount} meals</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span role="status"><StatusChip tone={status.tone} label={status.label} className="h-auto min-h-[26px] whitespace-normal py-0.5" /></span>
          <Select value={diet} onValueChange={(v) => onDietChange(v as ClientDiet)}>
            <SelectTrigger aria-label="Diet type" className="h-[26px] w-auto gap-1.5 rounded-full border-0 bg-secondary px-2.5 py-0 text-xs font-medium shadow-none">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>{DIETS.map((d) => <SelectItem key={d.id} value={d.id}>{d.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        {onSaveAsTemplate ? <Button variant="secondary" onClick={onSaveAsTemplate}>Save as template</Button> : null}
        {onCopyToClients ? <Button variant="secondary" onClick={onCopyToClients}>Copy to clients</Button> : null}
        <Button
          ref={publishButton}
          aria-disabled={publishOff}
          onClick={() => { if (!publishOff) onPublish(); }}
          className={publishOff ? "cursor-default opacity-50 shadow-none" : undefined}
        >
          {publishing ? "Publishing…" : `Publish to ${name ?? "client"}`}
        </Button>
        {onDiscard || onClear ? (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" size="icon" aria-label="More plan options"><MoreHorizontal aria-hidden /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {onDiscard ? <DropdownMenuItem onSelect={onDiscard}>Discard unpublished changes</DropdownMenuItem> : null}
              {onClear ? <DropdownMenuItem onSelect={onClear}>Clear plan</DropdownMenuItem> : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      {failure ? (
        <div role="alert" className="flex basis-full flex-wrap items-center justify-between gap-2 rounded-md bg-danger-soft py-2 pl-4 pr-2 text-danger">
          <span>
            <span className="font-semibold">{failure.message}</span>
            {failure.detail ? <span className="block text-xs">{failure.detail}</span> : null}
          </span>
          <Button size="sm" variant="outline" disabled={publishing} onClick={() => { publishButton.current?.focus(); onPublish(); }}>Retry</Button>
        </div>
      ) : null}
    </section>
  );
}
