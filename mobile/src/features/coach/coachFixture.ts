import { coachView, type CoachCertificate, type CoachProfile, type CoachView } from '../../../../shared/coach-profile';

/** A made-up coach for the tests and the gallery. */
export const COACH_ID = '00000000-0000-4000-8000-000000000002';
export const COACH_NAME = 'Riya Menon';
export const media = (kind: 'photo' | 'small' | 'certificate', n = 1, coachId = COACH_ID) => `${coachId}/${kind}-00000000-0000-4000-8000-${String(n).padStart(12, '0')}.jpg`;

const NOTHING: CoachProfile = {
  coach_id: COACH_ID, title: null, photo: null, photo_small: null, face_x: null, face_y: null, coaching_since: null, clients_coached: null, reply_hours: null, specialties: [],
  about: null, approach: [], achievements: [], languages: [], availability: null, whatsapp: null, with_dawnage_since: null, revision: 1,
};
export const profileRow = (over: Partial<CoachProfile> = {}): CoachProfile => ({ ...NOTHING, ...over });
export const certificateRow = (n: number, over: Partial<CoachCertificate> = {}): CoachCertificate => ({
  id: `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`, coach_id: COACH_ID, name: `Certificate ${n}`, issuer: null, year: null, credential_id: null, picture: null, checked_at: null, revision: 1, ...over,
});

const PHOTO = { photo: media('photo'), photo_small: media('small'), face_x: 0.5, face_y: 0.36 };
export const FULL_PROFILE = profileRow({
  ...PHOTO, title: 'Strength & nutrition coach', coaching_since: 2020, clients_coached: 140, reply_hours: 4, specialties: ['Fat loss', 'Strength', 'Women’s training', 'Running base'],
  about: 'I help busy people get strong without living in the gym. We start with what you already eat and how much time you really have, and change one thing at a time.\n\nMost of my clients train three days a week. Nobody has to give up rice, and nobody has to train before six in the morning.',
  approach: ['One small change every week', 'Food you already cook at home', 'Every set counted, so you see yourself get stronger'],
  achievements: [{ year: 2025, text: 'Dawnage coach of the year' }, { year: 2023, text: 'State powerlifting meet, first in the 63 kg class' }, { year: null, text: 'Ran twelve half marathons' }],
  languages: ['English', 'Hindi', 'Malayalam'], availability: 'Monday to Saturday, 7 am to 8 pm', whatsapp: '+919800000000', with_dawnage_since: '2025-03-01', revision: 3,
});
const CHECKED = '2026-11-12T06:30:00+00:00';
export const CERTIFICATES = [
  certificateRow(1, { name: 'Certified Personal Trainer', issuer: 'Example Council on Exercise', year: 2019, credential_id: 'T-000001', picture: media('certificate', 1), checked_at: CHECKED }),
  certificateRow(2, { name: 'Sports nutrition, level 1', issuer: 'Example Nutrition School', year: 2021, checked_at: CHECKED }),
  certificateRow(3, { name: 'First aid and CPR', year: 2024, picture: media('certificate', 3), checked_at: CHECKED }),
];

/** The eight mixes of the dashboard's preview (scripts/dash-shots/coach-profile.spec.ts), with the headings each has. */
export const MIXES: { mix: string; profile: CoachProfile | null; certificates: CoachCertificate[]; headings: string[]; says: string[] }[] = [
  {
    mix: 'everything', profile: FULL_PROFILE, certificates: CERTIFICATES,
    headings: [COACH_NAME, 'Specialties', 'About', 'How I coach', 'Certifications', 'Achievements', 'Languages', 'Availability'],
    says: ['Strength & nutrition coach', 'Credentials checked by Dawnage', '6 yrs', '140+', '~4 hrs', 'Fat loss', 'One small change every week', 'First aid and CPR', 'English · Hindi · Malayalam', 'Message on WhatsApp', 'Coaching with Dawnage since March 2025'],
  },
  {
    mix: 'about half', certificates: [],
    profile: profileRow({ title: 'Running coach', about: 'From your first 5 km to your first marathon.', specialties: ['Running', 'Mobility'], coaching_since: 2023, reply_hours: 24, achievements: [{ year: 2024, text: 'Ran a marathon' }, { year: null, text: 'Built a running club' }], languages: ['English'] }),
    headings: [COACH_NAME, 'Specialties', 'About', 'Achievements', 'Languages'], says: ['Running coach', '3 yrs', '~1 day', '2024', 'Built a running club'],
  },
  { mix: 'only a photo', profile: profileRow(PHOTO), certificates: [], headings: [COACH_NAME], says: [] },
  { mix: 'only a title', profile: profileRow({ title: 'Strength coach' }), certificates: [], headings: [COACH_NAME], says: ['Strength coach'] },
  { mix: 'one fact', profile: profileRow({ clients_coached: 140 }), certificates: [], headings: [COACH_NAME], says: ['140+ clients coached'] },
  { mix: 'one certificate', profile: null, certificates: [certificateRow(3, { name: 'First aid and CPR', year: 2024 })], headings: [COACH_NAME, 'Certifications'], says: ['First aid and CPR', '2024'] },
  { mix: 'only WhatsApp', profile: profileRow({ whatsapp: '+919800000000' }), certificates: [], headings: [COACH_NAME], says: ['Message on WhatsApp'] },
  { mix: 'only a name', profile: null, certificates: [], headings: [], says: [] },
];

export const viewOf = (profile: CoachProfile | null, certificates: CoachCertificate[] = [], name: string | null = COACH_NAME): CoachView => coachView(name, profile, certificates, '2026-12-28');
export const FULL_VIEW = viewOf(FULL_PROFILE, CERTIFICATES);
