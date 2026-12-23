/** A coach's changes to a client from a list of clients. Each says how it went in a toast, and resolves to whether it worked. */
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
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
      if (!data?.length) throw new Error("No client was updated");
      toast({ title: "Package updated", description: `${client.name}: ${PACKAGE_LABEL[packageType]}, ${duration} ${duration === 1 ? "month" : "months"}.` });
      reread(["coach-clients"], ["client-header"], ["userProfile"], ["shell-clients"], ["admin-all-clients"]);
      return true;
    } catch {
      toast({ title: "Couldn't update the package", description: "Check your connection and try again.", variant: "destructive" });
      return false;
    }
  };

  const unassign = async (client: { id: string; name: string }): Promise<boolean> => {
    if (!effectiveCoachId) return false;
    try {
      // Fetch client data directly for history snapshot before unassigning
      // (don't rely on cached query which may not be loaded yet)
      const { data: clientData } = await supabase.from("users").select("package_type, package_duration").eq("id", client.id).single();

      const { error } = await supabase.from("users").update({ coach_id: null }).eq("id", client.id);
      if (error) throw error;

      // Log unassignment in history for retention tracking
      await supabase.from("coach_client_history").insert({
        coach_id: effectiveCoachId,
        client_id: client.id,
        event_type: "unassigned",
        package_type: clientData?.package_type || null,
        package_duration: clientData?.package_duration || null,
      });

      toast({ title: "Client Unassigned", description: `${client.name} has been removed from your roster.` });
      reread(["coach-clients"], ["unassigned-clients"], ["shell-clients"]);
      return true;
    } catch {
      toast({ title: "Error", description: "Failed to unassign client", variant: "destructive" });
      return false;
    }
  };

  const saveNote = async (clientId: string, note: string): Promise<boolean> => {
    try {
      const { error } = await supabase
        .from("coach_notes")
        .upsert({ client_id: clientId, note, updated_at: new Date().toISOString() }, { onConflict: "client_id" });
      if (error) throw error;
      toast({ title: "Note saved" });
      reread(["coach-clients"], ["client-header-note", clientId]);
      return true;
    } catch {
      toast({ title: "Error", description: "Failed to save note", variant: "destructive" });
      return false;
    }
  };

  return { savePackage, unassign, saveNote };
}
