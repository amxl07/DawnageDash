/** Where a client is in the program, from their own row alone: a coach can't read another coach's history. */
import { format } from 'date-fns';
import { packageEnd } from './client-facts';

export type ProgramState = 'not_started' | 'starts_later' | 'running' | 'completed';
export interface ProgramRow { package_start_date?: string | null; package_duration?: number | null; coach_id?: string | null }

/** `today` is a local day, "2026-12-25". Days are compared as text, so the hour and the time zone can't matter. */
export function programState(row: ProgramRow, today: string): ProgramState {
  const end = packageEnd(row.package_start_date, row.package_duration);
  if (!end) return 'not_started';
  if (row.package_start_date!.slice(0, 10) > today) return 'starts_later';
  return format(end, 'yyyy-MM-dd') >= today ? 'running' : 'completed';
}

/** Those without a coach: who waits for a first one, and who was here before. Rows with a coach are in neither. */
export function splitUnassigned<T extends ProgramRow>(rows: T[], today: string): { waiting: T[]; finished: T[] } {
  const waiting: T[] = [];
  const finished: T[] = [];
  for (const row of rows) {
    if (row.coach_id) continue;
    const state = programState(row, today);
    (state === 'not_started' || state === 'starts_later' ? waiting : finished).push(row);
  }
  return { waiting, finished };
}
