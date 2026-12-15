import { addDays, format, startOfWeek } from '@/lib/date-fns';

import { parseLocalDate } from '@/lib/dates';
import { countSets, parseWorkoutContent, totalVolume } from '@/lib/workout-content';
import { formatAmount } from '@/features/nutrition/nutrition-model';
import type { LogRow } from './useWorkoutHistory';

/** Newest-first logs grouped into Monday-start weeks: "This week", then "23 November – 29 November". */
export function historySections(logs: LogRow[], today: Date): { label: string; rows: LogRow[] }[] {
  const thisWeek = format(startOfWeek(today, { weekStartsOn: 1 }), 'yyyy-MM-dd');
  const sections: { key: string; label: string; rows: LogRow[] }[] = [];
  for (const log of logs) {
    const start = startOfWeek(parseLocalDate(log.date), { weekStartsOn: 1 });
    const key = format(start, 'yyyy-MM-dd');
    let section = sections[sections.length - 1];
    if (!section || section.key !== key) {
      section = { key, label: key === thisWeek ? 'This week' : `${format(start, 'd MMMM')} – ${format(addDays(start, 6), 'd MMMM')}`, rows: [] };
      sections.push(section);
    }
    section.rows.push(log);
  }
  return sections.map(({ label, rows }) => ({ label, rows }));
}

export type LogSummary = { sets: number; volume: number; text: string | null; exercises: { name: string; done: number; total: number }[] };

/** Completed sets, completed volume (kg) and per-exercise completion; a free-text log is kept as its text. */
export function logSummary(content: string | null): LogSummary {
  const parsed = parseWorkoutContent(content);
  if (parsed.kind === 'text') return { sets: 0, volume: 0, text: parsed.text, exercises: [] };
  return {
    sets: countSets(parsed.exercises),
    volume: totalVolume(parsed.exercises),
    text: null,
    exercises: parsed.exercises.map((exercise) => ({ name: exercise.name, done: exercise.sets.filter((set) => set.completed).length, total: exercise.sets.length })),
  };
}

export function historyDetail(summary: LogSummary): string {
  if (summary.text !== null) return 'Notes only';
  if (!summary.sets) return 'No sets completed';
  const sets = `${summary.sets} ${summary.sets === 1 ? 'set' : 'sets'}`;
  return summary.volume ? `${sets} · ${formatAmount(summary.volume)} kg volume` : sets;
}
