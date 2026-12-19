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
