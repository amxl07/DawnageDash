import { userRole } from "@/lib/utils";
import { useState, useMemo, useEffect } from "react";
import { EditableWorkoutPlan } from "@/components/EditableWorkoutPlan";
import { MealPlan } from "@/components/MealPlan";
import { clientMeals } from "@/lib/client-meals";
import { SupplementsPlan } from "@/components/SupplementsPlan";
import { CopyPlanToClientDialog } from "@/components/CopyPlanToClientDialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/dash/PageHeader";
import { StatusChip } from "@/components/dash/StatusChip";
import { CARD, CardError, CardSkeleton } from "@/components/overview/OverviewCard";
import { useClientRow } from "@/components/client/ClientHeader";
import { CardioStepsInput } from "@/components/CardioStepsInput";
import { Section } from "@/components/training/Section";
import { firstName } from "@/lib/client-facts";
import { planName } from "@/lib/workout-facts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { whileGoing } from "@/lib/work-going";
import { useAuth } from "@/contexts/AuthContext";
import { Loader2, Dumbbell, UtensilsCrossed, Copy } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { TrainingNote } from "@/components/TrainingNote";
import {
  type Level, type WorkoutType, type SubCategory, type DietType,
  WORKOUT_HIERARCHY, BEGINNER_GYM_DAYS,
  WORKOUT_TYPE_LABELS, SUB_CATEGORY_LABELS,
} from "@/lib/workout-constants";
import { pickTemplate, templateLine } from "@/lib/workout-templates";



