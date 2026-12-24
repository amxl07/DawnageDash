import { userRole } from "@/lib/utils";
import { useQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { pickTemplate } from '@/lib/workout-templates';
import { whileGoing } from "@/lib/work-going";
import { useAuth } from "@/contexts/AuthContext";
import type { Level } from "@/lib/workout-constants";
import { saveTemplate, type MealTemplateItem, type TemplateToSave, type Values } from "@/lib/meal-template-save";
import { templateFromRow, templateStore } from "@/lib/meal-template-store";

export type { MealTemplateItem };

// ============================================================================
// Types
// ============================================================================

export interface WorkoutHierarchyKey {
  level: Level;
  workoutType: string;
  subCategory: string | null;
  daysPerWeek: number;
  coachId: string | null;
  templateName: string;
}

export interface WorkoutTemplateGroup {
  level: string;
  workoutType: string;
  subCategory: string | null;
  daysPerWeek: number;
  templateName: string;
  coachId: string | null;
  dayCount: number;
}

export interface Exercise {
  id: string;
  name: string;
  sets: string;
  reps: string;
  videoLink?: string;
  notes?: string;
}

export interface DayPlan {
  id: string;
  dayNumber: number;
  focus: string;
  exercises: Exercise[];
}

// ============================================================================
// Permission Hook
// ============================================================================

export function useTemplatePermissions() {
  const { user } = useAuth();
  const role = userRole(user);

  const { data: userProfile, isLoading, isError, refetch } = useQuery({
    queryKey: ['templatePermissions', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('users')
        .select('can_edit_global_templates')
        .eq('id', user!.id)
        .single();
      if (error) throw error;   // no answer is not a "no": see isUnknown
      return data;
    },
    enabled: !!user?.id,
  });

  return {
    isAdmin: role === 'admin',
    isCoach: role === 'coach',
    canEditGlobal: role === 'admin' || userProfile?.can_edit_global_templates === true,
    canCreateOwn: role === 'coach' || role === 'admin',
    /** Until this is false, `canEditGlobal` may still turn true. */
    isLoading,
    /** It couldn't be read, so `canEditGlobal` is false without anyone having said so. */
    isUnknown: isError && !userProfile && role !== 'admin',
    refetch,
  };
}

// ============================================================================
// Normalization Helpers
// ============================================================================

/** Normalize template name: trim whitespace, convert empty string to null */
function normalizeTemplateName(name: string | null | undefined): string | null {
  const trimmed = typeof name === 'string' ? name.trim() : null;
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

/** Normalize sub-category: trim whitespace, convert empty string to null */
function normalizeSubCategory(sub: string | null | undefined): string | null {
  const trimmed = typeof sub === 'string' ? sub.trim() : null;
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

// ============================================================================
// Query Filter Helpers
// ============================================================================

function addTemplateNameFilter<T extends { eq: (col: string, val: string) => T; is: (col: string, val: null) => T }>(
  query: T,
  templateName: string | null | undefined,
): T {
  const normalized = normalizeTemplateName(templateName);
  if (normalized !== null) {
    return query.eq('template_name', normalized);
  }
  return query.is('template_name', null);
}

function addSubCategoryFilter<T extends { eq: (col: string, val: string) => T; is: (col: string, val: null) => T }>(
  query: T,
  subCategory: string | null | undefined,
): T {
  const normalized = normalizeSubCategory(subCategory);
  if (normalized !== null) {
    return query.eq('sub_category', normalized);
  }
  return query.is('sub_category', null);
}

// ============================================================================
// Workout Template Hooks
// ============================================================================

export function useWorkoutTemplateList(scope: 'global' | 'mine', coachId?: string) {
  const { user } = useAuth();
  const effectiveCoachId = coachId || user?.id;

  return useQuery<WorkoutTemplateGroup[]>({
    queryKey: ['workoutTemplateList', scope, effectiveCoachId],
    queryFn: async () => {
      let query = supabase
        .from('workout_templates')
        .select('level, workout_type, sub_category, days_per_week, template_name, coach_id');

      if (scope === 'global') {
        query = query.is('coach_id', null);
      } else {
        query = query.eq('coach_id', effectiveCoachId!);
      }

      const { data, error } = await query.order('level').order('workout_type').order('days_per_week');
      if (error) throw error;

      // Group by unique hierarchy key (including template_name)
      const groups = new Map<string, WorkoutTemplateGroup>();
      for (const row of data || []) {
        const normSub = normalizeSubCategory(row.sub_category);
        const normName = normalizeTemplateName(row.template_name);
        const key = `${row.level}|${row.workout_type}|${normSub || ''}|${row.days_per_week}|${row.coach_id || ''}|${normName || ''}`;
        if (!groups.has(key)) {
          groups.set(key, {
            level: row.level,
            workoutType: row.workout_type,
            subCategory: normSub,
            daysPerWeek: row.days_per_week,
            templateName: normName || '',
            coachId: row.coach_id,
            dayCount: 0,
          });
        }
        groups.get(key)!.dayCount++;
      }

      return Array.from(groups.values());
    },
    enabled: scope === 'global' || !!effectiveCoachId,
  });
}

export function useWorkoutTemplateDetail(key: WorkoutHierarchyKey | null) {
  return useQuery<DayPlan[]>({
    queryKey: ['workoutTemplateDetail', key],
    queryFn: async () => {
      if (!key) return [];

      let query = supabase
        .from('workout_templates')
        .select('*')
        .eq('level', key.level)
        .eq('workout_type', key.workoutType)
        .eq('days_per_week', key.daysPerWeek);

      query = addSubCategoryFilter(query, key.subCategory);

      if (key.coachId) {
        query = query.eq('coach_id', key.coachId);
      } else {
        query = query.is('coach_id', null);
      }

      query = addTemplateNameFilter(query, key.templateName);

      const { data, error } = await query.order('day_number', { ascending: true });
      if (error) throw error;

      // One row per day, as the Training tab picks them.
      return pickTemplate<any>(data || []).days
        .map(plan => {
          const exercises = plan.exercises ? JSON.parse(plan.exercises) : [];
          return {
            id: plan.id,
            dayNumber: plan.day_number,
            focus: plan.focus || '',
            exercises: exercises.map((ex: any, idx: number) => ({
              ...ex,
              id: ex.id || `tpl-ex-${plan.id}-${idx}`,
            })),
          };
        });
    },
    enabled: !!key,
  });
}

/** After a change to a template. The Training tab keeps the days a template offers under 'workoutPlans'. */
function refreshTemplates(queryClient: QueryClient) {
  queryClient.invalidateQueries({ queryKey: ['workoutTemplateList'] });
  queryClient.invalidateQueries({ queryKey: ['workoutTemplateDetail'] });
  queryClient.invalidateQueries({ queryKey: ['workoutPlans'] });
}

export function useSaveWorkoutTemplate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ key, days }: { key: WorkoutHierarchyKey; days: DayPlan[] }) => {
      // Delete existing rows for this hierarchy + coach_id + template_name
      let deleteQuery = supabase
        .from('workout_templates')
        .delete()
        .eq('level', key.level)
        .eq('workout_type', key.workoutType)
        .eq('days_per_week', key.daysPerWeek);

      deleteQuery = addSubCategoryFilter(deleteQuery, key.subCategory);

      if (key.coachId) {
        deleteQuery = deleteQuery.eq('coach_id', key.coachId);
      } else {
        deleteQuery = deleteQuery.is('coach_id', null);
      }

      deleteQuery = addTemplateNameFilter(deleteQuery, key.templateName);

      const { error: delError } = await deleteQuery;
      if (delError) throw delError;

      // Insert new rows
      const rows = days.map(day => ({
        coach_id: key.coachId || null,
        template_name: normalizeTemplateName(key.templateName),
        level: key.level,
        workout_type: key.workoutType,
        sub_category: normalizeSubCategory(key.subCategory),
        days_per_week: key.daysPerWeek,
        day_number: day.dayNumber,
        focus: day.focus,
        exercises: JSON.stringify(day.exercises.map(({ id, ...rest }) => rest)),
      }));

      const { error: insError } = await supabase.from('workout_templates').insert(rows);
      if (insError) throw insError;
    },
    onSuccess: () => refreshTemplates(queryClient),
  });
}

