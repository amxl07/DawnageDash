import type { QueryClient } from '@tanstack/react-query';
import { saveAssessment } from '../../../shared/assessment-save';
import { saveProfilePatch } from '../../../shared/profile-save';
import type { Answers } from './questionnaire-data';
import { sameSignIn } from './signed-in';
import { supabase } from './supabase';
import { whileGoing } from './work-going';

/** What changed on the Profile tab. The same answer can be in both `data` and `answers`, as the allergies are. */
export interface ProfileChanges {
  /** The name of the person who is signed in, when they changed their own. */
  ownName?: string;
  fields: Answers;
  data: Answers;
  answers: Answers;
}

const saving = new Map<string, Promise<unknown>>();
/** Resolves once no save for this person is on its way, however it ended. Until then, what is read may be half of it. */
export const profileSettled = (userId: string): Promise<unknown> => saving.get(userId)?.catch(() => {}) ?? Promise.resolve();

/**
 * The database as the person who is signed in now. A save can still have a part to send when they sign out, and that must not go
 * out as nobody, or as whoever signs in next.
 */
async function databaseAsNow(): Promise<Pick<typeof supabase, 'from'>> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return supabase;
  return {
    from: (table: string) => {
      const query = supabase.from(table);
      query.headers.set('Authorization', `Bearer ${session.access_token}`);
      return query;
    },
  } as Pick<typeof supabase, 'from'>;
}

/**
 * Saves someone's personal details, then their assessment. Once started it goes on to the end for this person, also when the page
 * is left: the client header and the meal plan checks read the allergies from the assessment first, so half a save hides a new one.
 * Throws when a part couldn't be saved.
 */
export function saveClientProfile(userId: string, changes: ProfileChanges, queryClient: QueryClient): Promise<void> {
  const stillMe = sameSignIn();
  const mine = whileGoing(async () => {
    const always = () => true;
    try {
      const database = await databaseAsNow();
      // Fail closed before either row is changed if the assessment cannot be read.
      const { error } = await database.from('onboarding_questionnaire').select('id, answers, completed_sections').eq('user_id', userId).order('created_at', { ascending: false }).limit(1);
      if (error) throw error;
      if (changes.ownName !== undefined) {
        // This one always goes to the account that is signed in by now, whoever that is.
        if (!stillMe()) throw new Error('Signed out before the name was saved.');
        const renamed = await supabase.auth.updateUser({ data: { full_name: changes.ownName } });
        if (renamed.error) throw renamed.error;
      }
      await saveProfilePatch(database, userId, changes.fields, changes.data, always);
      await saveAssessment(database, userId, changes.answers, [], always, { create: false, latest: true });
    } finally {
      // Everything that shows these answers. Also after a failure: a part of it may be saved.
      for (const queryKey of [['userProfile'], ['client-header', userId], ['client-header-assessment', userId], ['client-meal-plan', userId], ['coach-clients'], ['shell-clients'], ['admin-all-clients']]) {
        void queryClient.invalidateQueries({ queryKey });
      }
    }
  });
  saving.set(userId, mine);
  const over = () => { if (saving.get(userId) === mine) saving.delete(userId); };
  mine.then(over, over);
  return mine;
}
