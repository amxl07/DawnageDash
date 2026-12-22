import { useState } from "react";
import { Button } from "@/components/ui/button";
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
