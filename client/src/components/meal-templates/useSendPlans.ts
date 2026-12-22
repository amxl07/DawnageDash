import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/hooks/use-toast";
import { useInView } from "@/hooks/useInView";
import { publishToClient } from "@/lib/meal-plan-publisher";
import type { ClientCheck } from "@/lib/nutrition/assign";
import type { MealPlanDraft } from "@/lib/nutrition/types";
import { whileGoing } from "@/lib/work-going";
import { sameSignIn } from "@/lib/signed-in";
import { sendSummary, sendToAll, type SendResult, type SendState } from "@/lib/send-plans";

/** Sends one plan to the chosen clients and keeps, for each, how it stands. Retry takes only those who don't have it. */
export function useSendPlans(plan: MealPlanDraft) {
  const queryClient = useQueryClient();
  const [clients, setClients] = useState<ClientCheck[]>([]);
  const [states, setStates] = useState<ReadonlyMap<string, SendState>>(new Map());
  const [running, setRunning] = useState(false);
  const stopped = useRef(false);
  const inView = useInView();

  // Closing the tab halfway would leave nobody knowing who has the plan.
  useEffect(() => {
    if (!running) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);

  const results = useRef(new Map<string, SendResult>());

  const run = async (all: ClientCheck[], ids: string[]) => {
    stopped.current = false;
    const signedIn = sameSignIn();
    const unsure = new Set(ids.filter((id) => results.current.get(id)?.state === "unknown"));
    setRunning(true);
    setStates((s) => new Map([...Array.from(s.entries()), ...ids.map((id): [string, SendState] => [id, { state: "waiting" }])]));
    const sent = await whileGoing(() => sendToAll(ids, (id) => publishToClient(id, plan, queryClient), (id, state) => setStates((s) => new Map(s).set(id, state)), { stopped: () => stopped.current, unsure }));
    sent.forEach((result, id) => results.current.set(id, result));
    setRunning(false);
    if (inView()) return;
    // The coach pressed Back while it ran. It went on, so they hear how it ended wherever they are. On the sign-in page too, but without names there.
    const ends = Array.from(results.current.values()).map((r) => r.state);
    const missing = ends.some((state) => state !== "done");
    toast({ title: ends.includes("failed") ? "Not every client has the new plan" : missing ? "Couldn't confirm that every client has the new plan" : "All clients have the new plan", description: summaryOf(all, signedIn()), variant: missing ? "destructive" : "default", ...(missing ? { duration: Infinity } : {}) });
  };
  const summaryOf = (all: ClientCheck[], byName = true) => sendSummary(results.current, byName ? new Map(all.map((c) => [c.id, c.name])) : null);

  const left = clients.filter((c) => { const s = states.get(c.id)?.state; return s === "failed" || s === "unknown"; });
  return {
    clients, states, running, left,
    done: clients.filter((c) => states.get(c.id)?.state === "done").length,
    summary: running || clients.length === 0 ? null : summaryOf(clients),
    start: (all: ClientCheck[]) => { results.current = new Map(); setClients(all); return run(all, all.map((c) => c.id)); },
    retry: () => run(clients, left.map((c) => c.id)),
    /** Those already on their way still finish. The rest is not sent, and says so. */
    stop: () => { stopped.current = true; },
  };
}
export type SendingPlans = ReturnType<typeof useSendPlans>;
