import { useEffect, useRef, useState } from "react";
import { mealNutrients } from "@/lib/nutrition/compute";
import { MEAL_LABELS } from "@/lib/nutrition/summary";
import { readCalories } from "@/lib/nutrition/targets";
import type { Meal } from "@/lib/nutrition/types";
import { NumberField } from "./NumberField";
import { ScalePreview } from "./ScalePreview";

/** "Scale this meal to … kcal": a calorie field with the same preview as the day. */
export function MealScale({ meal, onApply, onCancel }: { meal: Meal; onApply: (meal: Meal) => void; onCancel: () => void }) {
  const [start] = useState(() => String(Math.round(mealNutrients(meal).calories)));
  const [text, setText] = useState(start);
  const field = useRef<HTMLInputElement>(null);
  const label = MEAL_LABELS[meal.key].toLowerCase();
  const calories = readCalories(text);

  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);

  return (
    <ScalePreview
      title={`Scale ${label}`}
      meals={[meal]}
      target={text === start ? null : calories}
      proteinTarget={null}
      onApply={([scaled]) => onApply(scaled)}
      onCancel={onCancel}
      className="bg-popover"
    >
      <NumberField
        ref={field}
        label={`Calories for ${label}`}
        suffix="kcal"
        step={50}
        value={text}
        onChange={setText}
        error={calories === null ? "Enter a number above 0." : undefined}
      />
    </ScalePreview>
  );
}
