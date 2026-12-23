import { format } from 'date-fns';

/** "today", "tomorrow" or "Thu 24 Dec", for a day `left` days away. */
export const soonDay = (day: Date, left: number): string => (left <= 0 ? 'today' : left === 1 ? 'tomorrow' : format(day, 'EEE d MMM'));
