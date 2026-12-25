/** Which of several workout templates is shown. One rule for the dashboard and the phone app. */
export interface TemplateRow { id: string; template_name: string | null; day_number: number; created_at: string | null }

/**
 * The days of one template, out of the rows of every template for one level, type, category and number of days. Rows are grouped by
 * name (no name is a group of its own) and the group saved last is taken whole: saving writes its rows anew. Equal times: the first
 * by name. Inside it one row per day, the newest, then the higher id. `others` counts the templates left out.
 */
export function pickTemplate<T extends TemplateRow>(rows: T[]): { days: T[]; name: string | null; others: number } {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const name = row.template_name ?? '';
    groups.set(name, [...(groups.get(name) ?? []), row]);
  }
  // Times are the database's own text, all written alike, so they compare as text (and keep their microseconds).
  const at = (row: T) => row.created_at ?? '';
  const savedAt = (list: T[]) => list.reduce((last, row) => (at(row) > last ? at(row) : last), '');
  const [first] = Array.from(groups).sort(([a, x], [b, y]) => (savedAt(x) === savedAt(y) ? a.localeCompare(b) : savedAt(x) > savedAt(y) ? -1 : 1));
  if (!first) return { days: [], name: null, others: 0 };
  const days = new Map<number, T>();
  for (const row of first[1]) {
    const kept = days.get(row.day_number);
    if (!kept || at(row) > at(kept) || (at(row) === at(kept) && row.id > kept.id)) days.set(row.day_number, row);
  }
  return { days: Array.from(days.values()).sort((a, b) => a.day_number - b.day_number), name: first[0] || null, others: groups.size - 1 };
}
