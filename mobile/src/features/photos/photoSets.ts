import { startOfWeek } from '@/lib/date-fns';

import type { PhotoRow } from '@/hooks/useProgressPhotos';
import { localDateString, parseLocalDate } from '@/lib/dates';
import { ANGLES, type AngleKey } from '@/lib/photos';

const mondayOf = (date: string) => localDateString(startOfWeek(parseLocalDate(date), { weekStartsOn: 1 }));
export const referenceOf = (row: PhotoRow | null | undefined, angle: AngleKey): string | null =>
  row ? (row[ANGLES.find((candidate) => candidate.key === angle)!.column as keyof PhotoRow] as string | null) ?? null : null;

/** Phase 5b Ruling 1: the newest set when it's from this Monday-first week, otherwise a new set for today. Rows are newest first. */
export function currentSet(rows: readonly PhotoRow[], today: string): { date: string; row: PhotoRow | null } {
  const newest = rows[0];
  return newest && mondayOf(newest.date) === mondayOf(today) ? { date: newest.date, row: newest } : { date: today, row: null };
}

/** The oldest set is Week 0 (Baseline); a set not saved yet is the next week. */
export function weekNumber(rows: readonly PhotoRow[], date: string): number {
  const index = rows.findIndex((row) => row.date === date);
  return index < 0 ? rows.length : rows.length - 1 - index;
}

/** The pose's photos, oldest first, for the viewer. */
export function poseHistory(rows: readonly PhotoRow[], angle: AngleKey): { date: string; reference: string }[] {
  return rows.flatMap((row) => {
    const reference = referenceOf(row, angle);
    return reference ? [{ date: row.date, reference }] : [];
  }).reverse();
}

/** Every stored reference, for one signing batch. */
export const allReferences = (rows: readonly PhotoRow[]) => rows.flatMap((row) => ANGLES.map((angle) => referenceOf(row, angle.key)));
