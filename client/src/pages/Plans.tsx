import { userRole } from "@/lib/utils";
import { useState, useMemo, useEffect } from "react";
import { EditableWorkoutPlan } from "@/components/EditableWorkoutPlan";
import { MealPlan } from "@/components/MealPlan";
import { SupplementsPlan } from "@/components/SupplementsPlan";
import { CopyPlanToClientDialog } from "@/components/CopyPlanToClientDialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { whileGoing } from "@/lib/work-going";
import { useAuth } from "@/contexts/AuthContext";
import { Loader2, Dumbbell, UtensilsCrossed, CheckCircle2, Copy } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { TrainingNote } from "@/components/TrainingNote";
import {
  type Level, type WorkoutType, type SubCategory, type DietType,
  WORKOUT_HIERARCHY, BEGINNER_GYM_DAYS,
  WORKOUT_TYPE_LABELS, SUB_CATEGORY_LABELS,
} from "@/lib/workout-constants";



// Deduplicate rows by day_number, keeping the most recent entry (last by id/created_at)
function deduplicateByDayNumber(rows: any[]): any[] {
  const seen = new Map<number, any>();
  for (const row of rows) {
    const existing = seen.get(row.day_number);
    // Keep the latest entry (higher id = more recent)
    if (!existing || row.id > existing.id) {
      seen.set(row.day_number, row);
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.day_number - b.day_number);
}

/**
 * The client's own Plans page, and with `section="training"` the training plan on a coach's client page. Meal plans can only be
 * read here: coaches make them in the meal plan builder (pages/client/NutritionTab.tsx).
 */
export default function Plans({ section }: { section?: 'training' } = {}) {
  const { user, viewedUserId, viewedCoachId } = useAuth();
  const isCoach = userRole(user) === 'coach';
  const isAdmin = userRole(user) === 'admin';
  const targetUserId = viewedUserId || user?.id; // Use viewed user or current user
  const effectiveCoachId = viewedCoachId || (isCoach ? user?.id : null); // Coach ID for template fallback

  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Workout hierarchy state
  const [level, setLevel] = useState<Level>('Beginner');
  const [workoutType, setWorkoutType] = useState<WorkoutType | ''>('');
  const [subCategory, setSubCategory] = useState<SubCategory | ''>('');
  const [daysPerWeek, setDaysPerWeek] = useState<number | ''>('');

  // Which meal plan to show: the client's active one
  const [caloriesTarget, setCaloriesTarget] = useState<number>(1200);
  const [dietType, setDietType] = useState<DietType>('Vegetarian');

  // Copy plan dialog state
  const [isCopyWorkoutDialogOpen, setIsCopyWorkoutDialogOpen] = useState(false);
  const [isCopyTrainingNotesDialogOpen, setIsCopyTrainingNotesDialogOpen] = useState(false);


  // Fetch user profile to get active plan
  const { data: userProfile } = useQuery({
    queryKey: ['userProfile', targetUserId],
    queryFn: async () => {
      if (!targetUserId) return null;

      const { data, error } = await supabase
        .from('users')
        .select('active_workout_plan, active_meal_plan')
        .eq('id', targetUserId)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!targetUserId,
  });

  // Load active plan on mount
  useEffect(() => {
    if (userProfile) {
      // Workout Plan
      if (userProfile.active_workout_plan) {
        try {
          const plan = JSON.parse(userProfile.active_workout_plan);
          if (plan) {
            setLevel(plan.level);
            setWorkoutType(plan.workoutType);
            setSubCategory(plan.subCategory || '');
            setDaysPerWeek(plan.daysPerWeek);
          }
        } catch (e) {
          console.error("Failed to parse active workout plan", e);
        }
      }

      // Meal Plan
      if (userProfile.active_meal_plan) {
        try {
          const plan = JSON.parse(userProfile.active_meal_plan);
          if (plan) {
            if (plan.calories) setCaloriesTarget(plan.calories);
            if (plan.dietType) setDietType(plan.dietType);
          }
        } catch (e) {
          console.error("Failed to parse active meal plan", e);
        }
      }
    }
  }, [userProfile]);

  // Get available workout types for selected level
  const availableWorkoutTypes = useMemo(() => {
    return Object.keys(WORKOUT_HIERARCHY[level] || {}) as WorkoutType[];
  }, [level]);

  // Get available sub-categories for selected workout type
  const availableSubCategories = useMemo(() => {
    if (!workoutType) return [];
    const config = WORKOUT_HIERARCHY[level]?.[workoutType];
    return config?.subCategories || [];
  }, [level, workoutType]);

  // Get available days options
  const availableDaysOptions = useMemo(() => {
    if (!workoutType) return [];
    const config = WORKOUT_HIERARCHY[level]?.[workoutType];

    // Special case for Beginner GYM_WORKOUT
    if (level === 'Beginner' && workoutType === 'GYM_WORKOUT' && subCategory) {
      return BEGINNER_GYM_DAYS[subCategory] || [];
    }

    return config?.daysOptions || [];
  }, [level, workoutType, subCategory]);

  // Check if sub-category is needed
  const needsSubCategory = useMemo(() => {
    if (!workoutType) return false;
    const config = WORKOUT_HIERARCHY[level]?.[workoutType];
    return config?.subCategories !== null && (config?.subCategories?.length ?? 0) > 0;
  }, [level, workoutType]);

  // Reset dependent selections when parent changes
  const handleLevelChange = (newLevel: Level) => {
    setLevel(newLevel);
    setWorkoutType('');
    setSubCategory('');
    setDaysPerWeek('');
  };

  const handleWorkoutTypeChange = (newType: WorkoutType) => {
    setWorkoutType(newType);
    setSubCategory('');
    setDaysPerWeek('');
  };

  const handleSubCategoryChange = (newSubCat: SubCategory) => {
    setSubCategory(newSubCat);
    setDaysPerWeek('');
  };

  // Check if all selections are complete
  const isSelectionComplete = useMemo(() => {
    if (!workoutType || !daysPerWeek) return false;
    if (needsSubCategory && !subCategory) return false;
    return true;
  }, [workoutType, daysPerWeek, needsSubCategory, subCategory]);

  // Query workout plans based on selections
  // First tries user's custom plans, then falls back to global templates
  const { data: workoutPlans, isLoading: isLoadingWorkouts } = useQuery({
    queryKey: ['workoutPlans', targetUserId, effectiveCoachId, level, workoutType, subCategory, daysPerWeek],
    queryFn: async () => {
      // First: Try to get user's custom workout plans
      let userQuery = supabase
        .from('workout_plans')
        .select('*')
        .eq('user_id', targetUserId)
        .eq('level', level)
        .eq('workout_type', workoutType)
        .eq('days_per_week', daysPerWeek);

      if (subCategory) {
        userQuery = userQuery.eq('sub_category', subCategory);
      } else {
        userQuery = userQuery.is('sub_category', null);
      }

      const { data: userPlans, error: userError } = await userQuery.order('day_number', { ascending: true });
      if (userError) throw userError;

      // If user has custom plans, return those (deduplicated by day_number)
      if (userPlans && userPlans.length > 0) {
        const deduped = deduplicateByDayNumber(userPlans);
        return deduped.map(plan => {
          const exercises = plan.exercises ? JSON.parse(plan.exercises) : [];
          const exercisesWithIds = exercises.map((ex: any, idx: number) => ({
            ...ex,
            id: ex.id || `ex-${plan.id}-${idx}-${Date.now()}`
          }));
          return {
            id: plan.id,
            dayNumber: plan.day_number,
            focus: plan.focus || '',
            exercises: exercisesWithIds,
            isTemplate: false,
          };
        });
      }

      // Second: Fall back to coach's private templates (if coach is viewing)
      if (effectiveCoachId) {
        let coachQuery = supabase
          .from('workout_templates')
          .select('*')
          .eq('coach_id', effectiveCoachId)
          .eq('level', level)
          .eq('workout_type', workoutType)
          .eq('days_per_week', daysPerWeek);

        if (subCategory) {
          coachQuery = coachQuery.eq('sub_category', subCategory);
        } else {
          coachQuery = coachQuery.is('sub_category', null);
        }

        const { data: coachTemplates } = await coachQuery.order('day_number', { ascending: true });

        if (coachTemplates && coachTemplates.length > 0) {
          const dedupedCoach = deduplicateByDayNumber(coachTemplates);
          return dedupedCoach.map(plan => {
            const exercises = plan.exercises ? JSON.parse(plan.exercises) : [];
            const exercisesWithIds = exercises.map((ex: any, idx: number) => ({
              ...ex,
              id: ex.id || `coach-tpl-ex-${plan.id}-${idx}`
            }));
            return {
              id: plan.id,
              dayNumber: plan.day_number,
              focus: plan.focus || '',
              exercises: exercisesWithIds,
              isTemplate: true,
            };
          });
        }
      }

      // Third: Fall back to global templates
      let templateQuery = supabase
        .from('workout_templates')
        .select('*')
        .is('coach_id', null)
        .eq('level', level)
        .eq('workout_type', workoutType)
        .eq('days_per_week', daysPerWeek);

      if (subCategory) {
        templateQuery = templateQuery.eq('sub_category', subCategory);
      } else {
        templateQuery = templateQuery.is('sub_category', null);
      }

      const { data: templates, error: templateError } = await templateQuery.order('day_number', { ascending: true });
      if (templateError) throw templateError;

      // Deduplicate templates by day_number as well
      const dedupedTemplates = deduplicateByDayNumber(templates || []);
      return dedupedTemplates.map(plan => {
        const exercises = plan.exercises ? JSON.parse(plan.exercises) : [];
        const exercisesWithIds = exercises.map((ex: any, idx: number) => ({
          ...ex,
          id: ex.id || `tpl-ex-${plan.id}-${idx}`
        }));
        return {
          id: plan.id,
          dayNumber: plan.day_number,
          focus: plan.focus || '',
          exercises: exercisesWithIds,
          isTemplate: true,
        };
      });
    },
    enabled: !!targetUserId && isSelectionComplete,
  });

  const { data: mealPlans, isLoading: isLoadingMeals } = useQuery({
    queryKey: ['mealPlans', targetUserId, caloriesTarget, dietType],
    queryFn: async () => {
      // 1. Try to get user custom plans for this configuration
      let userQuery = supabase
        .from('meal_plans')
        .select('*')
        .eq('user_id', targetUserId)
        .eq('calories_target', caloriesTarget)
        .eq('diet_type', dietType);

      const { data: userPlans, error: userError } = await userQuery;
      if (userError) throw userError;

      if (userPlans && userPlans.length > 0) {
        return { source: 'custom', plans: userPlans };
      }

      // 2. Fallback to global templates
      const { data: template, error: templateError } = await supabase
        .from('meal_templates')
        .select('*')
        .is('coach_id', null)
        .eq('calories_target', caloriesTarget)
        .eq('diet_type', dietType)
        .limit(1)
        .maybeSingle();

      if (templateError) throw templateError;

      return { source: 'template', template };
    },
    enabled: !!targetUserId && !section,
  });

  const currentMealPlan = useMemo(() => {
    // Logic extracted to useMemo for stability
    if (mealPlans?.source === 'custom' && mealPlans.plans) {
      // Filter for relevant days
      const relevantDetails = mealPlans.plans.filter((m: any) => m.day_of_week === 'Daily' || m.day_of_week === 'Monday');

      const getMeal = (type: string) => {
        // Priority: Daily > Monday
        let meal = relevantDetails.find((m: any) => m.meal_type === type && m.day_of_week === 'Daily');
        if (!meal) {
          meal = relevantDetails.find((m: any) => m.meal_type === type && m.day_of_week === 'Monday');
        }

        return {
          id: meal?.id || `new-${type}`,
          name: meal?.description || '',
          calories: meal?.calories || 0,
          protein: parseFloat(meal?.protein || '0'),
          carbs: parseFloat(meal?.carbs || '0'),
          fats: parseFloat(meal?.fats || '0'),
        };
      };

      return {
        breakfast: getMeal('Breakfast'),
        mid_morning_snack: getMeal('Mid Morning Snack'),
        lunch: getMeal('Lunch'),
        evening_snack: getMeal('Evening Snack'),
        dinner: getMeal('Dinner'),
      };
    }

    // Template fallback
    if (mealPlans?.source === 'template' && mealPlans.template) {
      try {
        const content = JSON.parse(mealPlans.template.content);
        return {
          breakfast: { ...content.breakfast, id: `tpl-bf` },
          mid_morning_snack: { ...content.mid_morning_snack, id: `tpl-mms` },
          lunch: { ...content.lunch, id: `tpl-ln` },
          evening_snack: { ...content.evening_snack, id: `tpl-evs` },
          dinner: { ...content.dinner, id: `tpl-dn` },
        };
      } catch (err) {
        console.error("Error parsing meal template", err);
      }
    }

    return {
      breakfast: { id: 'def-bf', name: '', calories: 0, protein: 0, carbs: 0, fats: 0 },
      mid_morning_snack: { id: 'def-mms', name: '', calories: 0, protein: 0, carbs: 0, fats: 0 },
      lunch: { id: 'def-ln', name: '', calories: 0, protein: 0, carbs: 0, fats: 0 },
      evening_snack: { id: 'def-evs', name: '', calories: 0, protein: 0, carbs: 0, fats: 0 },
      dinner: { id: 'def-dn', name: '', calories: 0, protein: 0, carbs: 0, fats: 0 },
    };
  }, [mealPlans]);

  // Generate default workout plan based on days per week
  const defaultWorkoutPlan = useMemo(() => {
    if (!daysPerWeek) return [];
    return Array.from({ length: daysPerWeek as number }, (_, index) => ({
      id: `default-${index + 1}`,
      dayNumber: index + 1,
      focus: '',
      exercises: []
    }));
  }, [daysPerWeek]);

  // Handle confirming the plan
  const handleConfirmPlan = () => whileGoing(async () => {
    if (!targetUserId || !isSelectionComplete || !isCoach) return; // Only coaches can confirm plans

    try {
      // 1. Update user's active plan preference
      const planConfig = { level, workoutType, subCategory, daysPerWeek };
      const { error: updateError } = await supabase
        .from('users')
        .update({ active_workout_plan: JSON.stringify(planConfig) })
        .eq('id', targetUserId);

      if (updateError) throw updateError;

      // 2. If it's a template, copy to workout_plans
      const isTemplate = workoutPlans?.[0]?.isTemplate;

      if (isTemplate && workoutPlans) {
        const rows = workoutPlans.map(day => ({
          user_id: targetUserId,
          level: level,
          workout_type: workoutType,
          sub_category: subCategory || null,
          days_per_week: daysPerWeek,
          day_number: day.dayNumber,
          focus: day.focus,
          exercises: JSON.stringify(day.exercises),
        }));

        // First delete any existing to avoid duplicates if they click multiple times or overwrite
        // Actually EditableWorkoutPlan does delete-insert, so we can do same or just insert if empty.
        // Let's use delete-then-insert to be safe and consistent with "Reset to template" logic.
        let deleteQuery = supabase
          .from('workout_plans')
          .delete()
          .eq('user_id', targetUserId)
          .eq('level', level)
          .eq('workout_type', workoutType)
          .eq('days_per_week', daysPerWeek);

        if (subCategory) {
          deleteQuery = deleteQuery.eq('sub_category', subCategory);
        } else {
          deleteQuery = deleteQuery.is('sub_category', null);
        }
        await deleteQuery;

        const { error: insertError } = await supabase
          .from('workout_plans')
          .insert(rows);

        if (insertError) throw insertError;

        queryClient.invalidateQueries({ queryKey: ['workoutPlans'] });
        queryClient.invalidateQueries({ queryKey: ['userProfile'] }); // Refresh profile to confirm active logic
      }

      toast({
        title: "Plan Confirmed",
        description: "This workout plan has been assigned to your profile."
      });

    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to confirm plan",
        variant: "destructive"
      });
    }
  });

  // Check if current selection matches active plan
  const isCurrentActive = useMemo(() => {
    if (!userProfile?.active_workout_plan) return false;
    try {
      const active = JSON.parse(userProfile.active_workout_plan);
      return (
        active.level === level &&
        active.workoutType === workoutType &&
        (active.subCategory || '') === (subCategory || '') &&
        active.daysPerWeek === daysPerWeek
      );
    } catch {
      return false;
    }
  }, [userProfile, level, workoutType, subCategory, daysPerWeek]);

  // Copy workout plan from current client to selected clients
  const handleCopyWorkoutPlan = (targetClientIds: string[]) => whileGoing(async () => {
    if (!targetUserId || !isSelectionComplete || !workoutPlans || workoutPlans.length === 0) return;

    try {
      const planConfig = JSON.stringify({ level, workoutType, subCategory, daysPerWeek });

      for (const clientId of targetClientIds) {
        // 1. Update target client's active workout plan
        const { error: updateError } = await supabase
          .from('users')
          .update({ active_workout_plan: planConfig })
          .eq('id', clientId);

        if (updateError) throw updateError;

        // 2. Delete existing workout plans for this config
        let deleteQuery = supabase
          .from('workout_plans')
          .delete()
          .eq('user_id', clientId)
          .eq('level', level)
          .eq('workout_type', workoutType)
          .eq('days_per_week', daysPerWeek);

        if (subCategory) {
          deleteQuery = deleteQuery.eq('sub_category', subCategory);
        } else {
          deleteQuery = deleteQuery.is('sub_category', null);
        }
        const { error: delError } = await deleteQuery;
        if (delError) throw delError;

        // 3. Insert copied workout plan rows
        const rows = workoutPlans.map(day => ({
          user_id: clientId,
          level: level,
          workout_type: workoutType,
          sub_category: subCategory || null,
          days_per_week: daysPerWeek,
          day_number: day.dayNumber,
          focus: day.focus,
          exercises: JSON.stringify(day.exercises),
        }));

        const { error: insertError } = await supabase
          .from('workout_plans')
          .insert(rows);

        if (insertError) throw insertError;
      }

      toast({
        title: "Workout Plan Copied",
        description: `Plan copied to ${targetClientIds.length} client${targetClientIds.length > 1 ? 's' : ''} successfully.`,
      });

      queryClient.invalidateQueries({ queryKey: ['workoutPlans'] });
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to copy workout plan",
        variant: "destructive",
      });
      throw error; // Re-throw so dialog knows it failed
    }
  });

  // Copy training notes to selected clients
  const handleCopyTrainingNotes = (targetClientIds: string[]) => whileGoing(async () => {
    if (!targetUserId) return;

    try {
      // Fetch current user's training note
      const { data: sourceData, error: fetchError } = await supabase
        .from('users')
        .select('training_note')
        .eq('id', targetUserId)
        .single();

      if (fetchError) throw fetchError;

      for (const clientId of targetClientIds) {
        const { error: updateError } = await supabase
          .from('users')
          .update({ training_note: sourceData?.training_note || '' })
          .eq('id', clientId);

        if (updateError) throw updateError;
      }

      toast({
        title: "Training Notes Copied",
        description: `Notes copied to ${targetClientIds.length} client${targetClientIds.length > 1 ? 's' : ''} successfully.`,
      });
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to copy training notes",
        variant: "destructive",
      });
      throw error;
    }
  });

  // Check if the current plan has actual content (not empty defaults)
  const hasWorkoutPlanContent = workoutPlans && workoutPlans.length > 0 && !workoutPlans[0]?.isTemplate;

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {!section && (
        <div>
          <h1 className="text-3xl font-bold mb-2" data-testid="text-plans-title">
            Training & Nutrition Plans
          </h1>
          <p className="text-muted-foreground">Personalized workout and meal plans for your fitness journey</p>
        </div>
      )}

      {/* With `section` the client page's tab picks the section, so the outer tabs are not shown. */}
      <Tabs
        {...(section ? { value: 'workout' } : { defaultValue: 'workout' })}
        className="w-full"
      >
        {!section && (
        <TabsList className="grid w-full max-w-md grid-cols-2 h-12">
          <TabsTrigger value="workout" data-testid="tab-workout" className="text-base">
            <Dumbbell className="w-4 h-4 mr-2" />
            Training Plan
          </TabsTrigger>
          <TabsTrigger value="meal" data-testid="tab-meal" className="text-base">
            <UtensilsCrossed className="w-4 h-4 mr-2" />
            Nutrition Plan
          </TabsTrigger>
        </TabsList>
        )}

        <TabsContent value="workout" className="space-y-6 mt-6">
          <Tabs defaultValue="training-workout" className="w-full">
            <TabsList className="grid w-full max-w-md grid-cols-2 h-10 mb-6">
              <TabsTrigger value="training-workout">Workout</TabsTrigger>
              <TabsTrigger value="training-notes">Notes</TabsTrigger>
            </TabsList>

            <TabsContent value="training-workout">
              {/* Hierarchical Selection */}
              {isCoach && (
                <Card className="p-6 mb-6">
                  <h3 className="text-lg font-semibold mb-4">Select Your Workout Plan</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* Level */}
                    <div>
                      <label className="text-sm font-medium text-muted-foreground mb-2 block">Level</label>
                      <Select value={level} onValueChange={(v) => handleLevelChange(v as Level)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Beginner">Beginner</SelectItem>
                          <SelectItem value="Intermediate">Intermediate</SelectItem>
                          <SelectItem value="Advanced">Advanced</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Workout Type */}
                    <div>
                      <label className="text-sm font-medium text-muted-foreground mb-2 block">Workout Type</label>
                      <Select
                        value={workoutType}
                        onValueChange={(v) => handleWorkoutTypeChange(v as WorkoutType)}
                        disabled={availableWorkoutTypes.length === 0}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select type..." />
                        </SelectTrigger>
                        <SelectContent>
                          {availableWorkoutTypes.map(type => (
                            <SelectItem key={type} value={type}>
                              {WORKOUT_TYPE_LABELS[type]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Sub-Category (conditional) */}
                    {needsSubCategory && (
                      <div>
                        <label className="text-sm font-medium text-muted-foreground mb-2 block">Category</label>
                        <Select
                          value={subCategory || ''}
                          onValueChange={(v) => handleSubCategoryChange(v as SubCategory)}
                          disabled={!workoutType}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select category..." />
                          </SelectTrigger>
                          <SelectContent>
                            {availableSubCategories.map(cat => (
                              <SelectItem key={cat!} value={cat!}>
                                {SUB_CATEGORY_LABELS[cat!]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    {/* Days Per Week */}
                    <div>
                      <label className="text-sm font-medium text-muted-foreground mb-2 block">Days Per Week</label>
                      <Select
                        value={daysPerWeek ? String(daysPerWeek) : ''}
                        onValueChange={(v) => setDaysPerWeek(Number(v))}
                        disabled={availableDaysOptions.length === 0}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select days..." />
                        </SelectTrigger>
                        <SelectContent>
                          {availableDaysOptions.map(days => (
                            <SelectItem key={days} value={String(days)}>
                              {days}-day
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </Card>
              )}

              {/* Confirm Button Area */}
              {isCoach && isSelectionComplete && !isLoadingWorkouts && (
                <div className="flex justify-end gap-3 mb-6">
                  {hasWorkoutPlanContent && viewedUserId && (
                    <Button
                      size="lg"
                      variant="outline"
                      onClick={() => setIsCopyWorkoutDialogOpen(true)}
                    >
                      <Copy className="w-5 h-5 mr-2" />
                      Copy to Another Client
                    </Button>
                  )}
                  <Button
                    size="lg"
                    onClick={handleConfirmPlan}
                    disabled={isCurrentActive}
                    variant={isCurrentActive ? "outline" : "default"}
                    className={isCurrentActive ? "border-green-500 text-green-600 hover:text-green-700 bg-green-50" : ""}
                  >
                    {isCurrentActive ? (
                      <>
                        <CheckCircle2 className="w-5 h-5 mr-2" />
                        Current Active Plan
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-5 h-5 mr-2" />
                        Confirm & Start This Plan
                      </>
                    )}
                  </Button>
                </div>
              )}

              {/* Workout Plan Display */}
              {isSelectionComplete ? (
                isLoadingWorkouts ? (
                  <div className="flex items-center justify-center min-h-[200px]">
                    <Loader2 className="w-8 h-8 animate-spin text-primary" />
                  </div>
                ) : (
                  // EditableWorkoutPlan now uses AuthContext internally for user ID
                  <EditableWorkoutPlan
                    initialPlan={workoutPlans && workoutPlans.length > 0 ? workoutPlans : defaultWorkoutPlan}
                    level={level}
                    workoutType={workoutType as WorkoutType}
                    subCategory={subCategory || null}
                    daysPerWeek={daysPerWeek as number}
                    isReadOnly={!isCoach}
                    onSave={() => {
                      queryClient.invalidateQueries({ queryKey: ['workoutPlans'] });
                    }}
                  />
                )
              ) : (
                <Card className="p-12 text-center">
                  <p className="text-muted-foreground">
                    {isCoach
                      ? "Please complete all selections above to view the workout plan"
                      : "No workout plan has been assigned yet. Please contact your coach."}
                  </p>
                </Card>
              )}
            </TabsContent>

            <TabsContent value="training-notes">
              {isCoach && viewedUserId && (
                <div className="flex justify-end mb-4">
                  <Button
                    variant="outline"
                    onClick={() => setIsCopyTrainingNotesDialogOpen(true)}
                  >
                    <Copy className="w-4 h-4 mr-2" />
                    Copy to Another Client
                  </Button>
                </div>
              )}
              <TrainingNote
                userId={targetUserId!}
                noteType="training"
                title="Training Notes"
                isCoach={isCoach}
              />
            </TabsContent>
          </Tabs>
        </TabsContent>

        <TabsContent value="meal" className="space-y-6 mt-6">
          <Tabs defaultValue="nutrition-meal" className="w-full">
            <TabsList className="grid w-full max-w-md grid-cols-3 h-10 mb-6">
              <TabsTrigger value="nutrition-meal">Meal Plan</TabsTrigger>
              <TabsTrigger value="nutrition-supplements">Supplements</TabsTrigger>
              <TabsTrigger value="nutrition-notes">Notes</TabsTrigger>
            </TabsList>

            <TabsContent value="nutrition-meal">
              {userProfile?.active_meal_plan ? (
                isLoadingMeals ? (
                  <div className="flex items-center justify-center min-h-[200px]">
                    <Loader2 className="w-8 h-8 animate-spin text-primary" />
                  </div>
                ) : (
                  <MealPlan plan={currentMealPlan} />
                )
              ) : (
                <Card className="p-12 text-center">
                  <p className="text-muted-foreground">
                    No nutrition plan has been assigned yet. Please contact your coach.
                  </p>
                </Card>
              )}
            </TabsContent>

            <TabsContent value="nutrition-supplements">
              <SupplementsPlan
                userId={targetUserId!}
                isCoach={isCoach}
              />
            </TabsContent>

            <TabsContent value="nutrition-notes">
              <TrainingNote
                userId={targetUserId!}
                noteType="nutrition"
                title="Nutrition Notes"
                isCoach={isCoach}
              />
            </TabsContent>
          </Tabs>
        </TabsContent>
      </Tabs>

      {/* Copy Plan Dialogs */}
      <CopyPlanToClientDialog
        open={isCopyWorkoutDialogOpen}
        onOpenChange={setIsCopyWorkoutDialogOpen}
        onConfirm={handleCopyWorkoutPlan}
        planType="workout"
        excludeClientId={targetUserId || undefined}
      />

      <CopyPlanToClientDialog
        open={isCopyTrainingNotesDialogOpen}
        onOpenChange={setIsCopyTrainingNotesDialogOpen}
        onConfirm={handleCopyTrainingNotes}
        planType="training_notes"
        excludeClientId={targetUserId || undefined}
      />
    </div>
  );
}
