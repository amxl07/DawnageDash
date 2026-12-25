import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { useToday } from "@/hooks/useToday";
import { splitUnassigned } from "@/lib/program-state";
import { supabase } from "@/lib/supabase";

/**
 * The clients nobody coaches: those who wait for a first coach (Claim clients) and those who were in the program before
 * (Completed clients). Both pages list them and Clients counts them. Read again on each opening.
 */
export function useUnassignedClients() {
  const { data, isError, refetch } = useQuery({
    queryKey: ["unassigned-clients"],
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase.from("users").select("*").eq("role", "client").is("coach_id", null);
      if (error) throw error;
      return data;
    },
  });
  const today = format(useToday(), "yyyy-MM-dd");
  const split = useMemo(() => (data ? splitUnassigned(data, today) : undefined), [data, today]);
  return { waiting: split?.waiting, finished: split?.finished, isError, refetch };
}
