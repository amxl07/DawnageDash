import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Utensils, Coffee, Sun, Moon } from "lucide-react";
import type { ClientMeal, DayMealPlan } from "@/lib/client-meals";

const total = (meals: ClientMeal[], key: "calories" | "protein" | "carbs" | "fats") =>
  (meals.every((meal) => meal[key] == null) ? null : Number(meals.reduce((sum, meal) => sum + (meal[key] ?? 0), 0).toFixed(1)));
const kcal = (value: number | null) => (value == null ? "Calories not listed" : `${value} cal`);
const grams = (value: number | null) => (value == null ? "not listed" : `${value}g`);

/** The client's own view of their meal plan, to read only. Coaches use the meal plan builder. */
export function MealPlan({ plan }: { plan: DayMealPlan }) {
  const meals = [plan.breakfast, plan.mid_morning_snack, plan.lunch, plan.evening_snack, plan.dinner];

  const renderMeal = (mealType: keyof DayMealPlan, icon: React.ReactNode, label: string) => {
    const meal = plan[mealType];
    return (
      <div className="p-4 rounded-xl bg-muted/50 space-y-3" data-testid={`meal-${mealType}`}>
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            {icon}
          </div>
          <div className="flex-1">
            <h4 className="font-semibold">{label}</h4>
            <p className="whitespace-pre-line text-sm text-muted-foreground">{meal.name}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs sm:text-sm mt-2 sm:mt-0">
          <Badge variant="outline" className="rounded-full font-display text-xs">{kcal(meal.calories)}</Badge>
          <span className="text-muted-foreground">P: {grams(meal.protein)}</span>
          <span className="text-muted-foreground">C: {grams(meal.carbs)}</span>
          <span className="text-muted-foreground">F: {grams(meal.fats)}</span>
        </div>
      </div>
    );
  };

  return (
    <Card className="p-4 sm:p-6 rounded-2xl" data-testid="card-meal-plan">
      <div className="mb-8 sm:mb-6">
        <h3 className="text-xl sm:text-2xl font-bold mb-1 sm:mb-2">Daily Meal Plan</h3>
        <p className="text-xs sm:text-sm text-muted-foreground">Your personalized nutrition guide</p>
      </div>

      <div className="mb-6 p-4 rounded-xl bg-primary/5 border border-primary/20">
        <div className="flex items-center justify-between mb-2">
          <h4 className="font-semibold">Daily Totals</h4>
          <Badge className="rounded-full font-display">{kcal(total(meals, "calories"))}</Badge>
        </div>
        <div className="flex items-center gap-6 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Protein:</span>
            <span className="font-semibold font-display">{grams(total(meals, "protein"))}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Carbs:</span>
            <span className="font-semibold font-display">{grams(total(meals, "carbs"))}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Fats:</span>
            <span className="font-semibold font-display">{grams(total(meals, "fats"))}</span>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {renderMeal("breakfast", <Coffee className="w-5 h-5 text-primary" />, "Breakfast")}
        {renderMeal("mid_morning_snack", <Utensils className="w-5 h-5 text-primary" />, "Mid-Morning Snack")}
        {renderMeal("lunch", <Sun className="w-5 h-5 text-primary" />, "Lunch")}
        {renderMeal("evening_snack", <Utensils className="w-5 h-5 text-primary" />, "Evening Snack")}
        {renderMeal("dinner", <Moon className="w-5 h-5 text-primary" />, "Dinner")}
      </div>
    </Card>
  );
}
