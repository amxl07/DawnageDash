/** What the admin's Business and Payouts pages share: their lists (a table, or cards on a narrow screen), their reads and their chips. */
import { useRef, type ReactNode } from "react";
import { readState, type Read } from "@/components/admin/reads";
import { CELL, HEAD, TABLE_BOX } from "@/components/admin/table";
import { StatusChip } from "@/components/dash/StatusChip";
import { CARD, CardSkeleton } from "@/components/overview/OverviewCard";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { moneyStatus } from "@/lib/admin-money";
import { cn } from "@/lib/utils";

export interface Column<T> {
  head: string;
  cell: (row: T) => ReactNode;
  /** Right-aligned, so that the figures of a column line up. */
  numeric?: boolean;
  /** A share of the table's width; without one the column takes what is left. */
  width?: string;
}

interface MoneyListProps<T> {
  label: string;
  rows: T[];
  rowKey: (row: T) => string;
  /** The first column, which names the row. */
  name: Column<T>;
  columns: Column<T>[];
  actions?: (row: T) => ReactNode;
  empty: string;
  /** From which width it is a table; below it, one card for each row. */
  tableFrom?: number;
  minWidth?: number;
  /** For a list that already lies in a card. */
  inCard?: boolean;
}

export function MoneyList<T>({ label, rows, rowKey, name, columns, actions, empty, tableFrom = 1024, minWidth = 640, inCard }: MoneyListProps<T>) {
  const wide = useMediaQuery(`(min-width: ${tableFrom}px)`);
  if (!rows.length) return <p className={cn("text-sm text-muted-foreground", !inCard && CARD)}>{empty}</p>;
  if (!wide) {
    return (
      <ul aria-label={label} className="space-y-3">
        {rows.map((row) => (
          <li key={rowKey(row)} className={cn("space-y-3 [overflow-wrap:anywhere]", inCard ? "border-b border-border pb-3 last:border-0 last:pb-0" : CARD)}>
            <div className="text-sm">{name.cell(row)}</div>
            <dl className="grid grid-cols-2 gap-3 text-sm tabular-nums sm:grid-cols-3">
              {columns.map((column) => (
                <div key={column.head} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{column.head}</dt>
                  <dd className="mt-0.5">{column.cell(row)}</dd>
                </div>
              ))}
            </dl>
            {actions ? <div className="flex flex-wrap items-center gap-2">{actions(row)}</div> : null}
          </li>
        ))}
      </ul>
    );
  }
  // A left-aligned column after right-aligned figures needs room of its own, or the two nearly touch. `i` counts the name as 0.
  const all = [name, ...columns];
  const afterFigures = (i: number) => i > 0 && !all[i].numeric && !!all[i - 1].numeric;
  return (
    <div className={inCard ? "overflow-x-auto" : TABLE_BOX}>
      <table aria-label={label} className="w-full border-collapse" style={{ minWidth }}>
        <thead>
          <tr className="border-b border-border">
            {all.map((column, i) => (
              <th key={column.head} scope="col" style={{ width: column.width }} className={cn(HEAD, column.numeric && "text-right", afterFigures(i) && "pl-8", i === 0 && "sticky left-0 bg-card")}>{column.head}</th>
            ))}
            {actions ? <th scope="col" className={cn(HEAD, "text-right")}>Actions</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="h-14 border-b border-border last:border-0">
              <th scope="row" className={cn(CELL, "sticky left-0 bg-card text-left font-normal [overflow-wrap:anywhere]")}>{name.cell(row)}</th>
              {columns.map((column, i) => <td key={column.head} className={cn(CELL, column.numeric && "text-right", afterFigures(i + 1) && "pl-8")}>{column.cell(row)}</td>)}
              {actions ? <td className={cn(CELL, "text-right")}><div className="flex items-center justify-end gap-1.5">{actions(row)}</div></td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface NamedRead { what: string; read: Read & { fetchStatus: "fetching" | "paused" | "idle" } }

/** Whether everything a money action is worked out from has arrived and is current: not failed, not reloading, not waiting to. */
export const upToDate = (reads: NamedRead[]) => reads.every(({ read }) => read.data !== undefined && !read.isError && read.fetchStatus === "idle");

function ReadError({ what, onRetry, children }: { what: string; onRetry: () => void; children?: ReactNode }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="text-danger">Couldn't load {what}{children}</span>
      <Button type="button" size="sm" variant="secondary" className="min-h-11 sm:min-h-9" aria-label={`Retry ${what}`} onClick={onRetry}>Retry</Button>
    </div>
  );
}

/** A read that failed again, or waits for a connection to be made again: what is shown is from before, and nothing can be recorded from it. */
export function StaleReads({ reads }: { reads: NamedRead[] }) {
  return (
    <>
      {reads.some(({ read }) => read.fetchStatus === "paused" && read.data !== undefined) && (
        <p role="status" className="text-sm text-danger">Waiting for a connection. These figures are from before.</p>
      )}
      {reads.filter(({ read }) => read.isError && read.data !== undefined).map(({ what, read }) => (
        <ReadError key={what} what={what} onRetry={() => void read.refetch()}> again. These figures are from before.</ReadError>
      ))}
    </>
  );
}

/** A part of the page, once every read it needs has arrived; a failed one says which, with its own Retry. */
export function ReadGate({ reads, label, children }: { reads: NamedRead[]; label: string; children: () => ReactNode }) {
  const { status } = readState(reads.map((r) => r.read));
  if (status === "ready") return <>{children()}</>;
  if (status === "loading") return <CardSkeleton label={`Loading ${label}`} lines={5} />;
  return (
    <div className={cn(CARD, "space-y-2")}>
      {reads.filter(({ read }) => read.isError && read.data === undefined).map(({ what, read }) => (
        <ReadError key={what} what={what} onRetry={() => void read.refetch()} />
      ))}
    </div>
  );
}

/** For a dialog opened by one of many buttons: closing it puts the focus back on the one that opened it. */
export function useReturnFocus() {
  const from = useRef<HTMLElement | null>(null);
  return {
    remember: () => { from.current = document.activeElement as HTMLElement | null; },
    onCloseAutoFocus: (event: Event) => { event.preventDefault(); from.current?.focus(); },
  };
}

export function MoneyChip({ status }: { status: string }) {
  return <StatusChip {...moneyStatus(status)} />;
}
