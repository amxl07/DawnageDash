import { CircleCheck } from "lucide-react";
import { doubtfulValues } from "@/lib/nutrition/food-checks";
import { allergyWarning, dietWarning, partWarnings, writtenWarnings } from "@/lib/nutrition/guards";
import type { LegacyPart } from "@/lib/nutrition/legacy";
import type { Food } from "@/lib/nutrition/types";
import { useBuilderFoods } from "./food-context";

function WarningChip({ children }: { children: string }) {
  return <span className="whitespace-nowrap rounded-full bg-danger-soft px-2 text-xs font-semibold leading-[18px] text-danger">{children}</span>;
}

/** "Not vegetarian" and "Check allergy: peanuts". Warnings only: the food can still be used. */
export function FoodWarnings({ food }: { food: Pick<Food, "name" | "aliases" | "diet_tag"> }) {
  const { diet, allergies } = useBuilderFoods();
  const offDiet = dietWarning(food, diet);
  const allergy = allergyWarning(food, allergies);
  return (
    <>
      {offDiet ? <WarningChip>{offDiet}</WarningChip> : null}
      {allergy ? <WarningChip>{allergy}</WarningChip> : null}
    </>
  );
}

/** The same warnings for a written meal, read from its text. */
export function WrittenWarnings({ description }: { description: string }) {
  const { foods, diet, allergies } = useBuilderFoods();
  return <>{writtenWarnings(description, foods, diet, allergies).map((w) => <WarningChip key={w}>{w}</WarningChip>)}</>;
}

/** And for one part of it, with the food it becomes once that is known. */
export function PartWarnings({ part, food }: { part: LegacyPart; food: Food | null }) {
  const { diet, allergies } = useBuilderFoods();
  return <>{partWarnings(part, food, diet, allergies).map((w) => <WarningChip key={w}>{w}</WarningChip>)}</>;
}

/** Nobody has checked this food: "unverified", or that its calories don't fit its protein, carbs and fat. */
export function UnverifiedMark({ food }: { food: Food }) {
  return doubtfulValues(food)
    ? <span className="rounded-full bg-warning-soft px-1.5 text-xs font-medium text-warning">values look wrong</span>
    : <span className="text-xs font-medium text-muted-foreground">unverified</span>;
}

/** The green tick on a checked food, or why it has none. */
export function VerifiedMark({ food }: { food: Food }) {
  return food.verified ? (
    <CircleCheck className="h-3.5 w-3.5 shrink-0 text-success" strokeWidth={2.6} role="img" aria-label="Verified food" />
  ) : (
    <UnverifiedMark food={food} />
  );
}