export function useDeleteWorkoutTemplate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (key: WorkoutHierarchyKey) => {
      let query = supabase
        .from('workout_templates')
        .delete()
        .eq('level', key.level)
        .eq('workout_type', key.workoutType)
        .eq('days_per_week', key.daysPerWeek);

      query = addSubCategoryFilter(query, key.subCategory);

      if (key.coachId) {
        query = query.eq('coach_id', key.coachId);
      } else {
        query = query.is('coach_id', null);
      }

      query = addTemplateNameFilter(query, key.templateName);

      const { error } = await query;
      if (error) throw error;
    },
    onSuccess: () => refreshTemplates(queryClient),
  });
}

// ============================================================================
// Meal Template Hooks
// ============================================================================

export function useMealTemplateList(scope: 'global' | 'mine', coachId?: string) {
  const { user } = useAuth();
  const effectiveCoachId = coachId || user?.id;

  return useQuery<MealTemplateItem[]>({
    queryKey: ['mealTemplateList', scope, effectiveCoachId],
    queryFn: async () => {
      let query = supabase
        .from('meal_templates')
        .select('*');

      if (scope === 'global') {
        query = query.is('coach_id', null);
      } else {
        query = query.eq('coach_id', effectiveCoachId!);
      }

      const { data, error } = await query.order('calories_target').order('diet_type');
      if (error) throw error;

      return (data || []).map(templateFromRow);
    },
    enabled: scope === 'global' || !!effectiveCoachId,
    staleTime: 0,   // other coaches change the shared ones; the last list shows while it is read again
  });
}