// The client's own rows: one per day_number, the one with the higher id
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


  // The client's first name, for the coach's words; the client page's header already reads this row.
  const { data: client } = useClientRow(section && targetUserId ? targetUserId : '');
  const name = firstName(client?.full_name);

  // Fetch user profile to get active plan
  const { data: userProfile, isError: isProfileError, refetch: refetchProfile } = useQuery({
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
  const { data: workoutPlans, isError: isWorkoutError, isFetching: isReadingWorkouts, refetch: refetchWorkouts } = useQuery({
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

      // A template's days, with the words that say which template it is.
      const templateDays = (rows: any[], shared: boolean, idPrefix: string) => {
        const pick = pickTemplate(rows);
        const from = templateLine(pick, shared);
        return pick.days.map(plan => {
          const exercises = plan.exercises ? JSON.parse(plan.exercises) : [];
          const exercisesWithIds = exercises.map((ex: any, idx: number) => ({
            ...ex,
            id: ex.id || `${idPrefix}-${plan.id}-${idx}`
          }));
          return {
            id: plan.id,
            dayNumber: plan.day_number,
            focus: plan.focus || '',
            exercises: exercisesWithIds,
            isTemplate: true,
            from,
          };
        });
      };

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
            from: undefined,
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

        const { data: coachTemplates, error: coachError } = await coachQuery.order('day_number', { ascending: true });
        if (coachError) throw coachError;

        if (coachTemplates && coachTemplates.length > 0) return templateDays(coachTemplates, false, 'coach-tpl-ex');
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

      return templateDays(templates || [], true, 'tpl-ex');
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
    if (mealPlans?.source === 'custom' && mealPlans.plans) return clientMeals(mealPlans.plans);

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
        // Nothing is inserted beside days that are still there: they would be there twice.
        const { error: deleteError } = await deleteQuery;
        const { error: insertError } = deleteError ? { error: deleteError } : await supabase
          .from('workout_plans')
          .insert(rows);

        // The profile isn't read again, so "Confirm plan" stays.
        if (insertError) throw new Error("The days weren't saved. Press Confirm plan again.");
      }

      // The days are read again only when a template was copied. The client's own rows are as they were, and reading them again
      // would replace what is typed and not yet saved.
      if (isTemplate) queryClient.invalidateQueries({ queryKey: ['workoutPlans'] });
      queryClient.invalidateQueries({ queryKey: ['userProfile'] }); // what the client follows now

      toast({
        title: "Plan confirmed",
        description: `${name ?? 'The client'} now follows this plan.`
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
        title: "Workout plan copied",
        description: `Plan copied to ${targetClientIds.length} client${targetClientIds.length > 1 ? 's' : ''} successfully.`,
      });

    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to copy workout plan",
        variant: "destructive",
      });
      throw error; // Re-throw so dialog knows it failed
    } finally {
      // Some may be written even when one failed.
      queryClient.invalidateQueries({ queryKey: ['workoutPlans'] });
      queryClient.invalidateQueries({ queryKey: ['userProfile'] }); // what the others follow now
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
        title: "Training notes copied",
        description: `Notes copied to ${targetClientIds.length} client${targetClientIds.length > 1 ? 's' : ''} successfully.`,
      });
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to copy training notes",
        variant: "destructive",
      });
      throw error;
    } finally {
      // An old note of theirs, kept from before, could be saved over the copy. Some may be written even when one failed.
      void queryClient.invalidateQueries({ queryKey: ['trainingNote'] });
    }
  });

  // Check if the current plan has actual content (not empty defaults)
  const hasWorkoutPlanContent = workoutPlans && workoutPlans.length > 0 && !workoutPlans[0]?.isTemplate;

  // What the client follows, as saved. Said when the plan shown is another one.
  const followed = (() => {
    try {
      const active = JSON.parse(userProfile?.active_workout_plan ?? 'null');
      return active?.level && active?.workoutType && active?.daysPerWeek ? planName(active) : null;
    } catch {
      return null;
    }
  })();

  const what = name ? `${name}'s training plan` : 'the training plan';
  const picker = (label: string, id: string, value: string, onChange: (v: string) => void, options: { value: string; label: string }[], disabled = false) => (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id={id}>
          <SelectValue placeholder="Choose" />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );

  let planBody;
  if (isProfileError && !userProfile) {
    planBody = <CardError what={what} onRetry={() => void refetchProfile()} />;
  } else if (!userProfile) {
    planBody = <CardSkeleton label="Loading the training plan" lines={5} />;
  } else {
    // A failed read is never shown as an empty plan: a coach could save that over the real one.
    const failed = isSelectionComplete && isWorkoutError && !workoutPlans;
    // Nothing read yet, whether on its way or waiting for a connection, is not an empty plan either.
    const ready = isSelectionComplete && !!workoutPlans;
    planBody = (
      <>
        {isCoach && (
          <div className={CARD}>
            <div className={`grid gap-4 sm:grid-cols-2 ${needsSubCategory ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
              {picker('Level', 'plan-level', level, (v) => handleLevelChange(v as Level),
                ['Beginner', 'Intermediate', 'Advanced'].map((v) => ({ value: v, label: v })))}
              {picker('Workout type', 'plan-type', workoutType, (v) => handleWorkoutTypeChange(v as WorkoutType),
                availableWorkoutTypes.map((v) => ({ value: v, label: WORKOUT_TYPE_LABELS[v] })), availableWorkoutTypes.length === 0)}
              {needsSubCategory && picker('Category', 'plan-category', subCategory || '', (v) => handleSubCategoryChange(v as SubCategory),
                availableSubCategories.map((v) => ({ value: v!, label: SUB_CATEGORY_LABELS[v!] })), !workoutType)}
              {picker('Days per week', 'plan-days', daysPerWeek ? String(daysPerWeek) : '', (v) => setDaysPerWeek(Number(v)),
                availableDaysOptions.map((v) => ({ value: String(v), label: `${v} days` })), availableDaysOptions.length === 0)}
            </div>
            {ready && (
              <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
                {!isCurrentActive && followed ? (
                  <p className="mr-auto min-w-0 text-sm text-muted-foreground">{name ? `${name} follows` : 'They follow'} {followed} now.</p>
                ) : null}
                {hasWorkoutPlanContent && viewedUserId && (
                  <Button variant="secondary" onClick={() => setIsCopyWorkoutDialogOpen(true)}>
                    <Copy aria-hidden /> Copy to another client
                  </Button>
                )}
                {isCurrentActive
                  ? <StatusChip tone="success" label="Current plan" />
                  : <Button onClick={handleConfirmPlan}>Confirm plan</Button>}
              </div>
            )}
          </div>
        )}

        {!isSelectionComplete ? (
          <div className={`${CARD} text-center`}>
            <p className="text-sm text-muted-foreground">
              {isCoach
                ? "Choose every option above to see the plan."
                : "No workout plan has been assigned yet. Please contact your coach."}
            </p>
          </div>
        ) : failed ? (
          <CardError what={what} onRetry={() => void refetchWorkouts()} />
        ) : !workoutPlans ? (
          <CardSkeleton label="Loading the training plan" lines={5} />
        ) : (
          <>
          {/* Which template these days are: for the coach and the admin, not on a client's own page. */}
          {(isCoach || isAdmin) && workoutPlans[0]?.from ? <p className="text-sm text-muted-foreground">{workoutPlans[0].from}</p> : null}
          {/* EditableWorkoutPlan now uses AuthContext internally for user ID */}
          <EditableWorkoutPlan
            // Another client or choice starts a new editor, so that typed days can't be saved under it.
            key={[targetUserId, level, workoutType, subCategory, daysPerWeek].join('|')}
            initialPlan={workoutPlans.length > 0 ? workoutPlans : defaultWorkoutPlan}
            level={level}
            workoutType={workoutType as WorkoutType}
            subCategory={subCategory || null}
            daysPerWeek={daysPerWeek as number}
            isReadOnly={!isCoach}
            isReading={isReadingWorkouts}
            onSave={() => {
              queryClient.invalidateQueries({ queryKey: ['workoutPlans'] });
            }}
          />
          </>
        )}
      </>
    );
  }

  const training = (
    <div className="space-y-8">
      <Section title="Training plan">{planBody}</Section>
      <Section title="Notes">
        <div className="grid items-start gap-4 lg:grid-cols-3">
          <div className="min-w-0 space-y-3">
            <TrainingNote userId={targetUserId!} noteType="training" title="Training notes" isCoach={isCoach} />
            {isCoach && viewedUserId && (
              <Button variant="secondary" onClick={() => setIsCopyTrainingNotesDialogOpen(true)}>
                <Copy aria-hidden /> Copy to another client
              </Button>
            )}
          </div>
          {targetUserId ? (
            <div className="min-w-0 lg:col-span-2">
              <CardioStepsInput userId={targetUserId} isCoach={isCoach} />
            </div>
          ) : null}
        </div>
      </Section>
    </div>
  );

  const dialogs = (
    <>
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
    </>
  );

  // With `section` the client page's tab picks the section, so there are no tabs and no page title.
  if (section) return <>{training}{dialogs}</>;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader title="Training and nutrition plans" titleTestId="text-plans-title" />

      <Tabs defaultValue="workout" className="w-full">
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger value="workout" data-testid="tab-workout">
            <Dumbbell className="mr-2 h-4 w-4" aria-hidden />
            Training plan
          </TabsTrigger>
          <TabsTrigger value="meal" data-testid="tab-meal">
            <UtensilsCrossed className="mr-2 h-4 w-4" aria-hidden />
            Nutrition plan
          </TabsTrigger>
        </TabsList>

        <TabsContent value="workout" className="mt-6">
          {training}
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

      {dialogs}
    </div>
  );
}
