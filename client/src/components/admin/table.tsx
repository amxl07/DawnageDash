/** The admin's tables, in the look of the coach's Clients table: sorting from the headers, and from a list where there are cards. */
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface Sorting<F extends string> { field: F; direction: "asc" | "desc"; onSort: (field: F) => void }

export const TABLE_BOX = "overflow-x-auto rounded-lg bg-card shadow-raised";
export const HEAD = "h-12 px-1.5 py-1.5 text-left align-middle text-xs font-medium uppercase tracking-[0.4px] text-muted-foreground first:pl-4 last:pr-4";
export const CELL = "px-1.5 py-2 align-middle text-sm tabular-nums first:pl-4 last:pr-4";
export const ROW = "h-16 cursor-pointer border-b border-border last:border-0 hover:bg-secondary/50";

function SortButton<F extends string>({ field, label, sorting }: { field: F; label: string; sorting: Sorting<F> }) {
  const Arrow = sorting.direction === "asc" ? ArrowUp : ArrowDown;
  const on = sorting.field === field;
  return (
    <button type="button" onClick={() => sorting.onSort(field)}
      className={cn("flex min-h-7 items-center gap-1 rounded-sm text-left uppercase tracking-[0.4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", on && "font-semibold text-foreground")}>
      {label}
      <Arrow aria-hidden="true" className={cn("h-3.5 w-3.5 shrink-0", !on && "invisible")} />
    </button>
  );
}

/** A column's header; one with two facts sorts by either. */
export function SortHead<F extends string>({ sorts, sorting }: { sorts: [F, string][]; sorting: Sorting<F> }) {
  const on = sorts.some(([field]) => field === sorting.field);
  return (
    <th scope="col" className={HEAD} aria-sort={on ? (sorting.direction === "asc" ? "ascending" : "descending") : undefined}>
      {sorts.map(([field, label]) => <SortButton key={field} field={field} label={label} sorting={sorting} />)}
    </th>
  );
}

/** The same sorting for cards, which have no headers. Choosing a fact sorts as its header would; the button turns it round. */
export function SortSelect<F extends string>({ options, sorting }: { options: [F, string][]; sorting: Sorting<F> }) {
  return (
    <div className="flex items-center gap-2">
      <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-muted-foreground">
        Sort by
        <select value={sorting.field} onChange={(e) => sorting.onSort(e.target.value as F)}
          className="h-11 min-w-0 flex-1 rounded-full border-0 bg-sunken px-4 text-sm text-foreground shadow-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {options.map(([field, label]) => <option key={field} value={field}>{label}</option>)}
        </select>
      </label>
      <Button type="button" variant="secondary" size="icon" onClick={() => sorting.onSort(sorting.field)}
        aria-label={sorting.direction === "asc" ? "Ascending order. Turn it round" : "Descending order. Turn it round"}>
        {sorting.direction === "asc" ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
      </Button>
    </div>
  );
}

export function SearchBox({ value, onChange, label, className }: { value: string; onChange: (value: string) => void; label: string; className?: string }) {
  return (
    <input type="search" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} placeholder={label}
      className={cn("h-11 w-full min-w-0 rounded-full border-0 bg-sunken px-4 text-sm shadow-sunken placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)} />
  );
}
