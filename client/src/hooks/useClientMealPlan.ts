import { useQuery } from '@tanstack/react-query';
import { format, subDays } from 'date-fns';
import { digestionNote } from '@/lib/client-facts';
import { supabase } from '@/lib/supabase';
import { fromRows, parsePointer, type MealPlanRow, type MealPointer } from '@/lib/nutrition/plan-io';
import type { MealPlanDraft } from '@/lib/nutrition/types';

export interface ClientMealProfile {
  allergies: string | null;
  /** True when the allergy answer could not be read (the read failed or the answers were malformed): show "Couldn't read allergies", not "none". */
  allergiesUnknown: boolean;
  usualMeals: string | null;
  eatingChallenges: string | null;
  /** Digestion symptoms from the assessment (v2_digestion, q82–q87), null when there are none. */
  digestion: string | null;
  goal: string | null;
  /** Latest morning weight from the daily check-ins, in kg. */
  weightKg: number | null;
  /** Mean daily nutrition score over the last 7 days (1 decimal), null when there are none. */
  nutritionAvg7d: number | null;
}

export interface ClientMealPlan {
  draft: MealPlanDraft | null;
  /** The client's active plan pointer (users.active_meal_plan), null when unset or unreadable. */
  pointer: MealPointer | null;
  profile: ClientMealProfile;
  publishedAt: string | null;
  publishedBy: string | null;
}

const text = (v: unknown): string | null => {
  const s = Array.isArray(v) ? v.filter((x) => typeof x === 'string').join(', ') : typeof v === 'string' || typeof v === 'number' ? String(v) : '';
  return s.trim() ? s.trim() : null;
};

/** null when the answers are present but unreadable. A missing row or empty answers read as {}. */
function answersOf(raw: unknown): Record<string, unknown> | null {
  if (raw === null || raw === undefined) return {};
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch { return null; }
}

/** A client's published plan, as the phone shows it: their own rows for their active plan pointer. draft is null when they have none. */
export async function fetchPublishedPlan(clientId: string) {
  const [user, plans] = await Promise.all([
    supabase.from('users').select('id, active_meal_plan, profile_data').eq('id', clientId).maybeSingle(),
    supabase.from('meal_plans').select('*').eq('user_id', clientId),
  ]);
  if (user.error) throw user.error;
  if (plans.error) throw plans.error;
  const row = user.data as { active_meal_plan?: unknown; profile_data?: Record<string, unknown> | null } | null;
  const rows = (plans.data ?? []) as MealPlanRow[];
  const pointer = parsePointer(row?.active_meal_plan);
  return {
    pointer,
    draft: pointer ? fromRows(rows, pointer) : null,
    publishedAt: rows.reduce<string | null>((latest, r) => (r.updated_at && (!latest || r.updated_at > latest) ? r.updated_at : latest), null),
    profileData: row?.profile_data ?? {},
  };
}

/**
 * Everything the meal plan builder needs about one client, in one query (key ['client-meal-plan', clientId]):
 * - draft: the plan the phone shows, built from the client's meal_plans rows and users.active_meal_plan (plan-io fromRows);
 *   the rows query has no ORDER BY, like the phone's (mobile/src/hooks/usePlans.ts), so both pick the same row on repeats.
 * - profile.allergies / usualMeals / eatingChallenges / goal: onboarding_questionnaire.answers q64 / v2_usual_meals /
 *   v2_eating_challenges / q14, falling back to users.profile_data.allergies / .goal (as the client header does).
 * - profile.weightKg: latest non-null daily_check_ins.morning_weight; profile.nutritionAvg7d: mean daily_check_ins.nutrition_score, last 7 days.
 * - publishedAt: latest meal_plans.updated_at over all the client's rows.
 * - publishedBy: always null (nothing records who published); kept so the UI can show "Published {date}".
 * - pointer: the parsed users.active_meal_plan (null when unset), so the builder can say the client sees the shared template when there are no rows.
 * - profile.allergiesUnknown: the questionnaire read failed or its answers were malformed (no answers at all is not unknown).
 * The questionnaire row is the latest by created_at (the table has no unique user key). Check-in reads fail soft to null; the plan reads throw.
 */
export function useClientMealPlan(clientId: string) {
  const query = useQuery({
    queryKey: ['client-meal-plan', clientId],
    enabled: !!clientId,
    staleTime: 0,
    queryFn: async (): Promise<ClientMealPlan> => {
      const since = format(subDays(new Date(), 6), 'yyyy-MM-dd');
      const [{ draft, pointer, publishedAt, profileData: pd }, questionnaire, scores, weight] = await Promise.all([
        fetchPublishedPlan(clientId),
        supabase.from('onboarding_questionnaire').select('answers').eq('user_id', clientId).order('created_at', { ascending: false }).limit(1),   // no unique key on user_id: take the latest row
        supabase.from('daily_check_ins').select('nutrition_score').eq('user_id', clientId).gte('date', since).not('nutrition_score', 'is', null),
        supabase.from('daily_check_ins').select('morning_weight').eq('user_id', clientId).not('morning_weight', 'is', null).order('date', { ascending: false }).limit(1),
      ]);
      const answers = questionnaire.error ? null : answersOf((questionnaire.data?.[0] as { answers?: unknown } | undefined)?.answers);
      const a = answers ?? {};
      const nums = (scores.error ? [] : (scores.data ?? [])).map((s) => Number((s as { nutrition_score: unknown }).nutrition_score)).filter(Number.isFinite);
      const w = weight.error ? null : Number((weight.data?.[0] as { morning_weight?: unknown } | undefined)?.morning_weight);

      return {
        draft,
        pointer,
        publishedAt,
        publishedBy: null,
        profile: {
          allergies: text(a.q64) ?? text(pd.allergies),
          allergiesUnknown: answers === null,
          usualMeals: text(a.v2_usual_meals),
          eatingChallenges: text(a.v2_eating_challenges),
          digestion: digestionNote(a),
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
    pointer: d?.pointer ?? null,
    profile: d?.profile ?? { allergies: null, allergiesUnknown: false, usualMeals: null, eatingChallenges: null, digestion: null, goal: null, weightKg: null, nutritionAvg7d: null },
    publishedAt: d?.publishedAt ?? null,
    publishedBy: d?.publishedBy ?? null,
    isLoading: query.isLoading,
    /** True once the client has been read at least once; a later failed refresh keeps the last data. */
    isLoaded: d !== undefined,
    error: query.error,
    refetch: query.refetch,
  };
}
