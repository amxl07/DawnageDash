import { useState } from "react";
import type { RunningPlan } from "@shared/running-plan";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { PlanChanged, useSaveRunningPlan } from "@/components/running/useSaveRunningPlan";

/** "End plan", with its question. It stays open until the plan has ended, and says why when it hasn't. */
export function EndPlan({ plan, name, onEnded }: { plan: RunningPlan; name: string | null; onEnded: () => void }) {
  const { end, readAgain } = useSaveRunningPlan(plan.user_id);
  const [open, setOpen] = useState(false);
  const [ending, setEnding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const confirm = async () => {
    setEnding(true);
    setProblem(null);
    try {
      await end(plan);
      // This button goes with the plan, so the focus needs another place.
      setTimeout(onEnded);
    } catch (error) {
      setProblem(error instanceof PlanChanged
        ? "Somebody changed this plan meanwhile, so it wasn't ended. Look at it as it is now first."
        : "Couldn't end the plan. Check your connection and try again.");
      if (error instanceof PlanChanged) await readAgain().catch(() => {});
      setEnding(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (ending) return; setProblem(null); setOpen(next); }}>
      <AlertDialogTrigger asChild><Button type="button" variant="ghost" className="px-3 text-danger sm:px-5">End plan</Button></AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>End this plan?</AlertDialogTitle>
          <AlertDialogDescription>{name ?? "Your client"} keeps the runs they logged.</AlertDialogDescription>
        </AlertDialogHeader>
        {problem ? <p role="alert" className="text-sm text-danger">{problem}</p> : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={ending}>Cancel</AlertDialogCancel>
          {/* Not an AlertDialogAction, which would close the question before it is known to have worked. */}
          <Button type="button" variant="destructive" disabled={ending} onClick={() => void confirm()}>{ending ? "Ending…" : "End plan"}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
