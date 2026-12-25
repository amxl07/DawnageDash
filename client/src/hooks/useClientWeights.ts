import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { supabase } from "@/lib/supabase";
import type { WeightPoint } from "@/lib/client-facts";

/**
 * A client's morning weights up to today, however old: the one source for the header and the Weight card, so they say the same.
 */
export function useClientWeights(clientId: string, today: Date) {
  const day = format(today, "yyyy-MM-dd");
  return useQuery({
    queryKey: ["client-weights", clientId, day],
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase.from("daily_check_ins").select("date, morning_weight").eq("user_id", clientId)
        .not("morning_weight", "is", null).lte("date", day).order("date", { ascending: false }).limit(200);
      if (error) throw error;
      return (data ?? []) as WeightPoint[];
    },
  });
}
