import { useEffect, useRef, useState } from "react";
import { Check, CircleAlert, CircleHelp, Clock, Loader2 } from "lucide-react";
import { useSettled } from "@/components/meal-builder/useSettled";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import type { SendState } from "@/lib/send-plans";
import { cn } from "@/lib/utils";
import type { SendingPlans } from "./useSendPlans";

const LOOK: Record<SendState["state"], { icon: typeof Check; text: string; tone: string }> = {
  waiting: { icon: Clock, text: "Waiting", tone: "text-muted-foreground" },
  sending: { icon: Loader2, text: "Saving…", tone: "text-muted-foreground" },
  done: { icon: Check, text: "Has the new plan", tone: "text-success" },
  failed: { icon: CircleAlert, text: "Nothing changed", tone: "text-danger" },
  unknown: { icon: CircleHelp, text: "Couldn't confirm that they have it", tone: "text-warning" },
};
/** Those who don't have it come first once it is over. */
const ORDER: Record<SendState["state"], number> = { failed: 0, unknown: 1, sending: 2, waiting: 3, done: 4 };

/** Step three: how it goes for each client, and Retry for those who don't have the plan. */
export function AssignProgress({ sending, onDone }: { sending: SendingPlans; onDone: () => void }) {
  const { clients, states, running, left, done, summary, retry, stop } = sending;
  const [stopping, setStopping] = useState(false);
  const settled = useSettled(!running, null);
  const result = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (!running) { setStopping(false); result.current?.focus(); } }, [running]);

  const stateOf = (id: string): SendState => states.get(id) ?? { state: "waiting" };
  const rows = running ? clients : [...clients].sort((a, b) => ORDER[stateOf(a.id).state] - ORDER[stateOf(b.id).state]);

  return (
    <>
      <p ref={result} tabIndex={-1} role="status" className="font-semibold text-foreground outline-none">
        {summary ?? `${done} of ${clients.length} ${clients.length === 1 ? "client has" : "clients have"} the new plan so far.`}
      </p>
      <ul aria-label="Clients" className="-mx-2 flex min-h-0 flex-col gap-1 overflow-y-auto px-2">
        {rows.map((c) => {
          const state = stateOf(c.id);
          const { icon: Icon, text, tone } = LOOK[state.state];
          return (
            <li key={c.id} aria-label={c.name} className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-0.5 rounded-md bg-secondary px-4 py-2">
              <span className="min-w-0 break-words font-semibold text-foreground">{c.name}</span>
              <span className={cn("flex items-center gap-1.5 font-medium", tone)}>
                <Icon className={cn("h-4 w-4 shrink-0", state.state === "sending" && "animate-spin")} aria-hidden />{text}
              </span>
              {(state.state === "failed" || state.state === "unknown") && state.reason ? <span className="basis-full text-xs text-muted-foreground">{state.reason}</span> : null}
            </li>
          );
        })}
      </ul>
      <DialogFooter className="gap-2 sm:space-x-0">
        {running ? <Button variant="secondary" disabled={stopping} onClick={() => { setStopping(true); stop(); }}>{stopping ? "Stopping…" : "Stop"}</Button> : (
          <>
            {left.length > 0 ? <Button variant="secondary" disabled={!settled} onClick={() => void retry()}>Retry {left.length} {left.length === 1 ? "client" : "clients"}</Button> : null}
            <Button onClick={onDone}>Done</Button>
          </>
        )}
      </DialogFooter>
    </>
  );
}
