import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { useCoachMedia } from '@/features/coach/useCoachMedia';
import type { PhotoUrl } from '@/features/photos/signPhotos';
import { localDateString } from '@/lib/dates';
import { supabase } from '@/lib/supabase';
import { coachView, type Achievement, type CoachCertificate, type CoachProfile, type CoachView } from '../../../shared/coach-profile';
import { useCoach } from './useCoach';

type Row = Record<string, unknown>;
export type CoachRows = { profile: CoachProfile | null; certificates: CoachCertificate[] };

// Named one by one: who saved a profile or checked a certificate isn't for clients.
const PROFILE_COLUMNS = 'coach_id, title, photo, photo_small, face_x, face_y, coaching_since, clients_coached, reply_hours, specialties, about, approach, achievements, languages, availability, whatsapp, with_dawnage_since, revision';
const CERTIFICATE_COLUMNS = 'id, coach_id, name, issuer, year, credential_id, picture, checked_at, revision';

const text = (value: unknown) => (typeof value === 'string' ? value : null);
const number = (value: unknown) => { const read = value === null || value === '' ? NaN : Number(value); return Number.isFinite(read) ? read : null; };
const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const texts = (value: unknown) => list(value).filter((one): one is string => typeof one === 'string');
const date = (value: unknown) => { const read = text(value); return read && /^\d{4}-\d{2}/.test(read) ? read : null; };
const moment = (value: unknown) => { const read = text(value); return read && !Number.isNaN(Date.parse(read)) ? read : null; };

/** What `coachView` expects, whatever a newer or older dashboard saved: an unknown field, or one of another kind, is left out. */
function toProfile(row: Row): CoachProfile {
  return {
    coach_id: String(row.coach_id), title: text(row.title), photo: text(row.photo), photo_small: text(row.photo_small), face_x: number(row.face_x), face_y: number(row.face_y),
    coaching_since: number(row.coaching_since), clients_coached: number(row.clients_coached), reply_hours: number(row.reply_hours),
    specialties: texts(row.specialties), about: text(row.about), approach: texts(row.approach),
    achievements: list(row.achievements).flatMap((one): Achievement[] => (isRow(one) && typeof one.text === 'string' ? [{ year: number(one.year), text: one.text }] : [])),
    languages: texts(row.languages), availability: text(row.availability), whatsapp: text(row.whatsapp), with_dawnage_since: date(row.with_dawnage_since),
    revision: number(row.revision) ?? 0,
  };
}
function toCertificate(row: Row): CoachCertificate[] {
  const [id, name] = [text(row.id), text(row.name)];
  if (id === null || name === null) return [];
  return [{
    id, name, coach_id: String(row.coach_id), issuer: text(row.issuer), year: number(row.year), credential_id: text(row.credential_id), picture: text(row.picture),
    checked_at: moment(row.checked_at), revision: number(row.revision) ?? 0,
  }];
}

/** The client's coach, and what is saved of their profile. One read of both, kept in the gym-ready pack: words only, never the address of a picture. */
export function useCoachProfileRows() {
  const { user } = useAuth();
  const { data: lookup } = useCoach();
  const coach = lookup?.kind === 'assigned' ? lookup.coach : null;
  const { data: rows } = useQuery({
    queryKey: ['coach-profile', user?.id, coach?.id],
    queryFn: async (): Promise<CoachRows> => {
      const [profiles, certificates] = await Promise.all([
        supabase.from('coach_profiles').select(PROFILE_COLUMNS).eq('coach_id', coach!.id),
        supabase.from('coach_certificates').select(CERTIFICATE_COLUMNS).eq('coach_id', coach!.id),
      ]);
      if (profiles.error) throw profiles.error;
      if (certificates.error) throw certificates.error;
      const [row] = list(profiles.data).filter(isRow);
      return { profile: row ? toProfile(row) : null, certificates: list(certificates.data).filter(isRow).flatMap(toCertificate) };
    },
    enabled: Boolean(user?.id && coach),
    staleTime: 1000 * 60 * 30,
  });
  return { coach, rows };
}

/** The client's coach and what their profile shows. `view` is null without a coach, and while it isn't known whether there is one. */
export function useCoachProfile(): { view: CoachView | null; small: PhotoUrl | null } {
  const { coach, rows } = useCoachProfileRows();
  const today = localDateString();
  const [id, name] = [coach?.id, coach?.full_name ?? null];
  // Until the profile is there, and when it can't be read: the name alone, as if there were nothing more.
  const view = useMemo(() => (id ? coachView(name, rows?.profile ?? null, rows?.certificates ?? [], today) : null), [id, name, rows, today]);
  const path = view?.small ?? null;
  const media = useCoachMedia(id, [path]);
  return { view, small: (path && media[path]) || null };
}
