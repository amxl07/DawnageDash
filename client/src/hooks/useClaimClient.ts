/** Taking a client nobody coaches: the write, its history row, and what is said. The Claim and Completed pages share it. */
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { PACKAGE_LABEL, type PackageType } from "@/components/PackageSelectDialog";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/lib/supabase";

/** `taken`: they have another coach now. After `failed` the lists are read again too: the claim may be in though its answer or its day isn't. */
export type ClaimResult = "saved" | "taken" | "failed";
export interface ClaimChoice {
  packageType: PackageType;
  duration: number;
  /** Saved only when given: a first check-in or workout sets it otherwise. */
  startDate?: string;
  /** They were in the program before: what is said names the day their package starts, or began. */
  again?: boolean;
}

export function useClaimClient() {
  const { user, viewedCoachId } = useAuth();
  const coachId = viewedCoachId || user?.id || null;
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isSaving, setIsSaving] = useState(false);

  const reread = () => {
    queryClient.invalidateQueries({ queryKey: ["unassigned-clients"] });
    queryClient.invalidateQueries({ queryKey: ["coach-clients"] });
    queryClient.invalidateQueries({ queryKey: ["coachClients"] });   // the assign and copy lists
    queryClient.invalidateQueries({ queryKey: ["shell-clients"] });
    queryClient.invalidateQueries({ queryKey: ["admin-all-clients"] });
    queryClient.invalidateQueries({ queryKey: ["admin-coach-client-history"] });   // the day they were taken on makes them current
  };

  const claim = async (client: { id: string; name: string }, { packageType, duration, startDate, again }: ClaimChoice): Promise<ClaimResult> => {
    if (!coachId) return "failed";
    setIsSaving(true);
    try {
      // Only while nobody coaches them. Row security lets a second claim change 0 rows without an error, so the count is asked for.
      const { error, count } = await supabase
        .from("users")
        .update({
          coach_id: coachId,
          package_type: packageType,
          package_duration: duration,
          ...(startDate ? { package_start_date: startDate } : {}),
          active_workout_plan: JSON.stringify({
            level: "Beginner",
            workoutType: "ASSESSMENT",
            subCategory: "5_DAY_PLAN",
            daysPerWeek: 5,
          }),
        }, { count: "exact" })
        .eq("id", client.id)
        .is("coach_id", null);
      if (error) throw error;

      // What is written to the history and said: what was chosen, or what an earlier press saved.
      let saved: { package_type: PackageType | null; package_duration: number | null } = { package_type: packageType, package_duration: duration };
      let starts: string | null = startDate ?? null;
      if (!(count && count > 0)) {
        // Nothing changed: another coach was faster, or an earlier press went through and its answer was lost.
        const { data: now, error: readError } = await supabase
          .from("users")
          .select("coach_id, package_type, package_duration, package_start_date")
          .eq("id", client.id)
          .maybeSingle();
        if (readError) throw readError;
        if (now?.coach_id !== coachId) {
          toast({ title: `${client.name} isn’t waiting any more`, description: "Another coach may have claimed them already." });
          reread();
          return "taken";
        }
        saved = { package_type: now.package_type, package_duration: now.package_duration };
        starts = now.package_start_date;
      }

      // The day of the claim: payouts, retention and the start date (migration 20) use it. Pressing again comes here with what was saved.
      const { error: dayError } = await supabase.from("coach_client_history").insert({
        coach_id: coachId,
        client_id: client.id,
        event_type: "assigned",
        ...saved,
      });
      if (dayError) {
        reread();
        toast({ title: "Not finished yet", description: `${client.name} is on your list now, but the day you took them on wasn’t saved. Press the button again.`, variant: "destructive" });
        return "failed";
      }

      const from = starts && format(parseISO(starts), "d MMM yyyy");
      const hasBegun = !!starts && starts.slice(0, 10) < format(new Date(), "yyyy-MM-dd");
      const label = saved.package_type ? PACKAGE_LABEL[saved.package_type] : undefined;
      toast(again ? {
        title: "Started again",
        description: `${client.name} is on your list again.${from ? (hasBegun ? ` Their package began on ${from}.` : ` Their new package starts ${from}.`) : ""}`,
      } : {
        title: "Client claimed",
        description: `${client.name} is on your list now${label ? `, with the ${label.replace("Package", "package")} for ${saved.package_duration} months` : ""}.`,
      });
      // ponytail: welcome email removed; the "send-welcome-email" function was never deployed
      // and, as designed, let any signed-in user mail any address. Rebuild it server-side (Phase 6).
      reread();
      return "saved";
    } catch {
      reread();
      toast(again
        ? { title: `Couldn’t start ${client.name} again`, description: "Check your connection and try again.", variant: "destructive" }
        : { title: "Error", description: "Failed to claim client", variant: "destructive" });
      return "failed";
    } finally {
      setIsSaving(false);
    }
  };

  return { isSaving, claim };
}