/** One template as it is now, read when it is opened: what is saved is compared with this. null when it doesn't exist (any more). */
export function useMealTemplate(id: string) {
  return useQuery({
    queryKey: ['mealTemplate', id],
    queryFn: () => templateStore.read(id),
    staleTime: 0,
    gcTime: 0,
  });
}

/**
 * Saves a template in the item format (version 2), over the row it was opened from or as a new one. A refusal (the calories and diet
 * type are taken, someone else changed it) is an answer, not an error: see saveTemplate.
 */
export function useSaveMealTemplate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ template, opened, tried }: { template: TemplateToSave; opened: MealTemplateItem | null; tried?: Values[] }) =>
      whileGoing(() => saveTemplate(templateStore, template, opened, tried)),   // it reads again after the save, and may take it back
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: ['mealTemplateList'] }); },
  });
}

export function useDeleteMealTemplate() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      if (await templateStore.remove(id)) return;
      // Nothing was removed: someone else was first, or it isn't this coach's to remove.
      if (await templateStore.read(id)) throw new Error("You don't have permission to delete this template.");
    },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: ['mealTemplateList'] }); },
  });
}

// ============================================================================
// Push to Global
// ============================================================================

export function usePushWorkoutToGlobal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (key: WorkoutHierarchyKey) => {
      if (!key.coachId) throw new Error('Can only push coach templates to global');

      let query = supabase
        .from('workout_templates')
        .select('*')
        .eq('level', key.level)
        .eq('workout_type', key.workoutType)
        .eq('days_per_week', key.daysPerWeek)
        .eq('coach_id', key.coachId);

      query = addSubCategoryFilter(query, key.subCategory);

      query = addTemplateNameFilter(query, key.templateName);

      const { data, error: fetchError } = await query;
      if (fetchError) throw fetchError;
      if (!data || data.length === 0) throw new Error('No template data found');

      const globalRows = data.map(({ id, coach_id, created_at, updated_at, ...rest }) => ({
        ...rest,
        coach_id: null,
      }));

      // Delete existing global template for same hierarchy + name first
      let delQuery = supabase
        .from('workout_templates')
        .delete()
        .eq('level', key.level)
        .eq('workout_type', key.workoutType)
        .eq('days_per_week', key.daysPerWeek)
        .is('coach_id', null);

      delQuery = addSubCategoryFilter(delQuery, key.subCategory);

      delQuery = addTemplateNameFilter(delQuery, key.templateName);

      const { error: delError } = await delQuery;
      if (delError) throw delError;

      const { error: insError } = await supabase.from('workout_templates').insert(globalRows);
      if (insError) throw insError;
    },
    onSuccess: () => refreshTemplates(queryClient),
  });
}

// ============================================================================
// Clone Global Template to My Templates
// ============================================================================

export function useCloneWorkoutToMine() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ sourceKey, newName, targetCoachId }: {
      sourceKey: WorkoutHierarchyKey;
      newName: string;
      targetCoachId: string;
    }) => {
      // Fetch the source (global) template rows
      let query = supabase
        .from('workout_templates')
        .select('*')
        .eq('level', sourceKey.level)
        .eq('workout_type', sourceKey.workoutType)
        .eq('days_per_week', sourceKey.daysPerWeek);

      query = addSubCategoryFilter(query, sourceKey.subCategory);

      if (sourceKey.coachId) {
        query = query.eq('coach_id', sourceKey.coachId);
      } else {
        query = query.is('coach_id', null);
      }

      query = addTemplateNameFilter(query, sourceKey.templateName);

      const { data, error: fetchError } = await query;
      if (fetchError) throw fetchError;
      if (!data || data.length === 0) throw new Error('No template data found to clone');

      // Rows added under a name that is taken would double that template.
      let taken = supabase
        .from('workout_templates')
        .select('id')
        .eq('coach_id', targetCoachId)
        .eq('level', sourceKey.level)
        .eq('workout_type', sourceKey.workoutType)
        .eq('days_per_week', sourceKey.daysPerWeek);
      taken = addTemplateNameFilter(addSubCategoryFilter(taken, sourceKey.subCategory), newName);
      const { data: there, error: takenError } = await taken.limit(1);
      if (takenError) throw takenError;
      if (there?.length) throw new Error(`You already have a template called “${newName}” for this choice. Choose another name.`);

      // Insert as personal template with new name
      const clonedRows = data.map(({ id, coach_id, created_at, updated_at, template_name, ...rest }) => ({
        ...rest,
        coach_id: targetCoachId,
        template_name: newName,
      }));

      const { error: insError } = await supabase.from('workout_templates').insert(clonedRows);
      if (insError) throw insError;

      return {
        level: sourceKey.level,
        workoutType: sourceKey.workoutType,
        subCategory: sourceKey.subCategory,
        daysPerWeek: sourceKey.daysPerWeek,
        coachId: targetCoachId,
        templateName: newName,
      } as WorkoutHierarchyKey;
    },
    onSuccess: () => refreshTemplates(queryClient),
  });
}

