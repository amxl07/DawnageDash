import { Button } from "@/components/ui/button";

/** The coach's roster couldn't be read, on the pages that show it. */
export function RosterError({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="max-w-xl rounded-lg bg-card p-6 text-sm shadow-raised">
      <p className="font-display text-lg font-medium">Couldn't load your clients</p>
      <p className="mt-1 text-muted-foreground">Check your connection and try again.</p>
      <Button type="button" className="mt-3" onClick={onRetry}>Retry</Button>
    </div>
  );
}
