import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

/** The clients nobody coaches yet: the Claim page lists them, and Clients counts them. Read again on each opening. */
export function useUnassignedClients() {
  return useQuery({
    queryKey: ["unassigned-clients"],
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase.from("users").select("*").eq("role", "client").is("coach_id", null);
      if (error) throw error;
      return data;
    },
  });
}
