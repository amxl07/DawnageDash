import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { userRole } from "@/lib/utils";
import { fetchAllClients } from "@/lib/admin-utils";

export type ShellClient = { id: string; full_name: string | null; email: string | null; coach_id?: string | null };

/** The signed-in user's own name, for the sidebar card and account menu. */
export function useShellUser() {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ["shell-me", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("users").select("full_name").eq("id", user!.id).single();
      if (error) return null;
      return data as { full_name: string | null } | null;
    },
    enabled: !!user?.id,
  });
  const email = user?.email ?? "";
  const name = data?.full_name || (user?.user_metadata?.full_name as string | undefined) || email.split("@")[0] || "Account";
  return { name, email, role: userRole(user) };
}

/** Name of the coach an admin is viewing (same query as the old CoachSidebar). */
export function useViewedCoach() {
  const { viewedCoachId } = useAuth();
  return useQuery({
    queryKey: ["viewedCoach", viewedCoachId],
    queryFn: async () => {
      if (!viewedCoachId) return null;
      const { data, error } = await supabase.from("users").select("full_name, email").eq("id", viewedCoachId).single();
      if (error) return null;
      return data;
    },
    enabled: !!viewedCoachId,
  });
}

/**
 * The clients the shell works with: the viewed or signed-in coach's clients, or every client for an admin
 * who is not viewing a coach (same source as the admin clients page).
 */
export function useShellClients(): { clients: ShellClient[]; isLoading: boolean; isAdminAll: boolean } {
  const { user, viewedCoachId } = useAuth();
  const isAdminAll = userRole(user) === "admin" && !viewedCoachId;
  const coachId = viewedCoachId || user?.id || null;
  const { data, isLoading } = useQuery({
    queryKey: isAdminAll ? ["admin-all-clients"] : ["shell-clients", coachId],
    queryFn: async (): Promise<ShellClient[]> => {
      if (isAdminAll) return (await fetchAllClients()) as ShellClient[];
      const { data, error } = await supabase
        .from("users")
        .select("id, full_name, email, coach_id")
        .eq("role", "client")
        .eq("coach_id", coachId!);
      if (error) throw error;
      return (data ?? []) as ShellClient[];
    },
    enabled: isAdminAll || !!coachId,
  });
  return { clients: data ?? [], isLoading, isAdminAll };
}
