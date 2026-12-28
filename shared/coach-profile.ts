/**
 * What a coach's profile shows, for the client's app and the dashboard's preview: which parts there are, in which order and in which form.
 * The owner's rule: only what somebody filled in is there, and nothing says that something is missing. Pure.
 */
export const REPLY_HOURS = [1, 4, 12, 24, 48] as const;
/** The most characters of a text; for a list, the most items and the most characters of each. Migration 25 refuses more. */
export const LIMITS = {
  title: 60, about: 1000, availability: 60, specialties: [8, 30], approach: [5, 80], languages: [8, 30], achievements: [10, 100],
  certificates: 12, certificate: 100, issuer: 100, credentialId: 60,
} as const;

export interface Achievement { year: number | null; text: string }
export interface CoachProfile {
  coach_id: string; title: string | null; photo: string | null; photo_small: string | null;
  /** Where the face is in the photo: 0 is the left or the top edge, 1 the other. */
  face_x: number | null; face_y: number | null;
  coaching_since: number | null; clients_coached: number | null; reply_hours: number | null; specialties: string[]; about: string | null; approach: string[];
  achievements: Achievement[]; languages: string[]; availability: string | null; whatsapp: string | null;
  /** The first of a month, "2026-03-01" */
  with_dawnage_since: string | null;
  revision: number;
}
export interface CoachCertificate {
  id: string; coach_id: string; name: string; issuer: string | null; year: number | null; credential_id: string | null; picture: string | null;
  checked_at: string | null; revision: number;
}

export interface ShownCertificate {
  id: string; name: string;
  /** "American Council on Exercise · 2019" */
  detail: string | null;
  /** "12 Nov 2026" */
  checked: string | null;
  credentialId: string | null; picture: string | null;
  /** Whether there is more to see than its line. */
  opens: boolean;
}
export type ProfilePart =
  | { kind: 'top'; name: string; title: string | null; photo: { path: string; x: number; y: number } | null }
  | { kind: 'checked' }
  | { kind: 'facts'; tiles: { value: string; caption: string; label: string }[] }   // two or three
  | { kind: 'fact'; text: string }                                                  // the only one, as a sentence
  | { kind: 'specialties'; items: string[] }
  | { kind: 'about'; text: string }
  | { kind: 'approach'; lines: string[] }
  | { kind: 'certificates'; items: ShownCertificate[] }
  | { kind: 'achievements'; dated: { year: number; text: string }[]; undated: string[] }
  | { kind: 'practical'; languages: string[]; availability: string | null }
  | { kind: 'whatsapp'; url: string }
  | { kind: 'since'; text: string };
export interface CoachView {
  /** null without a name: then nothing is shown at all. */
  name: string | null;
  small: string | null;
  /** false with only a name: there is nothing more to see. */
  opens: boolean;
  parts: ProfilePart[];
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Spaces of every kind, and characters that draw nothing: soft hyphens, joiners, marks of direction, fillers, variation selectors.
const INVISIBLE = /[\s\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0]/g;
const isBlank = (text: string) => text.replace(INVISIBLE, '') === '';

/** What is typed, as it is stored: null when there is nothing to see in it. A joiner inside or after a letter stays. */
export function tidyText(text: string): string | null {
  const lines = text.replace(/\u0000/g, '').split(/\r\n|[\r\n\u2028\u2029]/).map((line) => (isBlank(line) ? '' : line.trim()));
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '') || null;
}

/** The same item twice, whatever its capitals, counts once. */
function once<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => { const one = key(item).toLowerCase(); return !seen.has(one) && Boolean(seen.add(one)); });
}

export function tidyLines(lines: string[]): string[] {
  return once(lines.map(tidyText).filter((line): line is string => line !== null), (line) => line);
}

export function tidyAchievements(achievements: Achievement[]): Achievement[] {
  const there = achievements.flatMap(({ year, text }) => { const tidy = tidyText(text); return tidy === null ? [] : [{ year, text: tidy }]; });
  return once(there, ({ year, text }) => `${year ?? ''} ${text}`);
}

/** How long a text is for the database: an emoji can be several characters, but never half of one. */
export const textLength = (text: string): number => Array.from(text).length;

/** "+919876543210" from "+91 98765 43210" or "0091…"; null when it isn't a number with its country code. */
export function phoneNumber(text: string): string | null {
  const digits = text.replace(INVISIBLE, '').replace(/\(0\)/g, '').replace(/[-()./\u2010-\u2015]/g, '').replace(/^00/, '+');
  return /^\+[1-9][0-9]{7,14}$/.test(digits) ? digits : null;
}

const count = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
const grouped = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');

