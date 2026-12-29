/** A coach's changes to a client from a list of clients. Each says how it went in a toast, and resolves to whether it worked. */
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { rereadRoster } from "@/hooks/useCoachRoster";
import { PACKAGE_LABEL, type PackageType } from "@/components/PackageSelectDialog";

export function useClientChanges() {
  const { user, viewedCoachId } = useAuth();
  const effectiveCoachId = viewedCoachId || user?.id || null;
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const reread = (...keys: string[][]) => keys.forEach((queryKey) => { queryClient.invalidateQueries({ queryKey }); });

  const savePackage = async (client: { id: string; name: string }, { package: packageType, duration, startDate }: { package: PackageType; duration: number; startDate?: string }): Promise<boolean> => {
    try {
      const updatePayload: Record<string, unknown> = { package_type: packageType, package_duration: duration };
      if (startDate) updatePayload.package_start_date = startDate;
      // Row security leaves out a row the coach may no longer change, and calls that no error: ask for the row back.
      const { data, error } = await supabase.from("users").update(updatePayload).eq("id", client.id).select("id");
      if (error) throw error;
      if (!data?.length) {
        toast({ title: "Couldn't update the package", description: "Try again in a moment.", variant: "destructive" });
        // It is refused when the client has moved on to another coach: the roster says.
        rereadRoster(queryClient);
        return false;
      }
      toast({ title: "Package updated", description: `${client.name}: ${PACKAGE_LABEL[packageType]}, ${duration} ${duration === 1 ? "month" : "months"}.` });
      reread(["coach-clients"], ["client-header"], ["userProfile"], ["shell-clients"], ["admin-all-clients"]);
      return true;
    } catch {
      toast({ title: "Couldn't update the package", description: "Check your connection and try again.", variant: "destructive" });
      return false;
    }
  };

  /** Also true when the client had already left the list: there is nothing more to do. */
  const unassign = async (client: { id: string; name: string }): Promise<boolean> => {
    if (!effectiveCoachId) return false;
    try {
      // Read now: whose client they still are, and the package for the history row.
      const { data: current, error: readError } = await supabase.from("users").select("coach_id, package_type, package_duration").eq("id", client.id).maybeSingle();
      if (readError) throw readError;
      const gone = () => {
        toast({ title: `${client.name} is no longer on your list` });
        rereadRoster(queryClient);
        reread(["coachClients"], ["unassigned-clients"], ["shell-clients"], ["admin-all-clients"], ["admin-coach-client-history"]);
        return true;
      };
      if (current?.coach_id !== effectiveCoachId) return gone();

      // Only while they are still this coach's. The count alone is asked for: row security need not show the changed row.
      const { error, count } = await supabase.from("users").update({ coach_id: null }, { count: "exact" }).eq("id", client.id).eq("coach_id", effectiveCoachId);
      if (error) throw error;
      if (count === 0) return gone();

      // Log unassignment in history for retention tracking
      await supabase.from("coach_client_history").insert({
        coach_id: effectiveCoachId,
        client_id: client.id,
        event_type: "unassigned",
        package_type: current.package_type || null,
        package_duration: current.package_duration || null,
      });

      toast({ title: `${client.name} unassigned`, description: "They're no longer on your list." });
      reread(["coach-clients"], ["coachClients"], ["unassigned-clients"], ["shell-clients"], ["admin-all-clients"], ["admin-coach-client-history"]);
      return true;
    } catch {
      toast({ title: `Couldn't unassign ${client.name}`, description: "Check your connection and try again.", variant: "destructive" });
      return false;
    }
  };

  const saveNote = async (client: { id: string; name: string }, note: string): Promise<boolean> => {
    try {
      const { error } = await supabase
        .from("coach_notes")
        .upsert({ client_id: client.id, note, updated_at: new Date().toISOString() }, { onConflict: "client_id" });
      if (error) throw error;
      toast({ title: "Note saved" });
      // Shown at once: opened again before the lists are read again, the old note would stand there.
      queryClient.setQueriesData<{ id: string; coach_note?: string | null }[]>({ queryKey: ["coach-clients"] }, (rows) => rows?.map((row) => (row.id === client.id ? { ...row, coach_note: note || null } : row)));
      queryClient.setQueryData<string>(["client-header-note", client.id], (before) => (before === undefined ? undefined : note));
      reread(["coach-clients"], ["client-header-note", client.id]);
      return true;
    } catch {
      toast({ title: `Couldn't save the note about ${client.name}`, description: "Check your connection and try again.", variant: "destructive" });
      return false;
    }
  };

  return { savePackage, unassign, saveNote };
}