// ============================================================================
// Distinct Values for Dynamic Dropdowns
// ============================================================================

export function useDistinctWorkoutTypes(level: string, scope: 'global' | 'mine', coachId?: string) {
  return useQuery<string[]>({
    queryKey: ['distinctWorkoutTypes', level, scope, coachId],
    queryFn: async () => {
      let query = supabase
        .from('workout_templates')
        .select('workout_type')
        .eq('level', level);

      if (scope === 'global') {
        query = query.is('coach_id', null);
      } else if (coachId) {
        // For personal scope, include both personal and global types
        query = query.or(`coach_id.eq.${coachId},coach_id.is.null`);
      }

      const { data, error } = await query;
      if (error) throw error;

      const unique = new Set((data || []).map(r => r.workout_type));
      return Array.from(unique).sort();
    },
    enabled: !!level,
  });
}

export function useDistinctSubCategories(level: string, workoutType: string, scope: 'global' | 'mine', coachId?: string) {
  return useQuery<string[]>({
    queryKey: ['distinctSubCategories', level, workoutType, scope, coachId],
    queryFn: async () => {
      let query = supabase
        .from('workout_templates')
        .select('sub_category')
        .eq('level', level)
        .eq('workout_type', workoutType)
        .not('sub_category', 'is', null);

      if (scope === 'global') {
        query = query.is('coach_id', null);
      } else if (coachId) {
        query = query.or(`coach_id.eq.${coachId},coach_id.is.null`);
      }

      const { data, error } = await query;
      if (error) throw error;

      const unique = new Set((data || []).map(r => r.sub_category).filter(Boolean));
      return Array.from(unique).sort() as string[];
    },
    enabled: !!level && !!workoutType,
  });
}

// ============================================================================
// Assign Template to Clients
// ============================================================================

export function useAssignWorkoutToClients() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ key, days, clientIds }: {
      key: WorkoutHierarchyKey;
      days: DayPlan[];
      clientIds: string[];
    }) => {
      // The plan a client has is deleted first, so an empty template would leave them with nothing.
      if (!days.some(day => day.exercises.length > 0 || day.focus.trim())) {
        throw new Error("This template is empty, so it wasn't assigned. Your clients keep the plans they have.");
      }

      for (const clientId of clientIds) {
        // Delete ALL existing workout_plans for this client (replace entire plan)
        const { error: delError } = await supabase
          .from('workout_plans')
          .delete()
          .eq('user_id', clientId);
        if (delError) throw delError;

        // Insert template days as workout_plans
        const rows = days.map(day => ({
          user_id: clientId,
          level: key.level,
          workout_type: key.workoutType,
          sub_category: normalizeSubCategory(key.subCategory),
          days_per_week: key.daysPerWeek,
          day_number: day.dayNumber,
          focus: day.focus,
          exercises: JSON.stringify(day.exercises.map(({ id, ...rest }) => rest)),
        }));

        const { error: insError } = await supabase.from('workout_plans').insert(rows);
        if (insError) throw insError;

        // Update user's active_workout_plan metadata
        const { error: updError } = await supabase
          .from('users')
          .update({
            active_workout_plan: JSON.stringify({
              level: key.level,
              workoutType: key.workoutType,
              subCategory: key.subCategory,
              daysPerWeek: key.daysPerWeek,
            }),
          })
          .eq('id', clientId);
        if (updError) throw updError;
      }
    },
    onSuccess: () => {
      // Invalidate all queries that Plans.tsx and client pages use
      queryClient.invalidateQueries({ queryKey: ['workoutPlans'] });
      queryClient.invalidateQueries({ queryKey: ['userProfile'] });
      queryClient.invalidateQueries({ queryKey: ['coachClients'] });
    },
  });
}
