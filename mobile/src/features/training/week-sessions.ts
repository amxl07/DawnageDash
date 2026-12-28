/** "3 of 4 sessions into this week", on Home and beside the running plan. */
export type WeekSessions = { done: number; planned: number };

/** How many days of the strength plan are logged this week; null without a plan, and while the logged days aren't known (null). */
export function weekSessions(days: readonly { day_number: number }[], logged: readonly number[] | null): WeekSessions | null {
  if (!days.length || !logged) return null;
  return { done: days.filter((day) => logged.includes(day.day_number)).length, planned: days.length };
}
