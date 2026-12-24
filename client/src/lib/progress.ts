/** What a client's Progress tab says. Pure: `today` is the only clock. Relative imports only, so tsx can test it. */
import { format, isSameYear, parseISO } from 'date-fns';
import { photoWeek } from './client-overview';

export const PARTS = [
  { key: 'chest', label: 'Chest' },
  { key: 'waist', label: 'Waist' },
  { key: 'hips', label: 'Hips' },
  { key: 'thighs', label: 'Thighs' },
  { key: 'arms', label: 'Arms' },
] as const;
export type Part = (typeof PARTS)[number]['key'];

export type MeasurementInput = { date: string } & Partial<Record<Part, number | string | null>>;
export type MeasurementRow = { date: string } & Record<Part, number | null>;

/** A measurement as entered; nothing, 0 and words are no measurement. */
const measured = (v: unknown): number | null => {
  const n = Number(v);
  return v !== null && v !== '' && Number.isFinite(n) && n > 0 ? n : null;
};

/** Oldest first, whatever order the rows came in. */
export function measurementRows(rows: MeasurementInput[]): MeasurementRow[] {
  return [...rows]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => ({ date: r.date, chest: measured(r.chest), waist: measured(r.waist), hips: measured(r.hips), thighs: measured(r.thighs), arms: measured(r.arms) }));
}

/** "5 Nov", with the year when it isn't this one. */
const day = (iso: string, today: Date) => format(parseISO(iso), isSameYear(parseISO(iso), today) ? 'd MMM' : 'd MMM yyyy');
const oneDecimal = (n: number) => Math.round(n * 10) / 10;

export function partTiles(input: MeasurementInput[], today: Date) {
  const rows = measurementRows(input);
  return PARTS.map(({ key, label }) => {
    const with_ = rows.filter((r) => r[key] !== null);
    if (!with_.length) return { key, label, value: '–', caption: 'Not measured' };
    const [first, latest] = [with_[0], with_[with_.length - 1]];
    const change = oneDecimal(latest[key]! - first[key]!);
    const caption = with_.length === 1 ? `Measured ${day(latest.date, today)}`
      : `${change === 0 ? 'No change' : `${change < 0 ? '−' : '+'}${Math.abs(change)} cm`} since ${day(first.date, today)}`;
    return { key, label, value: `${oneDecimal(latest[key]!)} cm`, caption };
  });
}

export const fullDate = (iso: string) => format(parseISO(iso), 'd MMM yyyy');

/** "Week 9 · 17 Dec 2026", by the client header's count; only the date without a package or before it. */
export function weekName(date: string, packageStart: string | null | undefined, months: number | null | undefined): string {
  const week = photoWeek(date, packageStart, months);
  return week === null ? fullDate(date) : `Week ${week} · ${fullDate(date)}`;
}

export const ANGLES = [
  { angle: 'front', label: 'Front', column: 'front_url' },
  { angle: 'back', label: 'Back', column: 'back_url' },
  { angle: 'left', label: 'Left', column: 'side_left_url' },
  { angle: 'right', label: 'Right', column: 'side_right_url' },
] as const;
export type Angle = (typeof ANGLES)[number]['angle'];

export type PhotoRow = { id: string; date: string; user_id?: string } & Record<(typeof ANGLES)[number]['column'], string | null>;

/** One set per row, newest first. */
export function photoSets(rows: PhotoRow[]) {
  return [...rows]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((row) => {
      const photos = ANGLES.map(({ angle, label, column }) => ({ angle, label, reference: row[column] || null }));
      return { id: row.id, date: row.date, photos, count: photos.filter((p) => p.reference).length };
    });
}
export type PhotoSet = ReturnType<typeof photoSets>[number];
