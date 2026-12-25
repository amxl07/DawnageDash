/** The Completed clients page: people who were in the program and have no coach now. What a row lacks is null: the card leaves it out. */
import { compareDesc, format } from 'date-fns';
import { claimFacts } from './claim-list';
import { packageEnd, whatsappUrl } from './client-facts';
import { packageShortName } from './packages';
import { programState, type ProgramRow } from './program-state';

export interface CompletedCard {
  id: string; name: string; initials: string; avatarUrl: string | null; email: string | null; goal: string | null;
  /** "Finished 12 Dec 2026" · "Stopped early, was due to end 1 Mar 2027" */
  ended: string;
  /** "Elite, 3 months" */
  pkg: string | null;
  whatsapp: string | null;
}

/** The most recently finished first; those who stopped early before them, as their package's last day is still to come. */
export function completedCards(rows: Record<string, any>[], today: string): CompletedCard[] {
  return rows
    .flatMap((row) => { const end = packageEnd(row.package_start_date, row.package_duration); return end ? [{ row, end }] : []; })
    .sort((a, b) => compareDesc(a.end, b.end))
    .map(({ row, end }) => {
      const { name, initials, avatarUrl, email, goal, packageType } = claimFacts(row);
      const day = format(end, 'd MMM yyyy');
      const length = `${row.package_duration} ${row.package_duration === 1 ? 'month' : 'months'}`;
      return {
        id: row.id, name, initials, avatarUrl, email, goal,
        ended: programState(row, today) === 'completed' ? `Finished ${day}` : `Stopped early, was due to end ${day}`,
        pkg: packageType ? `${packageShortName(packageType)}, ${length}` : length,
        whatsapp: whatsappUrl(row.phone_number == null ? null : String(row.phone_number)),
      };
    });
}

/** The start date that Start again suggests: the old one while that package isn't over, as they may only change coach, or else today. */
export const restartDate = (row: ProgramRow, today: string): string =>
  (programState(row, today) === 'running' ? row.package_start_date!.slice(0, 10) : today);

export function searchCompleted(cards: CompletedCard[], q: string): CompletedCard[] {
  const words = q.trim().toLowerCase();
  return words ? cards.filter((c) => c.name.toLowerCase().includes(words) || c.email?.toLowerCase().includes(words)) : cards;
}

export const finishedLine = (n: number) => (n === 1 ? '1 person has finished their program' : `${n} people have finished their program`);
