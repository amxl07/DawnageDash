import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useFoods } from "@/hooks/useFoods";
import type { UsageRow } from "@/lib/nutrition/usage";
import type { ClientDiet, Food } from "@/lib/nutrition/types";

type FoodList = ReturnType<typeof useFoods>;

export interface BuilderFoods {
  foods: Food[];
  byId: Map<string, Food>;
  isLoading: boolean;
  /** There is no food list at all: nothing can be searched, and nothing can be checked. */
  failed: boolean;
  refetch: () => Promise<unknown>;
  addCustomFood: FoodList["addCustomFood"];
  /** The plan's diet: foods outside it are hidden in search and marked on a row. */
  diet: ClientDiet;
  /** The client's allergy answer as written, null when there is none. */
  allergies: string | null;
  /** The answer couldn't be read, so a food without an allergy mark may still be one. */
  allergiesUnknown: boolean;
  /** Saved plans of the coach's clients, for "often used" and for ranking search. Empty until read, and if the read fails. */
  usage: UsageRow[];
}

const FoodContext = createContext<BuilderFoods | null>(null);

const NO_USAGE: UsageRow[] = [];

/** One read of the item plans the coach can see (row security limits it to their clients). Fails soft: it only feeds suggestions. */
function useFoodUsage(): UsageRow[] {
  const { data } = useQuery({
    queryKey: ["meal-food-usage"],
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<UsageRow[]> => {
      const { data, error } = await supabase.from("meal_plans").select("meal_type, items").not("items", "is", null);
      if (error) throw error;
      return (data ?? []) as UsageRow[];
    },
  });
  return data ?? NO_USAGE;
}

/** The food list and what the plan says about it (diet, allergies), for every part of the builder that searches or marks foods. */
export function BuilderFoodsProvider({ diet, allergies, allergiesUnknown = false, children }: Pick<BuilderFoods, "diet" | "allergies"> & { allergiesUnknown?: boolean; children: ReactNode }) {
  const { foods, isLoading, error, refetch, addCustomFood } = useFoods();
  const usage = useFoodUsage();
  const byId = useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods]);
  const value = { foods, byId, isLoading, failed: !!error && foods.length === 0, refetch, addCustomFood, diet, allergies, allergiesUnknown, usage };
  return <FoodContext.Provider value={value}>{children}</FoodContext.Provider>;
}

export function useBuilderFoods(): BuilderFoods {
  const value = useContext(FoodContext);
  if (!value) throw new Error("useBuilderFoods must be used inside BuilderFoodsProvider");
  return value;
}
