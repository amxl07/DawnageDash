import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { uncheckedDiets } from "@/lib/nutrition/guards";
import type { Meal } from "@/lib/nutrition/types";
import { useBuilderFoods } from "./food-context";

/** Without the food list there are no diet or allergy marks, and a missing mark looks the same as a safe food. So say it. */
export function FoodListNotice() {
  const { failed, refetch } = useBuilderFoods();
  const [retrying, setRetrying] = useState(false);   // stays up during a retry, instead of blinking away and back
  if (!failed && !retrying) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warning-soft py-2.5 pl-5 pr-3 text-sm font-medium text-warning">
      Couldn't load the food list, so diet and allergy warnings are off.
      <Button
        size="sm"
        variant="outline"
        aria-disabled={retrying}
        onClick={() => {
          if (retrying) return;
          setRetrying(true);
          void refetch().finally(() => setRetrying(false));
        }}
      >
        {retrying ? "Retrying…" : "Retry"}
      </Button>
    </div>
  );
}

/** Foods nobody has given a diet type carry no mark, which looks the same as a food that fits. So say how many there are. */
export function UncheckedDietNotice({ meals }: { meals: Meal[] }) {
  const { byId, diet } = useBuilderFoods();
  const count = useMemo(() => uncheckedDiets(meals, byId, diet), [meals, byId, diet]);
  if (count === 0) return null;
  return (
    <p className="px-1 text-xs text-muted-foreground">
      {count === 1 ? "1 food in this plan hasn't had its diet type checked." : `${count} foods in this plan haven't had their diet type checked.`}
    </p>
  );
}
