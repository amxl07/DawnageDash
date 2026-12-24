/** Small pure helpers for the client page header (spec §9). No app imports, so they can be unit-tested. */
import { addMonths, format, parseISO, startOfDay } from 'date-fns';

const DAY = 86_400_000;
const dayNumber = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);

/**
 * "Week N of M": weeks are counted from the package start; M is the package length in months converted to weeks. null without a
 * package, and while its start is still to come.
 */
export function packageWeek(startDate: string | null | undefined, months: number | null | undefined, today: string): { week: number; total: number } | null {
  if (!startDate || !months || months <= 0) return null;
  const total = Math.round((months * 52) / 12);
  const elapsed = dayNumber(today) - dayNumber(startDate);
  if (elapsed < 0) return null;
  const week = Math.min(total, Math.floor(elapsed / 7) + 1);
  return { week, total };
}

/** "Package starts 29 Dec" while the start is still to come, as it is after an early renewal; otherwise null. */
export function packageStartWords(startDate: string | null | undefined, today: string): string | null {
  if (!startDate || startDate.slice(0, 10) <= today) return null;
  const year = startDate.slice(0, 4) === today.slice(0, 4) ? '' : ' yyyy';
  return `Package starts ${format(parseISO(startDate), `d MMM${year}`)}`;
}

/**
 * The last day of a package: its start and its months, in the viewer's own calendar. A month too short for the day ends on its
 * last day, as the database's alert does. The Clients page, Today and the Profile tab all use this.
 */
export function packageEnd(startDate: string | null | undefined, months: number | null | undefined): Date | null {
  return startDate && months ? addMonths(startOfDay(parseISO(startDate)), months) : null;
}

/** A package's two dates as the Profile tab writes them ("31 Aug 2026"); '' for one there isn't. */
export function packageDates(startDate: string | null | undefined, months: number | null | undefined): { start: string; end: string } {
  const words = (day: Date | null) => (day ? format(day, 'd MMM yyyy') : '');
  return { start: words(startDate ? parseISO(startDate) : null), end: words(packageEnd(startDate, months)) };
}

export type WeightPoint = { date: string; morning_weight?: number | string | null };

/** The morning weights there are, oldest first, up to today. A number typed as text counts; 0 and nothing don't. */
export function weightsUpTo(checkIns: WeightPoint[], today: string): { date: string; kg: number; age: number }[] {
  return checkIns
    .map((c) => ({ date: c.date, kg: Number(c.morning_weight), age: dayNumber(today) - dayNumber(c.date) }))
    .filter((p) => p.kg > 0 && Number.isFinite(p.kg) && p.age >= 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * The latest morning weight and its change against the earliest one of the 30 days up to today (null with fewer than 2 in them).
 * The one rule for the client header, the Overview and the Clients page: their numbers agree.
 */
export function weightSummary(checkIns: WeightPoint[], today: string): { latest: number | null; latestDate: string | null; change: number | null } {
  const points = weightsUpTo(checkIns, today);
  const latest = points[points.length - 1];
  const recent = points.filter((p) => p.age <= 30);
  return {
    latest: latest?.kg ?? null,
    latestDate: latest?.date ?? null,
    change: recent.length < 2 ? null : Number((recent[recent.length - 1].kg - recent[0].kg).toFixed(1)),
  };
}

/** The day of the latest weight, when it is over a week old and has to be said. */
export function oldWeightDay(latestDate: string | null, today: string): string | null {
  return latestDate !== null && dayNumber(today) - dayNumber(latestDate) > 7 ? latestDate : null;
}

export function weightWithChange(checkIns: WeightPoint[], today: string): { latest: number | null; change: number | null } {
  const { latest, change } = weightSummary(checkIns, today);
  return { latest, change };
}

/** A wa.me link from a phone number, or null when it has no digits. */
export function whatsappUrl(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  return digits ? `https://wa.me/${digits}` : null;
}

/** "Asha" from "Asha Rao"; null when there is no name. */
export function firstName(fullName: string | null | undefined): string | null {
  return fullName?.trim().split(/\s+/)[0] || null;
}

/** "AR" from "Asha Rao": the first letters of the first and last words; "?" without any. */
export function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

/** An assessment answer or profile field as text; a list becomes "a, b". null when it is empty. */
export function factText(v: unknown): string | null {
  const s = Array.isArray(v) ? v.filter((x) => typeof x === 'string').join(', ') : typeof v === 'string' || typeof v === 'number' ? String(v) : '';
  return s.trim() || null;
}

/** The assessment's answers. null when they are there but unreadable; a client without any has {}. */
export function assessmentAnswers(raw: unknown): Record<string, unknown> | null {
  if (raw === null || raw === undefined) return {};
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch { return null; }
}

/** A client's allergies: from the assessment (q64), else from their profile. `allergiesUnknown` when the assessment can't be read: that is not "none". */
export function allergyAnswer(answers: unknown, profileData: Record<string, unknown> | null | undefined): { allergies: string | null; allergiesUnknown: boolean } {
  const read = assessmentAnswers(answers);
  return { allergies: factText(read?.q64) ?? factText(profileData?.allergies), allergiesUnknown: read === null };
}

const SYMPTOMS: [id: string, label: string][] = [
  ['q82', 'burping'], ['q83', 'fullness long after meals'], ['q84', 'bloating'], ['q85', 'poor appetite'], ['q86', 'easily upset stomach'],
];

/** Digestion symptoms from the assessment: those rated 3 or more out of 5, and constipation. null when there are none. */
export function digestionNote(answers: Record<string, unknown>): string | null {
  if (answers.v2_digestion === 'No') return null;
  const found = SYMPTOMS.filter(([id]) => Number(answers[id]) >= 3).map(([id, label]) => `${label} ${Number(answers[id])} of 5`);
  if (answers.q87 === 'Yes') found.push('constipation');
  if (found.length === 0) return answers.v2_digestion === 'Yes' ? 'Symptoms affect eating or training' : null;
  const text = found.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