interface Fact { value: string; caption: string; label: string }
function facts(profile: CoachProfile, thisYear: number): Fact[] {
  const found: Fact[] = [];
  if (profile.coaching_since) {
    const years = thisYear - profile.coaching_since;
    found.push(years > 0
      ? { value: count(years, 'yr', 'yrs'), caption: 'coaching', label: `${count(years, 'year', 'years')} of coaching` }
      : { value: String(thisYear), caption: 'coaching since', label: `Coaching since ${thisYear}` });
  }
  const clients = profile.clients_coached;
  if (clients && clients > 0) {
    const value = clients < 10 ? String(clients) : `${grouped(clients)}+`;
    const caption = clients === 1 ? 'client' : 'clients';
    found.push({ value, caption, label: `${value} ${caption} coached` });
  }
  const hours = profile.reply_hours;
  if (REPLY_HOURS.some((one) => one === hours) && hours) {
    const days = hours / 24;
    const value = hours < 24 ? count(hours, 'hr', 'hrs') : count(days, 'day', 'days');
    found.push({ value: `~${value}`, caption: 'Replies in', label: `Replies in about ${hours < 24 ? count(hours, 'hour', 'hours') : value}` });
  }
  return found;
}

/** "12 Nov 2026", as the calendar of the person who reads it has it. */
export const dayText = (iso: string) => { const day = new Date(iso); return `${day.getDate()} ${MONTHS[day.getMonth()].slice(0, 3)} ${day.getFullYear()}`; };

function shownCertificates(certificates: CoachCertificate[]): ShownCertificate[] {
  const shown = certificates.flatMap((one) => { const name = tidyText(one.name); return name === null ? [] : [{ ...one, name }]; });
  shown.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return shown.map(({ id, name, issuer, year, credential_id, picture, checked_at }) => {
    const credentialId = tidyText(credential_id ?? '');
    const detail = [tidyText(issuer ?? ''), year].filter(Boolean).join(' · ') || null;
    return { id, name, detail, checked: checked_at === null ? null : dayText(checked_at), credentialId, picture, opens: picture !== null || credentialId !== null };
  });
}

/** The parts in the order of the page, each only when it has something to show. `today` is YYYY-MM-DD. */
export function coachView(name: string | null, profile: CoachProfile | null, certificates: CoachCertificate[], today: string): CoachView {
  const shownName = tidyText(name ?? '');
  if (shownName === null) return { name: null, small: null, opens: false, parts: [] };
  const title = tidyText(profile?.title ?? '');
  const photo = profile?.photo ? { path: profile.photo, x: profile.face_x ?? 0.5, y: profile.face_y ?? 0.5 } : null;
  const parts: ProfilePart[] = [{ kind: 'top', name: shownName, title, photo }];

  const shown = shownCertificates(certificates);
  if (shown.length > 0 && shown.every((one) => one.checked !== null)) parts.push({ kind: 'checked' });
  if (profile) {
    const tiles = facts(profile, Number(today.slice(0, 4)));
    if (tiles.length === 1) parts.push({ kind: 'fact', text: tiles[0].label });
    if (tiles.length > 1) parts.push({ kind: 'facts', tiles });
    const items = tidyLines(profile.specialties);
    if (items.length > 0) parts.push({ kind: 'specialties', items });
    const about = tidyText(profile.about ?? '');
    if (about !== null) parts.push({ kind: 'about', text: about });
    const lines = tidyLines(profile.approach);
    if (lines.length > 0) parts.push({ kind: 'approach', lines });
  }
  if (shown.length > 0) parts.push({ kind: 'certificates', items: shown });
  if (profile) {
    const achievements = tidyAchievements(profile.achievements);
    if (achievements.length > 0) {
      parts.push({
        kind: 'achievements',
        dated: achievements.flatMap(({ year, text }) => (year === null ? [] : [{ year, text }])).sort((a, b) => b.year - a.year),
        undated: achievements.flatMap(({ year, text }) => (year === null ? [text] : [])),
      });
    }
    const languages = tidyLines(profile.languages);
    const availability = tidyText(profile.availability ?? '');
    if (languages.length > 0 || availability !== null) parts.push({ kind: 'practical', languages, availability });
    const whatsapp = phoneNumber(profile.whatsapp ?? '');
    if (whatsapp !== null) parts.push({ kind: 'whatsapp', url: `https://wa.me/${whatsapp.slice(1)}` });
    if (profile.with_dawnage_since) {
      // A month to come reads as this one, like a year to come.
      const [year, month] = (profile.with_dawnage_since > today ? today : profile.with_dawnage_since).split('-').map(Number);
      parts.push({ kind: 'since', text: `Coaching with Dawnage since ${MONTHS[month - 1]} ${year}` });
    }
  }
  return { name: shownName, small: photo && (profile?.photo_small ?? null), opens: parts.length > 1 || title !== null || photo !== null, parts };
}
