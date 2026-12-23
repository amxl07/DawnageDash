/** Small pure helpers for the client page header (spec §9). No app imports, so they can be unit-tested. */

const DAY = 86_400_000;
const dayNumber = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);

/** "Week N of M": weeks are counted from the package start; M is the package length in months converted to weeks. */
export function packageWeek(startDate: string | null | undefined, months: number | null | undefined, today: string): { week: number; total: number } | null {
  if (!startDate || !months || months <= 0) return null;
  const total = Math.round((months * 52) / 12);
  const elapsed = dayNumber(today) - dayNumber(startDate);
  const week = Math.min(total, Math.max(1, Math.floor(elapsed / 7) + 1));
  return { week, total };
}

export type WeightPoint = { date: string; morning_weight: number | null };

/** Latest morning weight, and its change against the earliest weight in the 30 days up to today (null with fewer than 2 points). */
export function weightWithChange(checkIns: WeightPoint[], today: string): { latest: number | null; change: number | null } {
  const cutoff = dayNumber(today) - 30;
  const points = checkIns
    .filter((c) => typeof c.morning_weight === 'number' && Number.isFinite(c.morning_weight))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (points.length === 0) return { latest: null, change: null };
  const latest = points[points.length - 1];
  const recent = points.filter((p) => dayNumber(p.date) >= cutoff);
  if (recent.length < 2) return { latest: latest.morning_weight, change: null };
  return { latest: latest.morning_weight, change: Number(((latest.morning_weight as number) - (recent[0].morning_weight as number)).toFixed(1)) };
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
