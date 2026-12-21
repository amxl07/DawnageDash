import { useQuery } from '@tanstack/react-query';
import { format, subDays } from 'date-fns';
import { supabase } from '@/lib/supabase';
import { fromRows, parsePointer, type MealPlanRow } from '@/lib/nutrition/plan-io';
import type { MealPlanDraft } from '@/lib/nutrition/types';

export interface ClientMealProfile {
  allergies: string | null;
  usualMeals: string | null;
  eatingChallenges: string | null;
  goal: string | null;
  /** Latest morning weight from the daily check-ins, in kg. */
  weightKg: number | null;
  /** Mean daily nutrition score over the last 7 days (1 decimal), null when there are none. */
  nutritionAvg7d: number | null;
}

export interface ClientMealPlan {
  draft: MealPlanDraft | null;
  profile: ClientMealProfile;
  publishedAt: string | null;
  publishedBy: string | null;
}

const text = (v: unknown): string | null => {
  const s = Array.isArray(v) ? v.filter((x) => typeof x === 'string').join(', ') : typeof v === 'string' || typeof v === 'number' ? String(v) : '';
  return s.trim() ? s.trim() : null;
};

function answersOf(raw: unknown): Record<string, unknown> {
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch { return {}; }
}

/**
 * Everything the meal plan builder needs about one client, in one query (key ['client-meal-plan', clientId]):
 * - draft: the plan the phone shows, built from the client's meal_plans rows and users.active_meal_plan (plan-io fromRows);
 *   the rows query has no ORDER BY, like the phone's (mobile/src/hooks/usePlans.ts), so both pick the same row on repeats.
 * - profile.allergies / usualMeals / eatingChallenges / goal: onboarding_questionnaire.answers q64 / v2_usual_meals /
 *   v2_eating_challenges / q14, falling back to users.profile_data.allergies / .goal (as the client header does).
 * - profile.weightKg: latest non-null daily_check_ins.morning_weight; profile.nutritionAvg7d: mean daily_check_ins.nutrition_score, last 7 days.
 * - publishedAt: latest meal_plans.updated_at over all the client's rows.
 * - publishedBy: the client's coach's name (users.full_name via users.coach_id) when readable, else null.
 *   It is the coach assigned now, not a record of who published.
 * The secondary reads (answers, check-ins, coach name) fail soft to null; the plan reads throw.
 */
export function useClientMealPlan(clientId: string) {
  const query = useQuery({
    queryKey: ['client-meal-plan', clientId],
    enabled: !!clientId,
    staleTime: 0,
    queryFn: async (): Promise<ClientMealPlan> => {
      const since = format(subDays(new Date(), 6), 'yyyy-MM-dd');
      const [user, plans, questionnaire, scores, weight] = await Promise.all([
        supabase.from('users').select('id, active_meal_plan, coach_id, profile_data').eq('id', clientId).maybeSingle(),
        supabase.from('meal_plans').select('*').eq('user_id', clientId),
        supabase.from('onboarding_questionnaire').select('answers').eq('user_id', clientId).maybeSingle(),
        supabase.from('daily_check_ins').select('nutrition_score').eq('user_id', clientId).gte('date', since).not('nutrition_score', 'is', null),
        supabase.from('daily_check_ins').select('morning_weight').eq('user_id', clientId).not('morning_weight', 'is', null).order('date', { ascending: false }).limit(1),
      ]);
      if (user.error) throw user.error;
      if (plans.error) throw plans.error;
      const row = user.data as { active_meal_plan?: unknown; coach_id?: string | null; profile_data?: Record<string, unknown> | null } | null;
      const rows = (plans.data ?? []) as MealPlanRow[];

      const pointer = parsePointer(row?.active_meal_plan);
      const draft = pointer ? fromRows(rows, pointer) : null;
      const publishedAt = rows.reduce<string | null>((latest, r) => (r.updated_at && (!latest || r.updated_at > latest) ? r.updated_at : latest), null);

      const a = questionnaire.error ? {} : answersOf((questionnaire.data as { answers?: unknown } | null)?.answers);
      const pd = row?.profile_data ?? {};
      const nums = (scores.error ? [] : (scores.data ?? [])).map((s) => Number((s as { nutrition_score: unknown }).nutrition_score)).filter(Number.isFinite);
      const w = weight.error ? null : Number((weight.data?.[0] as { morning_weight?: unknown } | undefined)?.morning_weight);

      let publishedBy: string | null = null;
      if (publishedAt && row?.coach_id) {
        const coach = await supabase.from('users').select('full_name').eq('id', row.coach_id).maybeSingle();
        if (!coach.error) publishedBy = text((coach.data as { full_name?: unknown } | null)?.full_name);
      }

      return {
        draft,
        publishedAt,
        publishedBy,
        profile: {
          allergies: text(a.q64) ?? text(pd.allergies),
          usualMeals: text(a.v2_usual_meals),
          eatingChallenges: text(a.v2_eating_challenges),
          goal: text(a.q14) ?? text(pd.goal),
          weightKg: w !== null && Number.isFinite(w) ? w : null,
          nutritionAvg7d: nums.length ? Math.round((nums.reduce((s, x) => s + x, 0) / nums.length) * 10) / 10 : null,
        },
      };
    },
  });

  const d = query.data;
  return {
    draft: d?.draft ?? null,
    profile: d?.profile ?? { allergies: null, usualMeals: null, eatingChallenges: null, goal: null, weightKg: null, nutritionAvg7d: null },
    publishedAt: d?.publishedAt ?? null,
    publishedBy: d?.publishedBy ?? null,
    isLoading: query.isLoading,
    error: query.error,
  };
}
