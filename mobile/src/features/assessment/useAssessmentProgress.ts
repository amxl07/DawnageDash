import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@/contexts/AuthContext';
import { parseAnswers, questionnaireSections, validCompletedSections } from '@/lib/questionnaire-data';
import { supabase } from '@/lib/supabase';

/** Valid completed assessment sections, for Home and Profile (one cache entry, refreshed by every section save). */
export function useAssessmentProgress() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['homeAssessment', user?.id], enabled: Boolean(user?.id),
    queryFn: async () => {
      const { data, error } = await supabase.from('onboarding_questionnaire').select('answers, completed_sections').eq('user_id', user!.id).maybeSingle();
      if (error) throw error;
      const completed: unknown = data?.completed_sections ? JSON.parse(data.completed_sections) : [];
      if (!Array.isArray(completed)) throw new Error('Assessment progress is unavailable');
      const ids = new Set(questionnaireSections.map((entry) => entry.id));
      return { completed: validCompletedSections(parseAnswers(data?.answers), completed.filter((id): id is string => typeof id === 'string'), questionnaireSections).length, total: ids.size };
    },
  });
}
