import { addMonths, format } from 'date-fns';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { CountryPicker } from '@/components/auth/CountryPicker';
import { TimezonePicker } from '@/components/onboarding/TimezonePicker';
import { DesignScreen } from '@/design';
import { useAssessmentProgress } from '@/features/assessment/useAssessmentProgress';
import { AssessmentV2 } from '@/features/assessment/v2/AssessmentV2';
import type { ProfileForm } from '@/features/profile/profileSaveRecovery';
import { parseLocalDate } from '@/lib/dates';
import { useProfileEditor } from '../useProfileEditor';
import { ProfileEditSheet, ProfileLoadError, ProfileLoading, ProfileView, SignOutSheet, type ProfileRow } from './ProfileView';

type TextField = Exclude<keyof ProfileForm, 'country' | 'timezone'>;
const FIELDS: Record<TextField, { label: string; multiline?: boolean; keyboardType?: 'phone-pad' }> = {
  name: { label: 'Full name' },
  phone: { label: 'Phone', keyboardType: 'phone-pad' },
  goal: { label: 'Goal', multiline: true },
  workoutDays: { label: 'Workout days per week' },
  injuries: { label: 'Injuries', multiline: true },
  medicalCondition: { label: 'Medical conditions' },
  allergies: { label: 'Food allergies' },
};
const day = (date: Date) => format(date, 'd MMM yyyy');

/** Profile in the new design over `useProfileEditor`; `?assessment=1` opens the assessment (Phase 5c Rulings 9–12). */
export function ProfileV2() {
  const params = useLocalSearchParams<{ assessment?: string }>();
  // 'route': opened straight from a link, so Back leaves; 'profile': opened from the row, so Back returns here.
  const [assessment, setAssessment] = useState<null | 'route' | 'profile'>(params.assessment === '1' ? 'route' : null);
  const p = useProfileEditor({ guardActive: assessment === null });
  const progress = useAssessmentProgress();
  const [editing, setEditing] = useState<TextField | null>(null);
  const [draft, setDraft] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [countryOpen, setCountryOpen] = useState(false);
  const [tzOpen, setTzOpen] = useState(false);
  const [signOut, setSignOut] = useState(false);

  // The sheet closes once v1's pipeline has confirmed the save (no error, no pending recovery entry).
  useEffect(() => {
    if (!submitted || p.saving) return;
    setSubmitted(false);
    if (!p.saveError && !p.recovery) setEditing(null);
  }, [submitted, p.saving, p.saveError, p.recovery]);

  const commit = (field: keyof ProfileForm, value: string) => { p.set(field, value); setSubmitted(true); void p.save(); };

  if (assessment) {
    return (
      <AssessmentV2 onBack={() => {
        if (assessment === 'route') { p.leave(); return; }
        if (!p.hasRecovery() && !p.dirty) p.reload();
        setAssessment(null);
      }} />
    );
  }
  if (p.status === 'loading') return <DesignScreen><ProfileLoading onBack={p.leave} /></DesignScreen>;
  if (p.status === 'error') return <DesignScreen><ProfileLoadError onRetry={p.retryLoad} onBack={p.leave} /></DesignScreen>;

  const edit = (field: TextField) => () => { setDraft(p.form[field]); setEditing(field); };
  const row = (field: TextField): ProfileRow => ({ key: field, label: FIELDS[field].label, value: p.form[field], onPress: edit(field) });
  const start = p.profile?.package_start_date ? parseLocalDate(p.profile.package_start_date) : null;
  const end = start && p.profile?.package_duration ? addMonths(start, p.profile.package_duration) : null;
  const notice = !editing && (p.saveError || p.recovery)
    ? { text: p.saveError ?? 'Your last save isn’t confirmed yet.', action: { label: p.pendingAssessmentSync ? 'Retry assessment sync' : 'Retry save', onPress: () => void p.save() } }
    : null;

  return (
    <DesignScreen testID="profile-v2">
      <ProfileView
        basics={[
          row('name'),
          { key: 'email', label: 'Email', value: p.email, hint: 'Can’t be changed here' },
          row('phone'),
          { key: 'country', label: 'Country', value: p.form.country, onPress: () => setCountryOpen(true) },
          { key: 'timezone', label: 'Timezone', value: p.form.timezone, onPress: () => setTzOpen(true) },
        ]}
        assessment={[row('goal'), row('workoutDays'), row('injuries'), row('medicalCondition'), row('allergies')]}
        program={start ? { start: day(start), end: end ? day(end) : null } : null}
        assessmentProgress={progress.data ? `${progress.data.completed} of ${progress.data.total} sections completed` : null}
        notice={notice}
        disabled={!p.editable}
        onAssessment={() => p.requestExit(() => setAssessment('profile'))}
        onSignOut={() => p.requestExit(() => setSignOut(true))}
        onBack={p.leave}
      />
      <ProfileEditSheet field={editing ? FIELDS[editing].label : null} value={draft} multiline={editing ? FIELDS[editing].multiline : false}
        keyboardType={editing ? FIELDS[editing].keyboardType : undefined} error={editing ? p.saveError : null} saving={p.saving}
        onChange={setDraft} onSave={() => editing && commit(editing, draft)} onClose={() => setEditing(null)} />
      <SignOutSheet visible={signOut} onClose={() => setSignOut(false)} onConfirm={() => { setSignOut(false); p.signOutNow(); }} />
      <CountryPicker visible={countryOpen} onClose={() => setCountryOpen(false)} selected={null} onSelect={(c) => commit('country', c.country)} />
      <TimezonePicker visible={tzOpen} onClose={() => setTzOpen(false)} selected={p.form.timezone} onSelect={(zone) => commit('timezone', zone)} />
    </DesignScreen>
  );
}
