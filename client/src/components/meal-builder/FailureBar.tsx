import { Button } from "@/components/ui/button";

export interface Failure { message: string; detail: string | null }

/** What went wrong with the header's main action, with Retry. */
export function FailureBar({ failure, busy, onRetry }: { failure: Failure; busy: boolean; onRetry: () => void }) {
  return (
    <div role="alert" className="flex basis-full flex-wrap items-center justify-between gap-2 rounded-md bg-danger-soft py-2 pl-4 pr-2 text-danger">
      <span>
        <span className="font-semibold">{failure.message}</span>
        {failure.detail ? <span className="block text-xs">{failure.detail}</span> : null}
      </span>
      <Button size="sm" variant="outline" disabled={busy} onClick={onRetry}>Retry</Button>
    </div>
  );
}
