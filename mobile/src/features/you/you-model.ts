import { format } from '@/lib/date-fns';

import { isDateKeyStrict, parseLocalDate } from '@/lib/dates';

/** "Day 12 of your program" from the programme start date; a future start says when; otherwise nothing. */
export function programDayLabel(startDate: string | null | undefined, today: string): string | null {
  if (!startDate || !isDateKeyStrict(startDate) || !isDateKeyStrict(today)) return null;
  if (startDate > today) return `Your program starts ${format(parseLocalDate(startDate), 'd MMMM')}`;
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000);
  return `Day ${days + 1} of your program`;
}
